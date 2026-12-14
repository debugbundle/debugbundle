import { describe, expect, it, vi } from "vitest";
import {
  NOISE_SHIELD_MIGRATION,
  createPostgresNoiseShieldStore,
  noiseShieldSchemaAvailable,
  selectThresholdWindowRows,
  type Queryable
} from "../../../packages/storage/src/index.js";

describe("selectThresholdWindowRows", () => {
  const baseMs = Date.parse("2026-12-14T10:00:00.000Z");

  it("counts distinct sessions instead of repeated retries from one session", () => {
    const rows = [
      {
        event_id: "00000000-0000-4000-8000-000000000001",
        session_key: "sess-a",
        resource_route: "/home",
        occurred_at: new Date(baseMs).toISOString(),
        received_at: new Date(baseMs).toISOString()
      },
      {
        event_id: "00000000-0000-4000-8000-000000000002",
        session_key: "sess-a",
        resource_route: "/home",
        occurred_at: new Date(baseMs + 10_000).toISOString(),
        received_at: new Date(baseMs + 10_000).toISOString()
      },
      {
        event_id: "00000000-0000-4000-8000-000000000003",
        session_key: "sess-b",
        resource_route: "/pricing",
        occurred_at: new Date(baseMs + 20_000).toISOString(),
        received_at: new Date(baseMs + 20_000).toISOString()
      }
    ];

    // 3 events, but only 2 distinct sessions -> stays pending when threshold is 3.
    const pending = selectThresholdWindowRows({
      rows,
      current_event_id: "00000000-0000-4000-8000-000000000003",
      current_received_ms: baseMs + 20_000,
      threshold_count: 3,
      window_seconds: 900,
      count_mode: "distinct_sessions"
    });
    expect(pending.crossed).toBe(false);
    expect(pending.count).toBe(2);

    // Same 3 events under raw event mode -> crosses immediately!
    const crossedEvents = selectThresholdWindowRows({
      rows,
      current_event_id: "00000000-0000-4000-8000-000000000003",
      current_received_ms: baseMs + 20_000,
      threshold_count: 3,
      window_seconds: 900,
      count_mode: "events"
    });
    expect(crossedEvents.crossed).toBe(true);
    expect(crossedEvents.consumed_event_ids).toHaveLength(3);
  });

  it("crosses on the 3rd distinct session and handles missing session keys gracefully", () => {
    const rows = [
      {
        event_id: "00000000-0000-4000-8000-000000000001",
        session_key: "sess-a",
        resource_route: "/a",
        occurred_at: new Date(baseMs).toISOString(),
        received_at: new Date(baseMs).toISOString()
      },
      {
        event_id: "00000000-0000-4000-8000-000000000002",
        session_key: null,
        resource_route: "/b",
        occurred_at: new Date(baseMs + 5_000).toISOString(),
        received_at: new Date(baseMs + 5_000).toISOString()
      },
      {
        event_id: "00000000-0000-4000-8000-000000000003",
        session_key: "sess-c",
        resource_route: "/c",
        occurred_at: new Date(baseMs + 10_000).toISOString(),
        received_at: new Date(baseMs + 10_000).toISOString()
      }
    ];

    const crossed = selectThresholdWindowRows({
      rows,
      current_event_id: "00000000-0000-4000-8000-000000000003",
      current_received_ms: baseMs + 10_000,
      threshold_count: 3,
      window_seconds: 900,
      count_mode: "distinct_sessions"
    });
    expect(crossed.crossed).toBe(true);
    expect(crossed.prior_events).toHaveLength(2);
    expect(crossed.consumed_event_ids).toEqual([
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000002",
      "00000000-0000-4000-8000-000000000003"
    ]);
  });

  it("excludes events outside the rolling window", () => {
    const rows = [
      {
        event_id: "00000000-0000-4000-8000-000000000001",
        session_key: "sess-a",
        resource_route: "/a",
        occurred_at: new Date(baseMs).toISOString(),
        received_at: new Date(baseMs).toISOString()
      },
      {
        event_id: "00000000-0000-4000-8000-000000000002",
        session_key: "sess-b",
        resource_route: "/b",
        occurred_at: new Date(baseMs + 1_000_000).toISOString(),
        received_at: new Date(baseMs + 1_000_000).toISOString()
      },
      {
        event_id: "00000000-0000-4000-8000-000000000003",
        session_key: "sess-c",
        resource_route: "/c",
        occurred_at: new Date(baseMs + 1_010_000).toISOString(),
        received_at: new Date(baseMs + 1_010_000).toISOString()
      }
    ];

    const result = selectThresholdWindowRows({
      rows,
      current_event_id: "00000000-0000-4000-8000-000000000003",
      current_received_ms: baseMs + 1_010_000,
      threshold_count: 3,
      window_seconds: 900,
      count_mode: "distinct_sessions"
    });
    expect(result.crossed).toBe(false);
    expect(result.count).toBe(2);
  });
});

describe("noise shield schema & store", () => {
  it("defines additive forward migration without destructive statements", () => {
    const sql = NOISE_SHIELD_MIGRATION.statements.join("\n");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS noise_shield jsonb");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS threshold_count_mode text");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS session_key text");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS noise_shield_threshold_events");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS noise_shield_daily_stats");
    expect(sql).toContain("alert_email_digests_project_recipient_delivered_idx");
    expect(sql).not.toMatch(/DROP TABLE|TRUNCATE|DELETE FROM/);
  });

  it("aggregates daily stats cleanly", async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        {
          shield_key: "filter_bots_and_crawlers",
          outcome: "dropped",
          event_count: 14,
          last_sample_title: "Window error",
          last_matched_at: "2026-12-14T10:00:00.000Z"
        },
        {
          shield_key: "demote_rate_limit_429",
          outcome: "demoted",
          event_count: 6,
          last_sample_title: "GET /api/events (429)",
          last_matched_at: "2026-12-14T09:00:00.000Z"
        }
      ]
    });

    const store = createPostgresNoiseShieldStore({ query } as Queryable);
    const stats = await store.getNoiseShieldStats({
      project_id: "00000000-0000-4000-8000-000000000001",
      window_days: 7,
      now: "2026-12-14T12:00:00.000Z"
    });

    expect(stats).toEqual({
      window_days: 7,
      total_filtered: 20,
      dropped_count: 14,
      demoted_count: 6,
      thresholded_count: 0,
      by_shield: [
        {
          shield_key: "filter_bots_and_crawlers",
          outcome: "dropped",
          event_count: 14,
          last_sample_title: "Window error",
          last_matched_at: "2026-12-14T10:00:00.000Z"
        },
        {
          shield_key: "demote_rate_limit_429",
          outcome: "demoted",
          event_count: 6,
          last_sample_title: "GET /api/events (429)",
          last_matched_at: "2026-12-14T09:00:00.000Z"
        }
      ]
    });
  });

  it("reports schema availability boolean from pg probe", async () => {
    const readyDb: Queryable = {
      query: vi.fn().mockResolvedValueOnce({ rows: [{ ready: true }] })
    };
    const missingDb: Queryable = {
      query: vi.fn().mockResolvedValueOnce({ rows: [{ ready: false }] })
    };
    expect(await noiseShieldSchemaAvailable(readyDb)).toBe(true);
    expect(await noiseShieldSchemaAvailable(missingDb)).toBe(false);
  });
});
