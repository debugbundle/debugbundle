import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import { migrateStorageSchema } from "../../packages/storage/src/schema-migrations.js";
import { createSecurityStore } from "../../packages/storage/src/security-store.js";
import { recordRequestSecurity } from "../../packages/storage/src/request-security.js";
import {
  processSecurityWindow,
  pruneSecurityHistory
} from "../../packages/storage/src/security-worker.js";
import {
  deliverSecurityAlerts,
  enqueueDueSecurityAlerts
} from "../../packages/storage/src/security-delivery.js";
import { runInTransaction } from "../../packages/storage/src/transaction.js";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.js";

runIntegration("automatic request evidence", () => {
  const pool = createIntegrationPool(),
    db = createQueryable(pool),
    project = randomUUID(),
    owner = randomUUID(),
    org = randomUUID(),
    store = createSecurityStore(db);

  beforeAll(async () => {
    await bootstrapStorageSchema(db);
    await migrateStorageSchema(db);
    await seedOwnedProject({
      pool,
      projectId: project,
      organizationId: org,
      organizationName: "Security",
      organizationSlug: org,
      projectName: "project",
      projectSlug: project,
      ownerUserId: owner,
      organizationPlan: "team"
    });
    await pool.query("UPDATE users SET email_verified_at=now() WHERE id=$1", [owner]);
    // Configure a standard project alert rule: qualifying medium+ findings notify automatically.
    await pool.query(
      `INSERT INTO alert_rules(id, project_id, created_by_user_id, channel, condition_type, config, is_enabled)
       VALUES ($1, $2, $3, 'email', 'new_incident', '{"to":"owner@example.test"}'::jsonb, true)`,
      [randomUUID(), project, owner]
    );
  });

  afterAll(async () => pool.end());

  function observe(
    service: string,
    status = 429,
    path = "/never-retain/me?key=private",
    id = randomUUID(),
    at = new Date().toISOString(),
    occurred = at,
    extra?: { sdk_name?: string; runtime?: string }
  ) {
    return runInTransaction(db, (tx) =>
      recordRequestSecurity(tx, {
        projectId: project,
        receivedAt: at,
        event: {
          event_id: id,
          ...(extra?.sdk_name ? { sdk_name: extra.sdk_name } : {}),
          service: {
            name: service,
            environment: "production",
            ...(extra?.runtime ? { runtime: extra.runtime } : {})
          },
          occurred_at: occurred,
          payload: { method: status === 404 ? "GET" : "POST", path, response_status: status }
        }
      })
    );
  }

  const findings = async (service: string) =>
    (await store.findings(project, { status: "all", offset: 0 })).findings.filter(
      (f) => f.service === service
    );
  const source = async (service: string) =>
    (await store.sources(project)).find((s) => s.service === service && s.automatic)!;

  it("ignores browser and mobile client SDK request events", async () => {
    for (let i = 0; i < 15; i++) {
      await observe("web-client", 429, "/api/login", randomUUID(), undefined, undefined, {
        sdk_name: "@debugbundle/sdk-browser",
        runtime: "browser"
      });
      await observe("ios-client", 429, "/api/login", randomUUID(), undefined, undefined, {
        sdk_name: "debugbundle-swift",
        runtime: "ios"
      });
    }
    expect(await source("web-client")).toBeUndefined();
    expect(await source("ios-client")).toBeUndefined();
    expect(await findings("web-client")).toHaveLength(0);
    expect(await findings("ios-client")).toHaveLength(0);
  });

  it("isolates retries and concurrent workers, routes medium findings through existing alert rules, and respects pause/resume", async () => {
    const service = "api",
      id = randomUUID();
    await Promise.all(Array.from({ length: 5 }, () => observe(service, 429, undefined, id)));
    await Promise.all(Array.from({ length: 10 }, () => observe(service)));
    expect(await findings(service)).toHaveLength(0);
    await Promise.all([observe(service), observe(service)]);
    expect(await findings(service)).toMatchObject([
      {
        name: "request.rate_limited",
        severity: "medium",
        status: "open",
        episode_count: 1,
        total: 13,
        source_revoked: false,
        reasons: ["rate_limit_burst"]
      }
    ]);
    const s = await source(service);
    expect(s).toMatchObject({
      automatic: true,
      received: 13,
      enabled: true,
      revoked: false
    });
    expect(await store.rotate(project, s.id)).toBeNull();
    expect(await store.revoke(project, s.id)).toBe(false);
    expect(await store.create(project, { service, environment: "production" })).toBeTruthy();
    expect(
      (await pool.query("SELECT count(*) FROM security_receipts WHERE source_id=$1", [s.id]))
        .rows[0].count
    ).toBe("0");
    const observations = await pool.query(
      "SELECT * FROM security_request_observations WHERE source_id=$1",
      [s.id]
    );
    expect(JSON.stringify(observations.rows)).not.toMatch(/never-retain|private/);

    // Deliver the finding automatically via the project's existing Email alert rule.
    await pool.query(
      "UPDATE security_findings SET alert_pending_at=now() WHERE source_id=$1 AND alert_pending_at IS NOT NULL",
      [s.id]
    );
    const prefs = { decide: vi.fn().mockResolvedValue({ mode: "immediate" }) };
    await enqueueDueSecurityAlerts({ db, preferences: prefs, emailAggregationWindowSeconds: 0 });
    const send = vi.fn().mockResolvedValue(undefined);
    await deliverSecurityAlerts({
      db,
      baseUrl: "https://example.test",
      transport: { send },
      preferences: prefs
    });
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[0].text).toContain("reported");
    expect(JSON.stringify(send.mock.calls)).not.toContain("never-retain");

    // Pausing stops collection & detection immediately and prevents stale pre-resume receipts from firing.
    const setEnabled = async (enabled: boolean) => {
      const saved = await store.configure(project, s.id, enabled);
      // JS timestamps have millisecond resolution. Simulate a receipt strictly after the SQL fence.
      await pool.query("SELECT pg_sleep(0.01)");
      return saved;
    };
    expect(await setEnabled(false)).toBe(true);
    await observe(service);
    expect((await source(service)).received).toBe(13);
    expect(await setEnabled(true)).toBe(true);
    await observe(
      service,
      429,
      undefined,
      randomUUID(),
      new Date(Date.now() - 10000).toISOString()
    );
    expect((await source(service)).received).toBe(13);
  });

  it("orders late events by receipt, keeps the window half open, and suppresses pending alerts when paused", async () => {
    const at = new Date().toISOString();
    const service = "delayed",
      old = new Date(Date.parse(at) - 20000).toISOString();
    for (let i = 0; i < 11; i++) await observe(service, 429, "/api", randomUUID(), at);
    const s = await source(service);
    await pool.query(
      "UPDATE security_request_observations SET received_at=$2::timestamptz-interval '5 minutes' WHERE event_id=(SELECT event_id FROM security_request_observations WHERE source_id=$1 LIMIT 1)",
      [s.id, at]
    );
    await observe(service, 429, "/api", randomUUID(), old);
    expect(await findings(service)).toHaveLength(0);
    await observe(service, 429, "/api", randomUUID(), old);
    const first = (await findings(service))[0]!;
    expect(first.total).toBe(12);
    expect(new Date(first.window_end).toISOString()).toBe(at);
    // Pausing clears alert_pending_at and suppresses pending deliveries.
    await store.configure(project, s.id, false);
    expect(
      (
        await pool.query(
          "SELECT 1 FROM security_findings WHERE source_id=$1 AND alert_pending_at IS NOT NULL",
          [s.id]
        )
      ).rowCount
    ).toBe(0);
    // Resuming accepts only receipts arriving after effective_from.
    await store.configure(project, s.id, true);
    await observe(service, 429, "/api", randomUUID(), old);
    expect((await source(service)).received).toBe(13);
  });

  it("uses a separate equal comparison window, ignores stale data and expires short-lived evidence", async () => {
    const service = "comparison";
    const old = new Date(Date.now() - 301000).toISOString();
    await observe(service, 401, "/login", randomUUID(), old);
    await observe(service, 401, "/login", randomUUID(), new Date().toISOString(), old);
    await observe("bad scope");
    await observe(service, 404, "/favicon.ico");
    expect(await source(service)).toBeUndefined();
    for (let i = 0; i < 3; i++) await observe(service, 401, "/login");
    const s = await source(service);
    await pool.query(
      "UPDATE security_request_observations SET received_at=now()-interval '6 minutes' WHERE source_id=$1",
      [s.id]
    );
    for (let i = 0; i < 10; i++) await observe(service, 401, "/login");
    expect(await findings(service)).toMatchObject([
      { name: "request.unauthorized", total: 10, reasons: ["sign_in_increase"] }
    ]);
    for (let i = 0; i < 12; i++) await observe(service, 401, "/other");
    const [listed] = await findings(service);
    expect(listed).toMatchObject({ total: 22 });
    expect(listed).not.toHaveProperty("investigation");
    expect(listed).not.toHaveProperty("trigger_evidence");
    await pool.query(
      "UPDATE security_request_observations SET received_at=now()-interval '2 hours' WHERE source_id=$1",
      [s.id]
    );
    await pruneSecurityHistory(db);
    expect(
      (await pool.query("SELECT 1 FROM security_request_observations WHERE source_id=$1", [s.id]))
        .rowCount
    ).toBe(0);
    expect(await findings(service)).toHaveLength(1);
    await store.configure(project, s.id, false);
    const detail = async () =>
      (await store.findings(project, { status: "all", offset: 0, id: listed!.id })).findings[0]!;
    const record = await detail();
    expect(record.investigation).toMatchObject({
      version: 1,
      evidence_kind: "reported_http",
      count_unit: "responses",
      current_source: { enabled: false, revision: 2 },
      current_request_coverage: null,
      first_matches: [
        {
          reason: "sign_in_increase",
          total: 10,
          comparison: { category: "sign_in", current: 10, previous: 3 }
        },
        { reason: "unauthorized_burst", total: 20, distinct_count: 2, largest: 10 }
      ]
    });
    const match = record.investigation!.first_matches![0]!;
    expect(match.comparison!.previous_end).toEqual(match.window_start);
    expect(Date.parse(match.window_end) - Date.parse(match.comparison!.previous_start)).toBe(
      600000
    );
    expect(record.investigation?.limitations).toEqual(
      expect.arrayContaining(["source_changed", "coverage_unavailable"])
    );
    expect(JSON.stringify(record)).not.toMatch(/\/login|\/other|group_key|trigger_evidence/);
    await pool.query("UPDATE security_findings SET trigger_evidence=NULL WHERE id=$1", [
      listed!.id
    ]);
    expect((await detail()).investigation).toMatchObject({
      first_matches: null,
      limitations: expect.arrayContaining(["first_matches_unavailable"])
    });
  });

  it("keeps first matches unknown when trigger_evidence is incomplete", async () => {
    const service = "mixed-workers";
    for (let i = 0; i < 12; i++) await observe(service);
    const id = (await findings(service))[0]!.id;
    await pool.query("UPDATE security_findings SET trigger_evidence='{}' WHERE id=$1", [id]);
    await observe(service);
    expect(
      (await store.findings(project, { status: "all", offset: 0, id })).findings[0]
    ).toMatchObject({
      total: 13,
      investigation: { first_matches: null }
    });
  });

  it("bounds storage under pressure, exposes limited coverage and stops at 20 automatic scopes", async () => {
    await observe("limited");
    const s = await source("limited");
    await pool.query(
      `INSERT INTO security_request_observations(source_id,event_id,revision,received_at,occurred_at,name,category)
      SELECT $1,gen_random_uuid(),1,now(),now(),'request.rate_limited','other' FROM generate_series(1,1999)`,
      [s.id]
    );
    await observe("limited");
    await observe("limited");
    expect(await source("limited")).toMatchObject({ limited: true, received: 1 });
    expect(await findings("limited")).toHaveLength(0);
    const other = randomUUID();
    await seedOwnedProject({
      pool,
      projectId: other,
      organizationId: randomUUID(),
      organizationName: "Quota",
      organizationSlug: other,
      projectName: "quota",
      projectSlug: other
    });
    await pool.query(
      `INSERT INTO security_sources(id,project_id,service,environment,automatic)
     SELECT gen_random_uuid(),$1,'service-'||i,'production',true FROM generate_series(1,20) i`,
      [other]
    );
    const at = new Date().toISOString();
    await runInTransaction(db, (tx) =>
      recordRequestSecurity(tx, {
        projectId: other,
        receivedAt: at,
        event: {
          event_id: randomUUID(),
          service: { name: "overflow", environment: "production" },
          occurred_at: at,
          payload: { method: "GET", path: "/a", response_status: 429 }
        }
      })
    );
    expect(await store.sources(other)).toHaveLength(20);
  });

  it("counts independent confirmed missing categories as low severity and keeps them quiet on default incident rules", async () => {
    for (let i = 0; i < 9; i++) await observe("probe", 404, "/.env");
    expect(await findings("probe")).toHaveLength(0);
    await observe("probe", 404, "/.git/config");
    await observe("probe", 404, "/vendor/phpunit/other");
    const probeFindings = await findings("probe");
    expect(probeFindings).toMatchObject([
      {
        name: "request.probe_pattern",
        severity: "low",
        total: 11,
        distinct_count: 3,
        largest: 9
      }
    ]);
    // Low-severity probe patterns must NOT trigger ordinary new_incident rules.
    await pool.query("UPDATE security_findings SET alert_pending_at=now() WHERE id=$1", [
      probeFindings[0]!.id
    ]);
    const prefs = { decide: vi.fn().mockResolvedValue({ mode: "immediate" }) };
    await enqueueDueSecurityAlerts({ db, preferences: prefs, emailAggregationWindowSeconds: 0 });
    expect(
      (
        await pool.query("SELECT 1 FROM security_alert_deliveries WHERE finding_id=$1", [
          probeFindings[0]!.id
        ])
      ).rowCount
    ).toBe(0);
  });

  it("requests a prompt follow-up only for full retention batches, prunes 366d report facts, and preserves pending decisions", async () => {
    await observe("retention");
    const automatic = await source("retention");
    const manual = (await store.create(project, {
      service: "retention",
      environment: "production"
    }))!;
    await pool.query(
      `INSERT INTO security_request_observations(source_id,event_id,revision,received_at,occurred_at,name,category)
       SELECT $1,gen_random_uuid(),1,now()-interval '2 hours',now()-interval '2 hours','request.rate_limited','other'
       FROM generate_series(1,5001)`,
      [automatic.id]
    );
    expect(await pruneSecurityHistory(db)).toBe(true);
    const requests = () =>
      pool.query("SELECT received_at FROM security_request_observations WHERE source_id=$1", [
        automatic.id
      ]);
    expect((await requests()).rowCount).toBe(2);
    expect(await pruneSecurityHistory(db)).toBe(false);
    expect((await requests()).rowCount).toBe(1);

    await pool.query(
      `INSERT INTO security_receipts(source_id,event_id,body_hash,received_at,occurred_at,revision,
         name,action,key_version,eligible,pending)
       SELECT $1,gen_random_uuid(),'fixture',now()-interval '8 days',now()-interval '8 days',1,
         'framework.decision',CASE WHEN i=1 THEN 'csrf_rejected' ELSE 'access_denied' END,
         0,true,i=1 FROM generate_series(1,2002) i`,
      [manual.id]
    );
    expect(await pruneSecurityHistory(db)).toBe(true);
    expect(await pruneSecurityHistory(db)).toBe(false);
    const kept = await pool.query("SELECT pending FROM security_receipts WHERE source_id=$1", [
      manual.id
    ]);
    expect(kept.rows).toEqual([{ pending: true }]);

    await pool.query(
      `INSERT INTO security_findings(id,source_id,revision,name,action,key_version,group_key,severity,
         first_at,last_at,window_start,window_end,rule,total,distinct_count,largest,reasons)
       SELECT gen_random_uuid(),$1,1,'request.rate_limited','',0,'k-'||i,'medium',
         now()-interval '32 days',now()-interval '32 days',
         now()-interval '32 days'-interval '5 minutes',now()-interval '32 days','{}',12,1,12,ARRAY['rate_limit_burst']
       FROM generate_series(1,505) i`,
      [automatic.id]
    );
    expect(await pruneSecurityHistory(db)).toBe(true);
    expect(await pruneSecurityHistory(db)).toBe(false);

    // Report security facts survive beyond 30 days and are pruned only after 366 days.
    const recentFactId = randomUUID();
    const expiredFactId = randomUUID();
    await pool.query(
      `INSERT INTO report_security_facts(id,project_id,service,environment,name,action,severity,event_type,matched_total,reasons,occurred_at)
       VALUES ($1,$3,'retention','production','request.rate_limited','','medium','opened',12,ARRAY['rate_limit_burst'],now()-interval '90 days'),
              ($2,$3,'retention','production','request.rate_limited','','medium','opened',12,ARRAY['rate_limit_burst'],now()-interval '370 days')`,
      [recentFactId, expiredFactId, project]
    );
    await pruneSecurityHistory(db);
    expect(
      (
        await pool.query("SELECT id FROM report_security_facts WHERE id = ANY($1::uuid[])", [
          [recentFactId, expiredFactId]
        ])
      ).rows
    ).toEqual([{ id: recentFactId }]);

    await pool.query("DELETE FROM security_sources WHERE id=$1", [manual.id]);
  });

  it("retains only the eligible votes an overdue pending decision still needs", async () => {
    const manual = (await store.create(project, {
      service: "delayed-decisions",
      environment: "production"
    }))!;
    const end = new Date(Date.now() - 8 * 86400000).toISOString();
    await pool.query(
      `INSERT INTO security_receipts(source_id,event_id,body_hash,received_at,occurred_at,revision,
         name,action,key_version,ref,eligible,pending)
       SELECT $1,gen_random_uuid(),'fixture',at_time,at_time,rev,'auth.sign_in_failed','',1,
         repeat('a',64),eligible,pending FROM (
         SELECT $2::timestamptz-interval '299 seconds',1,true,false FROM generate_series(1,9)
         UNION ALL SELECT $2::timestamptz,1,true,true
         UNION ALL SELECT $2::timestamptz-interval '5 minutes',1,true,false
         UNION ALL SELECT $2::timestamptz-interval '1 minute',2,true,false
         UNION ALL SELECT $2::timestamptz-interval '1 minute',1,false,false
       ) AS votes(at_time,rev,eligible,pending)`,
      [manual.id, end]
    );
    const receipts = () =>
      pool.query("SELECT 1 FROM security_receipts WHERE source_id=$1", [manual.id]);
    await pruneSecurityHistory(db);
    expect((await receipts()).rowCount).toBe(10);
    expect(await processSecurityWindow(db)).toEqual({ processed: true });
    expect(await findings("delayed-decisions")).toMatchObject([
      { total: 10, reasons: ["repeat"], status: "open" }
    ]);
    await pruneSecurityHistory(db);
    expect((await receipts()).rowCount).toBe(0);
  });
});
