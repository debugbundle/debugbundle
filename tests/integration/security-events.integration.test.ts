import { randomUUID, createHash } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { bootstrapStorageSchema } from "../../packages/storage/src/migrations.js";
import {
  migrateStorageSchema,
  assertStorageSchemaMigrationsApplied
} from "../../packages/storage/src/schema-migrations.js";
import { createAlertCoverageReader } from "../../packages/storage/src/alert-coverage.js";
import { createSecurityStore } from "../../packages/storage/src/security-store.js";
import {
  deliverSecurityAlerts,
  enqueueDueSecurityAlerts
} from "../../packages/storage/src/security-delivery.js";
import { createNotificationPreferencesStore } from "../../packages/storage/src/notification-preferences-store.js";
import {
  pruneSecurityHistory,
  processSecurityWindow
} from "../../packages/storage/src/security-worker.js";
import {
  createIntegrationPool,
  createQueryable,
  runIntegration,
  seedOwnedProject
} from "../helpers/integration-setup.js";

runIntegration("private security events", () => {
  const pool = createIntegrationPool(),
    db = createQueryable(pool),
    project = randomUUID(),
    org = randomUUID(),
    owner = randomUUID();
  const store = createSecurityStore(db);
  const scope = { service: "api", environment: "production" };
  const event = (id: string) => ({
    schema_version: 1,
    event_id: randomUUID(),
    occurred_at: new Date().toISOString(),
    name: "auth.sign_in_failed",
    account_ref: { key_version: 1, digest: createHash("sha256").update(id).digest("hex") }
  });

  async function addEmailAlertRule(
    projectId: string,
    userId: string,
    conditionType: "new_incident" | "security_finding" = "new_incident",
    recipientEmail = "owner@example.test"
  ): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `INSERT INTO alert_rules(id, project_id, created_by_user_id, channel, condition_type, config, is_enabled)
       VALUES ($1, $2, $3, 'email', $4, $5::jsonb, true)`,
      [id, projectId, userId, conditionType, JSON.stringify({ to: recipientEmail })]
    );
    return id;
  }

  beforeAll(async () => {
    await bootstrapStorageSchema(db);
    await migrateStorageSchema(db);
    await assertStorageSchemaMigrationsApplied(db);
    await seedOwnedProject({
      pool,
      projectId: project,
      organizationId: org,
      organizationName: "Security",
      organizationSlug: org,
      projectName: "API",
      projectSlug: project,
      ownerUserId: owner,
      organizationPlan: "team"
    });
    await pool.query("UPDATE users SET email_verified_at=now(), email=$2 WHERE id=$1", [
      owner,
      "owner@example.test"
    ]);
  });

  afterAll(async () => pool.end());

  it("never consults a merged origin's destinations for a private route coverage read", async () => {
    const alias = { input_name: "api", origin_project_id: randomUUID() };
    let reads = 0;
    const scoped = {
      query: async <Row>() => {
        reads++;
        if (reads > 1) throw Error("unexpected lookup outside the source");
        return { rows: [alias] as unknown as Row[] };
      }
    };
    const read = createAlertCoverageReader(scoped, createNotificationPreferencesStore(db), {
      getSlackDestinationForOrganization: async () => null
    });
    const result = await read({
      project_id: project,
      organization_id: org,
      original_service_only: true,
      ...scope,
      severity: "high"
    });
    expect(result.complete).toBe(false);
    expect(result.new_incident.email).toBe("unknown");
    expect(reads).toBe(1);
    expect(await store.verified(owner)).toBe(true);
    expect(
      await store.incidentStatus(
        project,
        { ...scope, method: "POST", path: "/export", status: 403 },
        "no-match"
      )
    ).toBeNull();
  });

  it("serializes retries, survives rotation, groups a mixed episode, and supports pattern-grouped resolve/recur/snooze/expect lifecycle", async () => {
    const source = await store.create(project, scope);
    if (!source) throw Error("missing source");
    const events = [
      ...Array.from({ length: 12 }, () => event("first")),
      ...Array.from({ length: 72 }, (_, i) => event(String(i % 36)))
    ];
    const submit = async (token: string, items: unknown[]) => {
      const outcomes = [];
      for (let index = 0; index < items.length; index += 25)
        outcomes.push(...((await store.admit(token, items.slice(index, index + 25))) ?? []));
      return outcomes;
    };
    expect(await store.admit("wrong", events.slice(0, 1))).toBeNull();
    const results = await Promise.all([
      submit(source.secret, events),
      submit(source.secret, events)
    ]);
    expect(results.flat().filter((x) => x?.status === "accepted")).toHaveLength(84);
    expect(results.flat().filter((x) => x?.status === "duplicate")).toHaveLength(84);
    const rotated = await store.rotate(project, source.id);
    if (!rotated) throw Error("failed rotation");
    expect(await store.admit(source.secret, events.slice(0, 1))).toBeNull();
    expect(
      await store.admit(rotated.secret, [
        events[0],
        { ...events[0], account_ref: event("other").account_ref },
        { ...events[0], email: "bad" }
      ])
    ).toEqual([
      { index: 0, status: "duplicate" },
      { index: 1, status: "conflict" },
      { index: 2, status: "invalid" }
    ]);
    for (let i = 0; i < 4; i++)
      await Promise.all([processSecurityWindow(db), processSecurityWindow(db)]);
    const { findings } = await store.findings(project, { status: "all", offset: 0 });
    expect(findings).toHaveLength(1);
    const findingId = findings[0]!.id;
    const [detail] = (await store.findings(project, { status: "all", id: findingId })).findings;
    expect(detail?.investigation).toMatchObject({
      evidence_kind: "server_decision",
      count_unit: "failed_sign_ins",
      first_matches: [
        { reason: "repeat", total: 25, distinct_count: 14, largest: 12 },
        { reason: "spread", total: 50, distinct_count: 37, largest: 12 }
      ],
      current_request_coverage: null
    });
    expect(JSON.stringify(detail)).not.toMatch(/digest|account_ref|group_key|trigger_evidence/);
    expect(findings[0]).toMatchObject({
      severity: "high",
      status: "open",
      episode_count: 1,
      total: 84,
      distinct_count: 37,
      largest: 12,
      reasons: ["repeat", "spread"],
      source_revoked: false,
      rule: {
        version: 1,
        clock: "received_at",
        window_seconds: 300,
        repeat: 10,
        spread: 30,
        distinct: 15
      }
    });
    expect(JSON.stringify(findings)).not.toContain(events[0]!.account_ref.digest);

    // Keep both crossing reasons on the same episode when the latest window narrows.
    await pool.query(
      "UPDATE security_receipts SET received_at=now()-interval '6 minutes' WHERE source_id=$1 AND ref<>$2",
      [source.id, events[0]!.account_ref.digest]
    );
    await store.admit(rotated.secret, [event("first")]);
    await processSecurityWindow(db);
    expect(
      (await store.findings(project, { status: "all", id: findingId })).findings[0]
    ).toMatchObject({
      total: 13,
      distinct_count: 1,
      reasons: ["repeat", "spread"],
      episode_count: 1
    });

    // Cross-project isolation
    expect((await store.findings(randomUUID(), { status: "all" })).findings).toEqual([]);
    expect(await store.expect(randomUUID(), findingId, owner)).toBe(false);

    // Mark resolved -> quiet window -> new burst auto-reopens same living finding and increments episode_count!
    expect(await store.resolve(project, [findingId], owner)).toEqual({ matched: 1, updated: 1 });
    expect(
      (await store.findings(project, { status: "resolved", id: findingId })).findings[0]
    ).toMatchObject({ status: "resolved" });
    await pool.query(
      "UPDATE security_receipts SET received_at=received_at-interval '10 minutes' WHERE source_id=$1",
      [source.id]
    );
    await pool.query(
      "UPDATE security_findings SET last_at=last_at-interval '10 minutes', alert_pending_at=NULL WHERE id=$1",
      [findingId]
    );
    await store.admit(
      rotated.secret,
      Array.from({ length: 10 }, () => event("first"))
    );
    await processSecurityWindow(db);
    const recurred = (await store.findings(project, { status: "open", id: findingId })).findings[0];
    expect(recurred).toMatchObject({
      id: findingId,
      status: "open",
      episode_count: 2
    });
    expect(recurred?.recurred_at).toBeTruthy();

    // Snooze hides from open summary/filter, then lazy auto-wakes once snoozed_until expires without queueing a phantom alert.
    const future = new Date(Date.now() + 86_400_000).toISOString();
    expect(await store.snooze(project, findingId, future)).toBe(true);
    await pool.query("UPDATE security_findings SET alert_pending_at=NULL WHERE id=$1", [findingId]);
    expect((await store.summary(project)).open_count).toBe(0);
    expect((await store.findings(project, { status: "snoozed" })).findings).toHaveLength(1);
    await pool.query(
      "UPDATE security_findings SET snoozed_until=now()-interval '1 minute' WHERE id=$1",
      [findingId]
    );
    expect((await store.summary(project)).open_count).toBe(1);
    expect(
      (await store.findings(project, { status: "open", id: findingId })).findings[0]
    ).toMatchObject({ status: "open", snoozed_until: null });
    expect(
      (
        await pool.query("SELECT alert_pending_at FROM security_findings WHERE id=$1", [findingId])
      ).rows[0]?.alert_pending_at
    ).toBeNull();

    // Mark expected stays quiet on routine repeat recurrence, then auto-reopens when a new reason (spread) appears.
    await pool.query("UPDATE security_findings SET reasons=ARRAY['repeat'] WHERE id=$1", [
      findingId
    ]);
    expect(await store.expect(project, findingId, owner)).toBe(true);
    await pool.query(
      "UPDATE security_receipts SET received_at=received_at-interval '10 minutes' WHERE source_id=$1",
      [source.id]
    );
    await pool.query(
      "UPDATE security_findings SET last_at=last_at-interval '10 minutes' WHERE id=$1",
      [findingId]
    );
    await store.admit(
      rotated.secret,
      Array.from({ length: 10 }, () => event("first"))
    );
    await processSecurityWindow(db);
    expect(
      (await store.findings(project, { status: "expected", id: findingId })).findings[0]
    ).toMatchObject({ status: "expected", episode_count: 3 });

    // Now escalate with spread across 30 distinct accounts -> auto-reopens to open!
    const escalation = Array.from({ length: 30 }, (_, i) => event("spread-" + i));
    for (let i = 0; i < escalation.length; i += 25) {
      await store.admit(rotated.secret, escalation.slice(i, i + 25));
    }
    while ((await processSecurityWindow(db)).processed) {
      // Drain all admitted batches.
    }
    expect(
      (await store.findings(project, { status: "open", id: findingId })).findings[0]
    ).toMatchObject({ status: "open", reasons: ["repeat", "spread"] });

    expect(await store.revoke(project, source.id)).toBe(true);
    expect(await store.admit(rotated.secret, events.slice(0, 1))).toBeNull();
  });

  it("delivers through unified alert rules, deduplicates overlapping rules, batches short-window emails, and charges one allowance across retries", async () => {
    const pId = randomUUID(),
      oId = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      projectId: pId,
      organizationId: oId,
      organizationName: "Unified Alerts",
      organizationSlug: oId,
      projectName: "Unified",
      projectSlug: pId,
      organizationPlan: "team"
    });
    await pool.query("UPDATE users SET email_verified_at=now(), email=$2 WHERE id=$1", [
      ownerUserId,
      "unified@example.test"
    ]);
    // Two overlapping rules pointing to the same destination must deduplicate into one delivery per finding episode.
    await addEmailAlertRule(pId, ownerUserId, "new_incident", "unified@example.test");
    await addEmailAlertRule(pId, ownerUserId, "security_finding", "unified@example.test");

    const source = await store.create(pId, { ...scope, service: "email" });
    if (!source) throw Error();
    const decisions = [
      ...Array.from({ length: 12 }, () => event("first")),
      ...Array.from({ length: 72 }, (_, i) => event(String(i % 36)))
    ];
    for (let i = 0; i < decisions.length; i += 25) {
      await store.admit(source.secret, decisions.slice(i, i + 25));
      await processSecurityWindow(db);
    }
    await pool.query("UPDATE security_findings SET alert_pending_at=now() WHERE source_id=$1", [
      source.id
    ]);
    const preferences = createNotificationPreferencesStore(db);
    await enqueueDueSecurityAlerts({ db, preferences, emailAggregationWindowSeconds: 0 });
    expect(
      (await pool.query("SELECT id FROM security_alert_deliveries WHERE project_id=$1", [pId]))
        .rowCount
    ).toBe(1);

    const messages: string[] = [];
    let failed = false;
    const deliver = () =>
      deliverSecurityAlerts({
        db,
        preferences,
        baseUrl: "https://app.example.org",
        transport: {
          async send(m) {
            if (!failed) {
              failed = true;
              throw Error("transport unavailable");
            }
            messages.push(m.text);
          }
        }
      });
    await deliver();
    expect(
      (
        await pool.query(
          "SELECT status, attempts FROM security_alert_deliveries WHERE project_id=$1",
          [pId]
        )
      ).rows[0]
    ).toMatchObject({ status: "pending", attempts: 1 });
    await pool.query(
      "UPDATE security_alert_deliveries SET next_attempt_at=now() WHERE project_id=$1",
      [pId]
    );
    await Promise.all([deliver(), deliver()]);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("84 failed sign-ins across 37 known accounts");
    expect(messages[0]).toContain("largest count for one account was 12");
    expect(
      (await pool.query("SELECT security FROM alert_delivery_usage WHERE project_id=$1", [pId]))
        .rows
    ).toEqual([{ security: true }]);

    // Two concurrent findings for the same email destination batch into a single digest email!
    const secondSource = await store.create(pId, { ...scope, service: "batch-a" });
    const thirdSource = await store.create(pId, { ...scope, service: "batch-b" });
    if (!secondSource || !thirdSource) throw Error();
    for (const src of [secondSource, thirdSource]) {
      const { account_ref, ...item } = event(src.id);
      await store.admit(src.secret, [
        { ...item, name: "auth.revoked_credential_presented", credential_ref: account_ref }
      ]);
    }
    await processSecurityWindow(db);
    await processSecurityWindow(db);
    await pool.query(
      "UPDATE security_findings SET alert_pending_at=now() WHERE source_id=ANY($1::uuid[])",
      [[secondSource.id, thirdSource.id]]
    );
    while (
      (await enqueueDueSecurityAlerts({ db, preferences, emailAggregationWindowSeconds: 0 }))
        .processed
    ) {
      // Enqueue both concurrent findings before dispatching so they batch into one email.
    }
    await deliver();
    expect(messages).toHaveLength(2);
    expect(messages[1]).toContain("2 security findings");
    await pool.query("DELETE FROM projects WHERE id=$1", [pId]);
  });

  it("enforces the protective 20% (min 5) security share sub-cap and preserves usage after project deletion", async () => {
    const organizationId = randomUUID(),
      original = randomUUID(),
      replacement = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      organizationId,
      projectId: original,
      organizationName: "Email allowance",
      organizationPlan: "free",
      organizationSlug: organizationId,
      projectName: "Original",
      projectSlug: original
    });
    await pool.query("UPDATE users SET email_verified_at=now(), email=$2 WHERE id=$1", [
      ownerUserId,
      "free@example.test"
    ]);
    const preferences = createNotificationPreferencesStore(db);
    const messages: string[] = [];

    const triggerAndDeliver = async (projectId: string, count: number) => {
      await addEmailAlertRule(projectId, ownerUserId, "new_incident", "free@example.test");
      for (let i = 0; i < count; i++) {
        const source = await store.create(projectId, { ...scope, service: "svc-" + i });
        if (!source) throw Error("missing source");
        const { account_ref, ...item } = event(String(i));
        await store.admit(source.secret, [
          { ...item, name: "auth.revoked_credential_presented", credential_ref: account_ref }
        ]);
        await processSecurityWindow(db);
        await pool.query("UPDATE security_findings SET alert_pending_at=now() WHERE source_id=$1", [
          source.id
        ]);
        await enqueueDueSecurityAlerts({ db, preferences, emailAggregationWindowSeconds: 0 });
        await deliverSecurityAlerts({
          db,
          preferences,
          baseUrl: "https://app.example.org",
          transport: {
            async send(message) {
              messages.push(message.text);
            }
          }
        });
      }
    };

    // Free monthly limit is 25 -> security share sub-cap is max(5, floor(25 * 0.2)) = 5.
    // An ordinary direct alert consumes overall capacity only.
    await pool.query(
      `INSERT INTO alert_delivery_usage(kind,delivery_id,project_id,organization_id,admission_id,accounted_at)
       VALUES('direct',$1,$2,$3,$1,now())`,
      [randomUUID(), original, organizationId]
    );
    await triggerAndDeliver(original, 5);
    expect(messages).toHaveLength(5);

    // Deleting the original project must NOT reset the organization's security alert usage.
    await pool.query("DELETE FROM projects WHERE id=$1", [original]);
    expect((await store.findings(original, { status: "all" })).findings).toEqual([]);
    await pool.query(
      "INSERT INTO projects(id,organization_id,owner_user_id,name,slug) VALUES($1,$2,$3,'Replacement',$4)",
      [replacement, organizationId, ownerUserId, replacement]
    );
    await triggerAndDeliver(replacement, 1);
    expect(messages).toHaveLength(5);
    expect(
      (
        await pool.query("SELECT status FROM security_alert_deliveries WHERE project_id=$1", [
          replacement
        ])
      ).rows[0]?.status
    ).toBe("limited");
    const usage = await pool.query(
      "SELECT security FROM alert_delivery_usage WHERE organization_id=$1 ORDER BY security",
      [organizationId]
    );
    expect(usage.rows).toEqual([
      { security: false },
      { security: true },
      { security: true },
      { security: true },
      { security: true },
      { security: true }
    ]);
  });

  it("honours daily notification scheduling and never sends paused history", async () => {
    const pId = randomUUID(),
      oId = randomUUID();
    const { ownerUserId } = await seedOwnedProject({
      pool,
      projectId: pId,
      organizationId: oId,
      organizationName: "Schedule",
      organizationSlug: oId,
      projectName: "Daily",
      projectSlug: pId,
      organizationPlan: "team"
    });
    await pool.query("UPDATE users SET email_verified_at=now(), email=$2 WHERE id=$1", [
      ownerUserId,
      "daily@example.test"
    ]);
    await addEmailAlertRule(pId, ownerUserId, "new_incident", "daily@example.test");
    const source = await store.create(pId, { ...scope, service: "daily" });
    if (!source) throw Error();
    const prefs = createNotificationPreferencesStore(db);
    const audience = { audience: "personal" as const, owner_id: ownerUserId, project_id: pId };
    const messages: string[] = [];
    const runPass = async () => {
      await enqueueDueSecurityAlerts({ db, preferences: prefs, emailAggregationWindowSeconds: 0 });
      await deliverSecurityAlerts({
        db,
        preferences: prefs,
        baseUrl: "https://app.example.org",
        transport: {
          async send(message) {
            messages.push(message.text);
          }
        }
      });
    };
    const report = async (id: string) => {
      const { account_ref, ...item } = event(id);
      await store.admit(source.secret, [
        { ...item, name: "auth.revoked_credential_presented", credential_ref: account_ref }
      ]);
      await processSecurityWindow(db);
      await pool.query(
        "UPDATE security_findings SET alert_pending_at=now() WHERE source_id=$1 AND alert_pending_at IS NOT NULL",
        [source.id]
      );
    };
    await prefs.update(audience, {
      channels: { email: "daily" },
      daily: { time: "09:00", timezone: "UTC" }
    });
    await report("daily");
    await runPass();
    expect(
      (
        await pool.query(
          "SELECT delivery_mode, status FROM security_alert_deliveries WHERE project_id=$1",
          [pId]
        )
      ).rows
    ).toEqual([{ delivery_mode: "daily", status: "pending" }]);

    await prefs.update(audience, {
      pause: { channels: ["email"], until: null, allow_health_checks: false }
    });
    await report("paused");
    await pool.query(
      "UPDATE security_alert_deliveries SET next_attempt_at=now() WHERE project_id=$1",
      [pId]
    );
    await runPass();
    expect(messages).toEqual([]);
    expect(
      (
        await pool.query("SELECT status FROM security_alert_deliveries WHERE project_id=$1", [pId])
      ).rows.every((r) => r.status === "suppressed")
    ).toBe(true);
    await pool.query("DELETE FROM projects WHERE id=$1", [pId]);
  });

  it("rearms after a quiet window onto the same finding, verifies deployment scope, and expires private history", async () => {
    const source = await store.create(project, { ...scope, service: "quiet" });
    if (!source) throw Error();
    const service = randomUUID(),
      deploy = randomUUID();
    await pool.query("INSERT INTO services(id,project_id,name) VALUES($1,$2,'quiet')", [
      service,
      project
    ]);
    for (const environment of ["production", "test"])
      await pool.query(
        `INSERT INTO deployments(id,project_id,service_id,environment,source_event_id,deployed_at)
    VALUES($1,$2,$3,$4,$5,now()-interval '10 minutes')`,
        [
          environment === "production" ? deploy : randomUUID(),
          project,
          service,
          environment,
          randomUUID()
        ]
      );
    for (const env of ["production", "test"])
      await pool.query(
        `INSERT INTO incidents(id,project_id,service_id,environment,fingerprint,title,severity,first_seen_at,last_seen_at)
    VALUES($1,$2,$3,$4,'scope','sensitive title','high',now(),now())`,
        [randomUUID(), project, service, env]
      );
    const burst = async () => {
      await store.admit(
        source.secret,
        Array.from({ length: 10 }, () => event("same"))
      );
      await processSecurityWindow(db);
    };
    await burst();
    await pool.query(
      "UPDATE security_receipts SET received_at=received_at-interval '6 minutes' WHERE source_id=$1",
      [source.id]
    );
    await pool.query(
      "UPDATE security_findings SET last_at=last_at-interval '6 minutes' WHERE source_id=$1",
      [source.id]
    );
    await burst();
    const rows = (await store.findings(project, { status: "all" })).findings.filter(
      (f) => f.source_id === source.id
    );
    // Pattern-grouped model: same source/name/action/key_version/group_key stays 1 living finding with episode_count = 2.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ total: 10, episode_count: 2, deployment_id: deploy });
    const detail = (await store.findings(project, { status: "all", id: rows[0]!.id })).findings[0]!;
    expect(detail).toMatchObject({ nearby_incidents: 1 });
    expect(JSON.stringify(detail)).not.toContain("sensitive title");

    await pool.query(
      "UPDATE security_receipts SET received_at=received_at-interval '8 days' WHERE source_id=$1",
      [source.id]
    );
    await pool.query(
      "UPDATE security_findings SET last_at=last_at-interval '31 days' WHERE source_id=$1",
      [source.id]
    );
    await pruneSecurityHistory(db);
    for (const table of ["security_receipts", "security_findings"])
      expect(
        (await pool.query(`SELECT 1 FROM ${table} WHERE source_id=$1`, [source.id])).rowCount
      ).toBe(0);
  });

  it("recovers accepted decisions after pausing/resuming and stops a consolidated origin", async () => {
    const origin = randomUUID(),
      operation = randomUUID();
    await pool.query(
      "INSERT INTO projects(id,organization_id,owner_user_id,name,slug) VALUES($1,$2,$3,'Origin',$4)",
      [origin, org, owner, origin]
    );
    await addEmailAlertRule(origin, owner, "new_incident", "owner@example.test");
    const source = await store.create(origin, scope);
    if (!source) throw Error();
    await store.admit(
      source.secret,
      Array.from({ length: 10 }, () => event("merge"))
    );
    await processSecurityWindow(db);
    const finding = (await store.findings(origin, { status: "all" })).findings[0]!;
    expect(finding.status).toBe("open");
    await pool.query(
      `INSERT INTO project_merge_operations(id,organization_id,actor_user_id,target_project_id,idempotency_key,request,plan_digest,state)
    VALUES($1,$2,$3,$4,$5,'{}',repeat('0',64),'completed')`,
      [operation, org, owner, project, randomUUID()]
    );
    await pool.query(
      "INSERT INTO project_legacy_bindings(legacy_project_id,canonical_project_id,scope_origin_ids,operation_id) VALUES($1,$2,ARRAY[$1::uuid],$3)",
      [origin, project, operation]
    );
    expect(await store.admit(source.secret, [event("merge")])).toBeNull();
    expect((await store.findings(project, { status: "all", id: finding.id })).findings).toHaveLength(
      0
    );
    await pool.query("UPDATE security_findings SET alert_pending_at=now() WHERE id=$1", [
      finding.id
    ]);
    const sent: string[] = [];
    const prefs = createNotificationPreferencesStore(db);
    await enqueueDueSecurityAlerts({ db, preferences: prefs, emailAggregationWindowSeconds: 0 });
    await deliverSecurityAlerts({
      db,
      preferences: prefs,
      baseUrl: "https://app.example.org",
      transport: {
        async send(m) {
          sent.push(m.text);
        }
      }
    });
    expect(sent).toHaveLength(0);
    await pool.query("DELETE FROM project_legacy_bindings WHERE legacy_project_id=$1", [origin]);
    await pool.query("DELETE FROM projects WHERE id=$1", [origin]);
    expect(await store.sources(origin)).toHaveLength(0);
    for (const table of ["security_receipts", "security_findings"])
      expect(
        (await pool.query(`SELECT 1 FROM ${table} WHERE source_id=$1`, [source.id])).rowCount
      ).toBe(0);
  });

  it("serializes the last source and organisation credits while allowing free duplicates", async () => {
    const projectId = randomUUID(),
      organizationId = randomUUID();
    await seedOwnedProject({
      pool,
      organizationId,
      projectId,
      organizationName: "Quota",
      organizationSlug: organizationId,
      projectName: "Quota",
      projectSlug: projectId
    });
    try {
      const a = await store.create(projectId, scope),
        b = await store.create(projectId, { ...scope, service: "worker" }),
        c = await store.create(projectId, { ...scope, service: "other" });
      if (!a || !b || !c) throw Error();
      for (const src of [a, b])
        await pool.query(
          `INSERT INTO security_receipts(source_id,event_id,body_hash,received_at,occurred_at,revision,name,action,key_version,eligible,pending)
        SELECT $1,gen_random_uuid(),'fixture',now(),now(),1,'auth.sign_in_failed','',0,false,false FROM generate_series(1,4999)`,
          [src.id]
        );
      const first = event("known"),
        second = event("another");
      const simultaneous = await Promise.all([
        store.admit(a.secret, [first]),
        store.admit(a.secret, [second])
      ]);
      expect(simultaneous.map((r) => r?.[0]?.status).sort()).toEqual(["accepted", "limited"]);
      const concurrent = await Promise.all([
        store.admit(b.secret, [event("second")]),
        store.admit(c.secret, [event("third")])
      ]);
      expect(concurrent.map((r) => r?.[0]?.status).sort()).toEqual(["accepted", "limited"]);
      const accepted = simultaneous[0]?.[0]?.status === "accepted" ? first : second;
      expect((await store.admit(a.secret, [accepted]))?.[0]?.status).toBe("duplicate");
      expect((await store.admit(c.secret, [event("additional")]))?.[0]?.status).toBe("limited");
      const states = await store.sources(projectId);
      for (const src of [a, c]) expect(states.find((s) => s.id === src.id)?.limited).toBe(true);
    } finally {
      await pool.query("DELETE FROM projects WHERE id=$1", [projectId]);
    }
  });

  it("groups reference-free framework decisions separately, rejects arbitrary actions and suppresses retries", async () => {
    const source = (await store.create(project, { ...scope, service: "framework" }))!;
    const make = (action: string) => ({
      event_id: randomUUID(),
      occurred_at: new Date().toISOString(),
      schema_version: 1,
      name: "framework.decision",
      action
    });
    const items = ["sign_in_failed", "access_denied", "account_locked", "csrf_rejected"].flatMap(
      (name, i) => Array.from({ length: [20, 10, 3, 10][i]! }, () => make(name))
    );
    expect(
      await store.admit(source.secret, [
        make("unlisted"),
        { ...items[0], credentials: "sensitive" },
        { ...items[0], account_ref: event("known").account_ref }
      ])
    ).toEqual([0, 1, 2].map((index) => ({ index, status: "invalid" })));
    for (let i = 0; i < items.length; i += 25)
      await store.admit(source.secret, items.slice(i, i + 25));
    expect((await store.admit(source.secret, [items[0]]))?.[0]?.status).toBe("duplicate");
    for (let i = 0; i < 6; i++) await processSecurityWindow(db);
    const matches = (await store.findings(project, { status: "all" })).findings.filter(
      (f) => f.source_id === source.id
    );
    const [decision] = (await store.findings(project, { status: "all", id: matches[0]!.id }))
      .findings;
    expect(decision?.investigation).toMatchObject({
      evidence_kind: "framework_decision",
      first_matches: [{ reason: matches[0]!.action + "_burst", total: matches[0]!.rule.repeat }],
      limitations: expect.arrayContaining(["no_identity"])
    });
    expect(matches.map((f) => f.action).sort()).toEqual([
      "access_denied",
      "account_locked",
      "csrf_rejected",
      "sign_in_failed"
    ]);
    expect(
      matches.every((f) => f.total === f.rule.repeat && f.distinct_count === 0 && f.largest === 0)
    ).toBe(true);
    expect((await store.sources(project)).find((s) => s.id === source.id)?.unknown_refs).toBe(0);
  });

  it("isolates unknown accounts, versions, stale events, privilege decisions and confirmed revocation", async () => {
    const source = await store.create(project, { ...scope, service: "auth" });
    if (!source) throw Error();
    const events = Array.from({ length: 30 }, () => ({
      ...event("missing"),
      account_ref: undefined
    }));
    const one = event("known");
    await store.admit(source.secret, events.slice(0, 25));
    await store.admit(source.secret, [
      ...events.slice(25),
      ...Array.from({ length: 9 }, () => event("known")),
      { ...one, account_ref: { ...one.account_ref, key_version: 2 } },
      { ...event("known"), occurred_at: new Date(Date.now() - 600000).toISOString() }
    ]);
    await processSecurityWindow(db);
    expect(
      (await store.findings(project, { status: "all" })).findings.filter(
        (x) => x.source_id === source.id
      )
    ).toEqual([]);
    const { account_ref, ...base } = event("x");
    await store.admit(source.secret, [
      event("known"),
      ...Array.from({ length: 5 }, () => ({
        ...base,
        event_id: randomUUID(),
        actor_ref: account_ref,
        name: "admin.action_denied",
        action: "data_export"
      })),
      { ...base, credential_ref: account_ref, name: "auth.revoked_credential_presented" }
    ]);
    for (let i = 0; i < 5; i++) await processSecurityWindow(db);
    expect(
      (await store.findings(project, { status: "all" })).findings.filter(
        (x) => x.source_id === source.id
      )
    ).toHaveLength(3);
    const keys = await pool.query<{ group_key: string }>(
      "SELECT group_key FROM security_findings WHERE source_id=$1",
      [source.id]
    );
    expect(keys.rows.map((r) => r.group_key)).not.toContain(account_ref.digest);
    expect((await store.sources(project)).find((s) => s.id === source.id)?.unknown_refs).toBe(30);
  });
});
