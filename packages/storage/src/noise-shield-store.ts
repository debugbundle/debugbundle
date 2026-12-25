import { normalizeResourceRoute } from "../../shared-types/src/browser-resource-routes.js";
import type {
  CaptureRuleThresholdCountMode,
  NoiseShieldKey,
  NoiseShieldOutcome,
  NoiseShieldStatItem,
  NoiseShieldStatsSummary
} from "../../shared-types/src/index.js";
import type {
  CaptureRuleThresholdWindowEvent,
  EvaluateCaptureRuleThresholdResult
} from "./capture-rule-threshold-store.js";
import type { Queryable } from "./types.js";

export type ThresholdWindowCandidateRow = {
  event_id: string;
  session_key: string | null;
  resource_route: string | null;
  occurred_at: string | Date;
  received_at: string | Date;
};

/**
 * Pure two-pointer sliding window selector supporting both raw event counts
 * and distinct-session counts across out-of-order receipt arrivals.
 */
export function selectThresholdWindowRows(input: {
  rows: readonly ThresholdWindowCandidateRow[];
  current_event_id: string;
  current_received_ms: number;
  threshold_count: number;
  window_seconds: number;
  count_mode: CaptureRuleThresholdCountMode;
}): {
  crossed: boolean;
  count: number;
  prior_events: CaptureRuleThresholdWindowEvent[];
  consumed_event_ids: string[];
} {
  const windowMs = input.window_seconds * 1000;
  const sorted = input.rows
    .map((row) => {
      const occurredDate = new Date(row.occurred_at);
      const receivedDate = new Date(row.received_at ?? row.occurred_at);
      return {
        event_id: row.event_id,
        subject_key:
          input.count_mode === "distinct_sessions"
            ? (row.session_key ?? row.event_id)
            : row.event_id,
        resource_route: row.resource_route,
        occurred_at: Number.isNaN(occurredDate.getTime()) ? "" : occurredDate.toISOString(),
        received_ms: Number.isNaN(receivedDate.getTime()) ? Number.NaN : receivedDate.getTime()
      };
    })
    .filter((row) => Number.isFinite(row.received_ms))
    .sort((left, right) => {
      if (left.received_ms !== right.received_ms) {
        return left.received_ms - right.received_ms;
      }
      return left.event_id.localeCompare(right.event_id);
    });

  const subjectCounts = new Map<string, number>();
  let left = 0;
  let bestPendingCount = 0;

  for (let right = 0; right < sorted.length; right += 1) {
    const rightRow = sorted[right]!;
    subjectCounts.set(rightRow.subject_key, (subjectCounts.get(rightRow.subject_key) ?? 0) + 1);

    while (left <= right && rightRow.received_ms - sorted[left]!.received_ms > windowMs) {
      const leftKey = sorted[left]!.subject_key;
      const nextCount = (subjectCounts.get(leftKey) ?? 1) - 1;
      if (nextCount <= 0) {
        subjectCounts.delete(leftKey);
      } else {
        subjectCounts.set(leftKey, nextCount);
      }
      left += 1;
    }

    if (rightRow.received_ms >= input.current_received_ms) {
      // Check whether the current event falls within [left..right].
      const windowContainsCurrent =
        sorted[left]!.received_ms <= input.current_received_ms &&
        rightRow.received_ms >= input.current_received_ms;
      if (!windowContainsCurrent) {
        continue;
      }

      if (subjectCounts.size > bestPendingCount) {
        bestPendingCount = subjectCounts.size;
      }

      if (subjectCounts.size >= input.threshold_count) {
        // Include any additional rows with the exact same received_ms as rightRow
        // so simultaneous arrivals at the threshold boundary are consumed atomically.
        let end = right;
        while (end + 1 < sorted.length && sorted[end + 1]!.received_ms === rightRow.received_ms) {
          end += 1;
        }
        const selected = sorted.slice(left, end + 1).sort((a, b) => {
          const cmp = a.occurred_at.localeCompare(b.occurred_at);
          return cmp !== 0 ? cmp : a.event_id.localeCompare(b.event_id);
        });
        const priorEvents: CaptureRuleThresholdWindowEvent[] = [];
        const consumedEventIds: string[] = [];
        for (const item of selected) {
          consumedEventIds.push(item.event_id);
          if (item.event_id !== input.current_event_id) {
            priorEvents.push({
              event_id: item.event_id,
              occurred_at: item.occurred_at,
              resource_route: item.resource_route
            });
          }
        }
        return {
          crossed: true,
          count: subjectCounts.size,
          prior_events: priorEvents,
          consumed_event_ids: consumedEventIds
        };
      }
    }
  }

  return {
    crossed: false,
    count: bestPendingCount,
    prior_events: [],
    consumed_event_ids: []
  };
}

