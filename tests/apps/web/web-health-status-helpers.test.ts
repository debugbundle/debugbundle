import { describe, expect, it } from "vitest";

import {
  buildHealthStatusDayRange,
  buildHealthStatusProjects,
  deriveHealthStatusImpact,
  formatDowntime,
  formatHealthDayStatusLabel,
  formatStatusDayLabel,
  formatStatusUptime
} from "../../../apps/web/src/pages/health-status-page-utils.js";
import { summarizeHealthStatusToday } from "../../../apps/web/src/lib/health-status-summary.js";
import type {
  AvailabilityCheckDailyRollupRecord,
  AvailabilityCheckRecord,
  ProjectRecord
} from "../../../apps/web/src/lib/api.js";

function buildProject(overrides: Partial<ProjectRecord> = {}): ProjectRecord {
  return {
    project_id: "proj_1",
    organization_id: "org_1",
    name: "Primary app",
    slug: "primary-app",
    environment_default: "production",
    color_tag: null,
    organization_plan: "team",
    metrics: {
      open_incidents: 0,
      regressed_incidents: 0,
      open_improvements: 0,
      attention_incidents_today: 0,
      opened_incidents_today: 0,
      opened_incidents_month: 0,
      monthly_bundle_requests: 0,
      monthly_raw_ingested_events: 0,
      retained_bundles: 0,
      monthly_alert_deliveries: 0
    },
    created_at: "2026-06-01T00:00:00.000Z",
    updated_at: "2026-06-01T00:00:00.000Z",
    ...overrides
  };
}

function buildCheck(overrides: Partial<AvailabilityCheckRecord> = {}): AvailabilityCheckRecord {
  return {
    check_id: "chk_1",
    project_id: "proj_1",
    name: "Primary app",
    url: "https://app.example.com/health",
    method: "GET",
    expected_status_min: 200,
    expected_status_max: 399,
    timeout_ms: 5000,
    interval_seconds: 60,
    failure_threshold: 3,
    recovery_threshold: 2,
    environment: "production",
    service_name: "web",
    enabled: true,
    status: "passing",
    paused_reason: null,
    organization_plan: "team",
    consecutive_failures: 0,
    consecutive_successes: 4,
    linked_incident_id: null,
    linked_incident_status: null,
    last_checked_at: "2026-06-15T10:00:00.000Z",
    next_check_at: "2026-06-15T10:01:00.000Z",
    last_result_status: "success",
    last_result_http_status: 200,
    last_result_error_kind: null,
    last_result_error_message: null,
    last_result_duration_ms: 180,
    created_at: "2026-06-01T00:00:00.000Z",
    updated_at: "2026-06-15T10:00:00.000Z",
    ...overrides
  };
}

function buildRollup(
  overrides: Partial<AvailabilityCheckDailyRollupRecord> = {}
): AvailabilityCheckDailyRollupRecord {
  return {
    check_id: "chk_1",
    project_id: "proj_1",
    day: "2026-06-15",
    state: "operational",
    total_checks: 10,
    successful_checks: 10,
    failed_checks: 0,
    degraded_checks: 0,
    avg_duration_ms: 180,
    first_checked_at: "2026-06-15T00:00:00.000Z",
    last_checked_at: "2026-06-15T23:00:00.000Z",
    downtime_seconds: 0,
    incident_ids: [],
    ...overrides
  };
}

describe("health status helpers", () => {
  it("distinguishes fully paused checks from checks still waiting for a result", () => {
    expect(
      summarizeHealthStatusToday(
        [buildCheck({ status: "paused" }), buildCheck({ check_id: "chk_2", status: "paused" })],
        new Map(),
        "project"
      )
    ).toEqual({
      state: "paused",
      value: "Paused",
      description: "2 checks paused in this project"
    });
    expect(
      summarizeHealthStatusToday(
        [buildCheck({ status: "unknown" }), buildCheck({ check_id: "chk_2", status: "paused" })],
        new Map(),
        "workspace"
      )
    ).toEqual({
      state: "unknown",
      value: "No data",
      description: "2 checks waiting for first result across all projects"
    });
    expect(summarizeHealthStatusToday([buildCheck({ status: "unknown" })], new Map())).toEqual({
      state: "unknown",
      value: "No data",
      description: "1 check waiting for first result"
    });
  });

  it("summarizes current health status for today cards", () => {
    expect(summarizeHealthStatusToday([], new Map(), "workspace")).toEqual({
      state: "not_set",
      value: "Not set",
      description: "No health checks configured"
    });
    expect(
      summarizeHealthStatusToday(
        [buildCheck(), buildCheck({ check_id: "chk_2" })],
        new Map([
          ["chk_1", [buildRollup({ day: "2026-06-15" })]],
          ["chk_2", [buildRollup({ check_id: "chk_2", day: "2026-06-15" })]]
        ]),
        "workspace"
      )
    ).toEqual({
      state: "operational",
      value: "100%",
      description: "2 checks passing across all projects"
    });
    expect(
      summarizeHealthStatusToday(
        [buildCheck({ status: "failing" })],
        new Map([
          ["chk_1", [buildRollup({ total_checks: 10, successful_checks: 9, failed_checks: 1 })]]
        ]),
        "project"
      )
    ).toEqual({
      state: "down",
      value: "90.00%",
      description: "1 check failing in this project"
    });
    expect(
      summarizeHealthStatusToday(
        [buildCheck(), buildCheck({ check_id: "chk_2", status: "failing" })],
        new Map([
          [
            "chk_1",
            [buildRollup({ day: "2026-06-15", total_checks: 1250, successful_checks: 1250 })]
          ],
          [
            "chk_2",
            [
              buildRollup({
                check_id: "chk_2",
                day: "2026-06-15",
                total_checks: 1250,
                successful_checks: 1249,
                failed_checks: 1
              })
            ]
          ]
        ]),
        "workspace"
      )
    ).toEqual({
      state: "down",
      value: "99.96%",
      description: "1 check failing across all projects"
    });
    expect(
      summarizeHealthStatusToday(
        [buildCheck()],
        new Map([
          [
            "chk_1",
            [
              buildRollup({
                day: "2026-06-14",
                total_checks: 1250,
                successful_checks: 1249,
                failed_checks: 1
              }),
              buildRollup({
                day: "2026-06-15",
                total_checks: 1250,
                successful_checks: 1250,
                failed_checks: 0
              })
            ]
          ]
        ]),
        "project"
      )
    ).toEqual({
      state: "operational",
      value: "100%",
      description: "1 check passing in this project"
    });
  });

  it("builds a UTC 30-day range ending on the provided day", () => {
    expect(buildHealthStatusDayRange(new Date("2026-06-16T18:30:00.000Z"), 3)).toEqual([
      "2026-06-14",
      "2026-06-15",
      "2026-06-16"
    ]);
  });

  it("groups checks by project and fills missing days as unknown", () => {
    const project = buildProject();
    const check = buildCheck();
    const summaries = buildHealthStatusProjects(
      [
        {
          project,
          checks: [check],
          rollupsByCheckId: new Map([
            [
              check.check_id,
              [
                buildRollup({
                  day: "2026-06-15",
                  total_checks: 10,
                  successful_checks: 9,
                  failed_checks: 1,
                  downtime_seconds: 60,
                  state: "degraded"
                })
              ]
            ]
          ])
        }
      ],
      ["2026-06-14", "2026-06-15", "2026-06-16"]
    );

    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.checks[0]?.days).toEqual([
      expect.objectContaining({ day: "2026-06-14", state: "unknown", total_checks: 0 }),
      expect.objectContaining({
        day: "2026-06-15",
        state: "degraded",
        impact: "minor",
        failed_checks: 1
      }),
      expect.objectContaining({ day: "2026-06-16", state: "unknown", total_checks: 0 })
    ]);
    expect(summaries[0]?.uptime_percentage).toBe(90);
  });

  it("uses all measured days in the displayed window for historical uptime", () => {
    const project = buildProject();
    const check = buildCheck();
    const summaries = buildHealthStatusProjects(
      [
        {
          project,
          checks: [check],
          rollupsByCheckId: new Map([
            [
              check.check_id,
              [
                buildRollup({
                  day: "2026-06-14",
                  total_checks: 1250,
                  successful_checks: 1249,
                  failed_checks: 1,
                  state: "degraded"
                }),
                buildRollup({
                  day: "2026-06-15",
                  total_checks: 1250,
                  successful_checks: 1250,
                  failed_checks: 0,
                  state: "operational"
                })
              ]
            ]
          ])
        }
      ],
      ["2026-06-14", "2026-06-15"]
    );

    expect(summaries[0]?.uptime_percentage).toBeCloseTo(99.96);
    expect(summaries[0]?.checks[0]?.uptime_percentage).toBeCloseTo(99.96);
    expect(summaries[0]?.current_state).toBe("operational");
  });

  it("weights verified check counts and excludes unknown days and out-of-window history", () => {
    const summaries = buildHealthStatusProjects(
      [
        {
          project: buildProject(),
          checks: [
            buildCheck(),
            buildCheck({ check_id: "chk_2" }),
            buildCheck({ check_id: "chk_3" })
          ],
          rollupsByCheckId: new Map([
            [
              "chk_1",
              [
                buildRollup({ day: "2026-06-13", total_checks: 10_000, successful_checks: 10_000 }),
                buildRollup({
                  day: "2026-06-14",
                  total_checks: 100,
                  successful_checks: 50,
                  failed_checks: 50
                })
              ]
            ],
            ["chk_2", [buildRollup({ day: "2026-06-15", total_checks: 1, successful_checks: 1 })]]
          ])
        }
      ],
      ["2026-06-14", "2026-06-15", "2026-06-16"]
    );

    expect(summaries[0]?.uptime_percentage).toBeCloseTo((51 / 101) * 100);
    expect(summaries[0]?.checks.map((summary) => summary.uptime_percentage)).toEqual([
      50,
      100,
      null
    ]);
    expect(summaries[0]?.days[2]).toMatchObject({ state: "unknown", total_checks: 0 });
  });

  it("uses worst project state and counts active linked availability incidents", () => {
    const project = buildProject();
    const summaries = buildHealthStatusProjects(
      [
        {
          project,
          checks: [
            buildCheck({ check_id: "chk_ok", status: "passing", linked_incident_id: null }),
            buildCheck({
              check_id: "chk_down",
              status: "failing",
              linked_incident_id: "inc_1",
              linked_incident_status: "open"
            })
          ],
          rollupsByCheckId: new Map([
            ["chk_ok", [buildRollup({ check_id: "chk_ok", state: "operational" })]],
            [
              "chk_down",
              [buildRollup({ check_id: "chk_down", state: "degraded", degraded_checks: 2 })]
            ]
          ])
        }
      ],
      ["2026-06-15"]
    );

    expect(summaries[0]?.current_state).toBe("down");
    expect(summaries[0]?.active_incident_count).toBe(1);
    expect(summaries[0]?.days[0]).toEqual(expect.objectContaining({ state: "degraded" }));
  });

  it("ignores resolved linked incidents in the active count", () => {
    const project = buildProject();
    const summaries = buildHealthStatusProjects(
      [
        {
          project,
          checks: [
            buildCheck({
              check_id: "chk_down",
              status: "failing",
              linked_incident_id: "inc_1",
              linked_incident_status: "resolved"
            })
          ],
          rollupsByCheckId: new Map([
            ["chk_down", [buildRollup({ check_id: "chk_down", state: "degraded" })]]
          ])
        }
      ],
      ["2026-06-15"]
    );

    expect(summaries[0]?.active_incident_count).toBe(0);
  });

  it("labels UTC history days consistently for visitors west of UTC", () => {
    const previousTimezone = process.env["TZ"];
    process.env["TZ"] = "America/Los_Angeles";
    try {
      expect(
        formatStatusDayLabel({
          ...buildRollup({ day: "2026-06-15", state: "operational" }),
          impact: "none"
        })
      ).toMatch(/^Jun 15:/);
    } finally {
      if (previousTimezone === undefined) delete process.env["TZ"];
      else process.env["TZ"] = previousTimezone;
    }
  });

  it("formats uptime and accessible day labels", () => {
    expect(formatStatusUptime(null)).toBe("No data");
    expect(formatStatusUptime(100)).toBe("100%");
    expect(formatStatusUptime(99.996)).toBe("100%");
    expect(formatStatusUptime(99)).toBe("99.00%");
    expect(formatStatusUptime(99.987)).toBe("99.99%");
    expect(
      formatStatusDayLabel({
        ...buildRollup({
          day: "2026-06-15",
          state: "degraded",
          total_checks: 12,
          failed_checks: 2,
          downtime_seconds: 120
        }),
        impact: "minor"
      })
    ).toContain("brief interruption, 2 failed of 12 checks, 2m downtime");
  });

  it("separates degraded blips from threshold-backed outage days", () => {
    const minorDay = buildRollup({ state: "degraded", failed_checks: 1, degraded_checks: 1 });
    const elevatedDay = buildRollup({ state: "degraded", failed_checks: 3, degraded_checks: 3 });
    const outageDay = buildRollup({ state: "down", failed_checks: 3, incident_ids: ["inc_1"] });

    expect(deriveHealthStatusImpact(minorDay, 3)).toBe("minor");
    expect(formatHealthDayStatusLabel({ ...minorDay, impact: "minor" })).toBe("Brief interruption");
    expect(deriveHealthStatusImpact(elevatedDay, 3)).toBe("elevated");
    expect(formatHealthDayStatusLabel({ ...elevatedDay, impact: "elevated" })).toBe("Unstable");
    expect(deriveHealthStatusImpact(outageDay, 3)).toBe("outage");
    expect(formatHealthDayStatusLabel({ ...outageDay, impact: "outage" })).toBe("Down");
  });

  it.each([
    [3599, "elevated"],
    [3600, "outage"],
    [5100, "outage"]
  ] as const)(
    "shows historical downtime of %s seconds with impact %s without an incident reference",
    (downtime_seconds, expected) => {
      const day = buildRollup({
        state: "degraded",
        total_checks: 1440,
        successful_checks: 1380,
        failed_checks: 60,
        downtime_seconds,
        incident_ids: []
      });
      expect(deriveHealthStatusImpact(day, 3)).toBe(expected);
    }
  );

  it("does not combine different checks' brief interruptions into a one-hour outage", () => {
    const checks = [buildCheck(), buildCheck({ check_id: "chk_2" })];
    const [summary] = buildHealthStatusProjects(
      [
        {
          project: buildProject(),
          checks,
          rollupsByCheckId: new Map(
            checks.map((check) => [
              check.check_id,
              [
                buildRollup({
                  check_id: check.check_id,
                  state: "degraded",
                  total_checks: 60,
                  successful_checks: 30,
                  failed_checks: 30,
                  downtime_seconds: 1800
                })
              ]
            ])
          )
        }
      ],
      ["2026-06-15"]
    );
    expect(summary?.days[0]).toMatchObject({ impact: "elevated", downtime_seconds: 3600 });
    expect(formatStatusDayLabel(summary!.days[0]!, "project")).toContain("1h total check downtime");
  });

  it.each([
    [0, "no recorded"],
    [59, "59s"],
    [60, "1m"],
    [89, "1m 29s"],
    [3600, "1h"],
    [5100, "1h 25m"],
    [24840, "6h 54m"],
    [3661, "1h 1m 1s"]
  ])("formats %s seconds of downtime precisely", (seconds, expected) => {
    expect(formatDowntime(seconds)).toBe(expected);
  });
});