export interface EvaluateNoiseShieldThresholdInput {
  project_id: string;
  shield_key: NoiseShieldKey;
  service_name: string;
  environment: string;
  fingerprint: string;
  event_id: string;
  occurred_at: string;
  received_at: string;
  resource_route?: string | null;
  session_key?: string | null;
  threshold_count: number;
  threshold_window_seconds: number;
  threshold_count_mode?: CaptureRuleThresholdCountMode;
  bucket_key: string;
  acquire_locks?: boolean;
}

export interface RecordNoiseShieldEventInput {
  project_id: string;
  shield_key: NoiseShieldKey;
  outcome: NoiseShieldOutcome;
  sample_title: string;
  matched_at: string;
  count?: number;
}

export interface NoiseShieldStore {
  recordNoiseShieldEvent(input: RecordNoiseShieldEventInput): Promise<void>;
  recordNoiseShieldEventsBatch?(items: readonly RecordNoiseShieldEventInput[]): Promise<void>;
  getNoiseShieldStats(input: {
    project_id: string;
    window_days?: number;
    now?: string;
  }): Promise<NoiseShieldStatsSummary>;
  pruneOldNoiseShieldDailyStats(input: { older_than_date: string }): Promise<number>;
  evaluateNoiseShieldThresholdGate(
    input: EvaluateNoiseShieldThresholdInput
  ): Promise<EvaluateCaptureRuleThresholdResult>;
  consumeNoiseShieldThresholdEvents(input: { event_ids: readonly string[] }): Promise<void>;
  pruneExpiredNoiseShieldThresholdEvents(input: { now: string; limit: number }): Promise<number>;
}

function toIsoString(value: string | Date): string {
  return new Date(value).toISOString();
}

function toUtcDateString(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString().slice(0, 10)
    : parsed.toISOString().slice(0, 10);
}

export function createPostgresNoiseShieldStore(db: Queryable): NoiseShieldStore {
  return {
    async recordNoiseShieldEvent(input): Promise<void> {
      const bucketDate = toUtcDateString(input.matched_at);
      const count = Math.max(1, Math.trunc(input.count ?? 1));
      await db.query(
        `
          INSERT INTO noise_shield_daily_stats (
            project_id,
            bucket_date,
            shield_key,
            outcome,
            event_count,
            last_sample_title,
            last_matched_at
          )
          VALUES ($1, $2::date, $3, $4, $7::int, $5, $6::timestamptz)
          ON CONFLICT (project_id, bucket_date, shield_key, outcome)
          DO UPDATE SET
            event_count = noise_shield_daily_stats.event_count + EXCLUDED.event_count,
            last_sample_title = EXCLUDED.last_sample_title,
            last_matched_at = GREATEST(noise_shield_daily_stats.last_matched_at, EXCLUDED.last_matched_at)
        `,
        [
          input.project_id,
          bucketDate,
          input.shield_key,
          input.outcome,
          input.sample_title.slice(0, 200),
          input.matched_at,
          count
        ]
      );
    },

    async recordNoiseShieldEventsBatch(items): Promise<void> {
      if (items.length === 0) {
        return;
      }
      const aggregated = new Map<
        string,
        {
          project_id: string;
          bucket_date: string;
          shield_key: NoiseShieldKey;
          outcome: NoiseShieldOutcome;
          count: number;
          sample_title: string;
          matched_at: string;
        }
      >();
      for (const item of items) {
        const bucketDate = toUtcDateString(item.matched_at);
        const key = `${item.project_id}\0${bucketDate}\0${item.shield_key}\0${item.outcome}`;
        const addCount = Math.max(1, Math.trunc(item.count ?? 1));
        const existing = aggregated.get(key);
        if (existing === undefined) {
          aggregated.set(key, {
            project_id: item.project_id,
            bucket_date: bucketDate,
            shield_key: item.shield_key,
            outcome: item.outcome,
            count: addCount,
            sample_title: item.sample_title.slice(0, 200),
            matched_at: item.matched_at
          });
        } else {
          existing.count += addCount;
          if (item.matched_at >= existing.matched_at) {
            existing.matched_at = item.matched_at;
            existing.sample_title = item.sample_title.slice(0, 200);
          }
        }
      }
      const rows = [...aggregated.values()];
      await db.query(
        `
          INSERT INTO noise_shield_daily_stats (
            project_id,
            bucket_date,
            shield_key,
            outcome,
            event_count,
            last_sample_title,
            last_matched_at
          )
          SELECT *
          FROM unnest(
            $1::uuid[],
            $2::date[],
            $3::text[],
            $4::text[],
            $5::int[],
            $6::text[],
            $7::timestamptz[]
          )
          ON CONFLICT (project_id, bucket_date, shield_key, outcome)
          DO UPDATE SET
            event_count = noise_shield_daily_stats.event_count + EXCLUDED.event_count,
            last_sample_title = EXCLUDED.last_sample_title,
            last_matched_at = GREATEST(noise_shield_daily_stats.last_matched_at, EXCLUDED.last_matched_at)
        `,
        [
          rows.map((r) => r.project_id),
          rows.map((r) => r.bucket_date),
          rows.map((r) => r.shield_key),
          rows.map((r) => r.outcome),
          rows.map((r) => r.count),
          rows.map((r) => r.sample_title),
          rows.map((r) => r.matched_at)
        ]
      );
    },

    async getNoiseShieldStats(input): Promise<NoiseShieldStatsSummary> {
      const windowDays = Math.max(1, Math.min(30, input.window_days ?? 7));
      const nowMs = input.now ? Date.parse(input.now) : Date.now();
      const sinceDate = new Date(
        (Number.isFinite(nowMs) ? nowMs : Date.now()) - (windowDays - 1) * 86_400_000
      )
        .toISOString()
        .slice(0, 10);

      const result = await db.query<{
        shield_key: NoiseShieldKey;
        outcome: NoiseShieldOutcome;
        event_count: number | string;
        last_sample_title: string | null;
        last_matched_at: string | Date | null;
      }>(
        `
          SELECT
            shield_key,
            outcome,
            sum(event_count)::int AS event_count,
            (array_agg(last_sample_title ORDER BY last_matched_at DESC))[1] AS last_sample_title,
            max(last_matched_at) AS last_matched_at
          FROM noise_shield_daily_stats
          WHERE project_id = ANY(debugbundle_project_origins(debugbundle_canonical_project($1::uuid)))
            AND bucket_date >= $2::date
          GROUP BY shield_key, outcome
          ORDER BY sum(event_count) DESC, shield_key ASC, outcome ASC
        `,
        [input.project_id, sinceDate]
      );

      let totalFiltered = 0;
      let droppedCount = 0;
      let demotedCount = 0;
      let thresholdedCount = 0;
      const byShield: NoiseShieldStatItem[] = result.rows.map((row) => {
        const count = Number(row.event_count);
        totalFiltered += count;
        if (row.outcome === "dropped") droppedCount += count;
        else if (row.outcome === "demoted") demotedCount += count;
        else if (row.outcome === "thresholded") thresholdedCount += count;
        return {
          shield_key: row.shield_key,
          outcome: row.outcome,
          event_count: count,
          last_sample_title: row.last_sample_title ?? null,
          last_matched_at: row.last_matched_at === null ? null : toIsoString(row.last_matched_at)
        };
      });

      return {
        window_days: windowDays,
        total_filtered: totalFiltered,
        dropped_count: droppedCount,
        demoted_count: demotedCount,
        thresholded_count: thresholdedCount,
        by_shield: byShield
      };
    },

    async pruneOldNoiseShieldDailyStats(input): Promise<number> {
      const result = await db.query<{ bucket_date: string }>(
        `
          DELETE FROM noise_shield_daily_stats
          WHERE bucket_date < $1::date
          RETURNING bucket_date::text AS bucket_date
        `,
        [input.older_than_date]
      );
      return result.rows.length;
    },

    async evaluateNoiseShieldThresholdGate(
      input: EvaluateNoiseShieldThresholdInput
    ): Promise<EvaluateCaptureRuleThresholdResult> {
      if (input.acquire_locks !== false) {
        await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
          JSON.stringify([
            "noise_shield_threshold",
            input.project_id,
            input.service_name,
            input.environment,
            input.shield_key,
            input.bucket_key
          ])
        ]);
        await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
          JSON.stringify([
            input.project_id,
            input.service_name,
            input.environment,
            input.fingerprint
          ])
        ]);
      }

      const receivedMs = Date.parse(input.received_at);
      if (!Number.isFinite(receivedMs)) {
        return { status: "bypass" };
      }

      const existingIncidentResult = await db.query<{
        id: string;
        status: "open" | "resolved" | "regressed";
        resolved_at: string | Date | null;
      }>(
        `
          SELECT i.id, i.status, i.resolved_at
          FROM incidents i
          JOIN services s ON s.id = i.service_id
          WHERE i.project_id = $1
            AND i.environment = $2
            AND s.name = $3
            AND i.fingerprint = $4
          LIMIT 1
        `,
        [input.project_id, input.environment, input.service_name, input.fingerprint]
      );

      const existingIncident = existingIncidentResult.rows[0] ?? null;
      if (
        existingIncident !== null &&
        (existingIncident.status === "open" || existingIncident.status === "regressed")
      ) {
        return { status: "bypass" };
      }

      const resolvedMs =
        existingIncident?.status === "resolved" && existingIncident.resolved_at !== null
          ? Date.parse(toIsoString(existingIncident.resolved_at))
          : Number.NEGATIVE_INFINITY;

      if (receivedMs < resolvedMs) {
        return { status: "pending", count: 0 };
      }

      const windowStartIso = new Date(
        Math.max(receivedMs - input.threshold_window_seconds * 1000, resolvedMs)
      ).toISOString();
      const windowEndIso = new Date(
        receivedMs + input.threshold_window_seconds * 1000
      ).toISOString();
      const normalizedRoute = normalizeResourceRoute(input.resource_route ?? null);

      await db.query(
        `
          INSERT INTO noise_shield_threshold_events (
            event_id,
            project_id,
            shield_key,
            service_name,
            environment,
            bucket_key,
            session_key,
            resource_route,
            occurred_at,
            received_at,
            expires_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz, $10::timestamptz, $11::timestamptz)
          ON CONFLICT (event_id) DO NOTHING
        `,
        [
          input.event_id,
          input.project_id,
          input.shield_key,
          input.service_name,
          input.environment,
          input.bucket_key,
          input.session_key ?? null,
          normalizedRoute,
          input.occurred_at,
          input.received_at,
          windowEndIso
        ]
      );

      const nearbyResult = await db.query<ThresholdWindowCandidateRow>(
        `
          SELECT event_id::text AS event_id, session_key, resource_route, occurred_at, received_at
          FROM noise_shield_threshold_events
          WHERE project_id = $1
            AND shield_key = $2
            AND service_name = $3
            AND environment = $4
            AND bucket_key = $5
            AND received_at >= $6::timestamptz
            AND received_at <= $7::timestamptz
          ORDER BY received_at ASC, event_id ASC
          LIMIT 500
        `,
        [
          input.project_id,
          input.shield_key,
          input.service_name,
          input.environment,
          input.bucket_key,
          windowStartIso,
          windowEndIso
        ]
      );

      const evaluated = selectThresholdWindowRows({
        rows: nearbyResult.rows,
        current_event_id: input.event_id,
        current_received_ms: receivedMs,
        threshold_count: input.threshold_count,
        window_seconds: input.threshold_window_seconds,
        count_mode: input.threshold_count_mode ?? "distinct_sessions"
      });

      if (!evaluated.crossed) {
        return { status: "pending", count: evaluated.count };
      }

      return {
        status: "crossed",
        prior_events: evaluated.prior_events,
        consumed_event_ids: evaluated.consumed_event_ids
      };
    },

    async consumeNoiseShieldThresholdEvents(input): Promise<void> {
      if (input.event_ids.length === 0) {
        return;
      }
      await db.query(
        `
          DELETE FROM noise_shield_threshold_events
          WHERE event_id = ANY($1::uuid[])
        `,
        [input.event_ids]
      );
    },

    async pruneExpiredNoiseShieldThresholdEvents(input): Promise<number> {
      const result = await db.query<{ event_id: string }>(
        `
          DELETE FROM noise_shield_threshold_events
          WHERE event_id IN (
            SELECT event_id
            FROM noise_shield_threshold_events
            WHERE expires_at <= $1::timestamptz
            ORDER BY expires_at ASC, event_id ASC
            LIMIT $2
          )
          RETURNING event_id::text AS event_id
        `,
        [input.now, Math.max(1, Math.trunc(Number.isFinite(input.limit) ? input.limit : 100))]
      );
      return result.rows.length;
    }
  };
}
