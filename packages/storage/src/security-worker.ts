import { randomUUID } from "node:crypto";
import { hashToken } from "../../auth/src/index.js";
import {
  REQUEST_PRESETS_V1,
  type CategoryCount,
  type RequestFindingName
} from "../../shared-types/src/request-security.js";
import {
  FRAMEWORK_PRESETS_V1,
  SECURITY_PRESETS_V1,
  maxSecuritySeverity,
  securityFindingSeverity,
  securitySeverityRank,
  summariseSecurityWindow,
  type FrameworkAction,
  type SecurityEvent,
  type SecurityFindingName,
  type SecurityFindingStatus,
  type SecuritySeverity
} from "../../shared-types/src/security-events.js";
import { firstMatches } from "./security-investigation.js";
import { runInTransaction } from "./transaction.js";
import type { Queryable } from "./types.js";

type Batch = {
  source_id: string;
  revision: number;
  name: SecurityEvent["name"];
  action: string;
  key_version: number;
  received_at: Date;
  service: string;
  environment: string;
  project_id: string;
};

type ExistingFindingRow = {
  id: string;
  severity: SecuritySeverity;
  status: SecurityFindingStatus;
  last_at: Date;
  episode_count: number;
  reasons: string[];
  expected_reasons: string[] | null;
  snoozed_until: Date | null;
  alert_pending_at: Date | null;
};

const kinds = { login: "auth.sign_in_failed", denied: "admin.action_denied" } as const;

// Lock one source, then select its earliest outstanding server receipt. Multiple workers
// may process different sources but never cross the same episode out of order.
export async function processSecurityWindow(db: Queryable): Promise<{ processed: boolean }> {
  return runInTransaction(db, async (tx) => {
    const source = (
      await tx.query<{ id: string }>(
        `SELECT s.id FROM security_receipts r JOIN security_sources s ON s.id=r.source_id
 WHERE r.pending ORDER BY r.received_at LIMIT 1 FOR UPDATE OF s SKIP LOCKED`,
        []
      )
    ).rows[0];
    if (!source) return { processed: false };
    const batch = (
      await tx.query<Batch>(
        `SELECT r.source_id,r.revision,r.name,r.action,r.key_version,r.received_at,s.service,s.environment,s.project_id
 FROM security_receipts r JOIN security_sources s ON s.id=r.source_id WHERE r.source_id=$1 AND r.pending
 ORDER BY r.received_at,r.event_id LIMIT 1`,
        [source.id]
      )
    ).rows[0];
    if (!batch) return { processed: false };
    const params = [
      source.id,
      batch.revision,
      batch.name,
      batch.action,
      batch.key_version,
      batch.received_at
    ];
    const group = "source_id=$1 AND revision=$2 AND name=$3 AND action=$4 AND key_version=$5";
    const refs = (
      await tx.query<{ ref: string | null; n: number; active: boolean; first: Date }>(
        `SELECT ref,count(*)::int AS n,bool_or(pending) AS active,min(occurred_at) AS first FROM security_receipts WHERE ${group}
 AND eligible AND received_at>$6::timestamptz-interval '5 minutes' AND received_at<=$6 GROUP BY ref`,
        params
      )
    ).rows;
    const earliest = (items: typeof refs): Date =>
      new Date(Math.min(...items.map((r) => r.first.getTime())));
    if (batch.name === "framework.decision") {
      const rule = FRAMEWORK_PRESETS_V1[batch.action as FrameworkAction];
      const count = refs[0];
      if (count && count.n >= rule.repeat)
        await updateEpisode(
          tx,
          batch,
          "",
          count.first,
          { total: count.n, distinct: 0, largest: 0 },
          [batch.action + "_burst"]
        );
    } else if (batch.name === kinds.login && refs.length) {
      const rule = SECURITY_PRESETS_V1[kinds.login];
      const summary = summariseSecurityWindow(
        refs.map((r) => r.n),
        rule.repeat,
        rule.spread,
        rule.distinct
      );
      const reasons = [
        ...(summary.repeat ? ["repeat"] : []),
        ...(summary.spread ? ["spread"] : [])
      ];
      if (reasons.length) await updateEpisode(tx, batch, "", earliest(refs), summary, reasons);
    } else {
      const denied = batch.name === kinds.denied;
      for (const r of refs) {
        if (!r.ref || !r.active || r.n < SECURITY_PRESETS_V1[batch.name].repeat) continue;
        await updateEpisode(tx, batch, r.ref, r.first, { total: r.n, distinct: 1, largest: r.n }, [
          denied ? "repeated_denial" : "revoked_use"
        ]);
      }
    }
    await tx.query(
      `UPDATE security_receipts SET pending=false WHERE ${group} AND received_at=$6 AND pending`,
      params
    );
    return { processed: true };
  });
}

export async function recordReportSecurityFact(
  tx: Queryable,
  input: {
    projectId: string;
    sourceId: string | null;
    findingId: string | null;
    service: string;
    environment: string;
    name: SecurityFindingName;
    action: string;
    severity: SecuritySeverity;
    eventType: "opened" | "recurred" | "resolved" | "snoozed" | "expected" | "reopened";
    matchedTotal: number;
    reasons: readonly string[];
    occurredAt: Date;
  }
): Promise<void> {
  await tx.query(
    `INSERT INTO report_security_facts(
      id,project_id,source_id,finding_id,service,environment,name,action,severity,event_type,matched_total,reasons,occurred_at
    ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::text[],$13)`,
    [
      randomUUID(),
      input.projectId,
      input.sourceId,
      input.findingId,
      input.service,
      input.environment,
      input.name,
      input.action,
      input.severity,
      input.eventType,
      input.matchedTotal,
      [...input.reasons],
      input.occurredAt
    ]
  );
}

const presets = { ...SECURITY_PRESETS_V1, ...REQUEST_PRESETS_V1 };

export async function updateEpisode(
  tx: Queryable,
  b: Omit<Batch, "name"> & { name: SecurityEvent["name"] | RequestFindingName },
  key: string,
  first: Date,
  summary: { total: number; distinct: number; largest: number },
  reasons: string[],
  categories: readonly CategoryCount[] = []
): Promise<void> {
  // Findings outlive receipts. Keep a source-specific match key, never the submitted reference.
  const groupKey = key ? hashToken(b.source_id + ":" + key) : "";
  const evidence = JSON.stringify(firstMatches(b.received_at, summary, reasons, categories));
  const sortedReasons = [...new Set(reasons)].sort();
  const severity = securityFindingSeverity(b.name, sortedReasons);
  const nowMs = (await tx.query<{ now: Date }>("SELECT now() AS now", [])).rows[0]!.now.getTime();
  const isFresh = b.received_at.getTime() > nowMs - 300_000;
  const pendingAt = isFresh ? new Date(b.received_at.getTime() + 30_000) : null;

  const existing = (
    await tx.query<ExistingFindingRow>(
      `SELECT id,severity,status,last_at,episode_count,reasons,expected_reasons,snoozed_until,alert_pending_at
       FROM security_findings
       WHERE source_id=$1 AND name=$2 AND action=$3 AND key_version=$4 AND group_key=$5
       FOR UPDATE`,
      [b.source_id, b.name, b.action, b.key_version, groupKey]
    )
  ).rows[0];

  if (!existing) {
    const findingId = randomUUID();
    await tx.query(
      `INSERT INTO security_findings(
        id,source_id,revision,name,action,key_version,group_key,severity,first_at,last_at,
        window_start,window_end,total,distinct_count,largest,reasons,episode_count,status,
        alert_pending_at,deployment_id,rule,trigger_evidence
      ) VALUES(
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$9,
        $9::timestamptz-interval '5 minutes',$9,$10,$11,$12,$13::text[],1,'open',
        $14,
        (SELECT d.id FROM deployments d JOIN services s ON s.id=d.service_id
         WHERE d.project_id=$15 AND s.project_id=$15 AND s.name=$16
           AND d.environment=$17 AND d.deployed_at<=$18
         ORDER BY d.deployed_at DESC,d.id LIMIT 1),
        $19::jsonb,$20::jsonb
      )`,
      [
        findingId,
        b.source_id,
        b.revision,
        b.name,
        b.action,
        b.key_version,
        groupKey,
        severity,
        b.received_at,
        summary.total,
        summary.distinct,
        summary.largest,
        sortedReasons,
        pendingAt,
        b.project_id,
        b.service,
        b.environment,
        first,
        JSON.stringify(
          b.name === "framework.decision"
            ? FRAMEWORK_PRESETS_V1[b.action as FrameworkAction]
            : presets[b.name]
        ),
        evidence
      ]
    );
    await recordReportSecurityFact(tx, {
      projectId: b.project_id,
      sourceId: b.source_id,
      findingId,
      service: b.service,
      environment: b.environment,
      name: b.name,
      action: b.action,
      severity,
      eventType: "opened",
      matchedTotal: summary.total,
      reasons: sortedReasons,
      occurredAt: b.received_at
    });
    return;
  }

  const mergedReasons = [...new Set([...existing.reasons, ...sortedReasons])].sort();
  const nextSeverity = maxSecuritySeverity(
    existing.severity,
    securityFindingSeverity(b.name, mergedReasons)
  );
  const deltaMs = b.received_at.getTime() - existing.last_at.getTime();
  const sameEpisode = deltaMs <= 300_000;
  const expectedSet = new Set(existing.expected_reasons ?? existing.reasons);
  const expectedEscalated =
    existing.status === "expected" && sortedReasons.some((reason) => !expectedSet.has(reason));

  if (sameEpisode) {
    const escalatedOpen =
      existing.status === "open" &&
      securitySeverityRank(nextSeverity) > securitySeverityRank(existing.severity);
    const nextStatus: SecurityFindingStatus = expectedEscalated ? "open" : existing.status;
    const nextAlertPending = expectedEscalated
      ? pendingAt
      : escalatedOpen
        ? (existing.alert_pending_at ?? pendingAt)
        : existing.alert_pending_at;
    const effectiveLast = deltaMs >= 0 ? b.received_at : existing.last_at;

    await tx.query(
      `UPDATE security_findings SET
        revision=$2,
        last_at=$3,
        window_start=$3::timestamptz-interval '5 minutes',
        window_end=$3,
        total=$4,
        distinct_count=$5,
        largest=$6,
        severity=$7,
        reasons=$8::text[],
        trigger_evidence=CASE WHEN trigger_evidence ?& reasons THEN $9::jsonb || trigger_evidence ELSE trigger_evidence END,
        status=$10,
        expected_at=CASE WHEN $11 THEN NULL ELSE expected_at END,
        expected_by_user_id=CASE WHEN $11 THEN NULL ELSE expected_by_user_id END,
        expected_reasons=CASE WHEN $11 THEN NULL ELSE expected_reasons END,
        recurred_at=CASE WHEN $11 THEN $3 ELSE recurred_at END,
        alert_pending_at=$12
       WHERE id=$1`,
      [
        existing.id,
        b.revision,
        effectiveLast,
        summary.total,
        summary.distinct,
        summary.largest,
        nextSeverity,
        mergedReasons,
        evidence,
        nextStatus,
        expectedEscalated,
        nextAlertPending
      ]
    );
    if (expectedEscalated) {
      await recordReportSecurityFact(tx, {
        projectId: b.project_id,
        sourceId: b.source_id,
        findingId: existing.id,
        service: b.service,
        environment: b.environment,
        name: b.name,
        action: b.action,
        severity: nextSeverity,
        eventType: "recurred",
        matchedTotal: summary.total,
        reasons: sortedReasons,
        occurredAt: effectiveLast
      });
    }
    return;
  }

  // New qualifying burst after >= 5 quiet minutes.
  let nextStatus: SecurityFindingStatus = existing.status;
  let shouldAlert = false;
  let clearResolved = false;
  let clearSnoozed = false;
  let clearExpected = false;
  let setRecurred = false;

  if (existing.status === "open") {
    shouldAlert = isFresh;
    setRecurred = true;
  } else if (existing.status === "resolved") {
    nextStatus = "open";
    clearResolved = true;
    setRecurred = true;
    shouldAlert = isFresh;
  } else if (existing.status === "snoozed") {
    if (existing.snoozed_until && existing.snoozed_until.getTime() > b.received_at.getTime()) {
      nextStatus = "snoozed";
      shouldAlert = false;
    } else {
      nextStatus = "open";
      clearSnoozed = true;
      setRecurred = true;
      shouldAlert = isFresh;
    }
  } else if (existing.status === "expected") {
    if (expectedEscalated) {
      nextStatus = "open";
      clearExpected = true;
      setRecurred = true;
      shouldAlert = isFresh;
    } else {
      nextStatus = "expected";
      shouldAlert = false;
    }
  }

  await tx.query(
    `UPDATE security_findings SET
      revision=$2,
      last_at=$3,
      window_start=$3::timestamptz-interval '5 minutes',
      window_end=$3,
      total=$4,
      distinct_count=$5,
      largest=$6,
      severity=$7,
      reasons=$8::text[],
      trigger_evidence=CASE WHEN trigger_evidence ?& reasons THEN $9::jsonb || trigger_evidence ELSE trigger_evidence END,
      episode_count=episode_count+1,
      status=$10,
      resolved_at=CASE WHEN $11 THEN NULL ELSE resolved_at END,
      resolved_by_user_id=CASE WHEN $11 THEN NULL ELSE resolved_by_user_id END,
      snoozed_until=CASE WHEN $12 THEN NULL ELSE snoozed_until END,
      expected_at=CASE WHEN $13 THEN NULL ELSE expected_at END,
      expected_by_user_id=CASE WHEN $13 THEN NULL ELSE expected_by_user_id END,
      expected_reasons=CASE WHEN $13 THEN NULL ELSE expected_reasons END,
      recurred_at=CASE WHEN $14 THEN $3 ELSE recurred_at END,
      alert_pending_at=$15,
      deployment_id=COALESCE((
        SELECT d.id FROM deployments d JOIN services s ON s.id=d.service_id
        WHERE d.project_id=$16 AND s.project_id=$16 AND s.name=$17
          AND d.environment=$18 AND d.deployed_at<=$19
        ORDER BY d.deployed_at DESC,d.id LIMIT 1
      ), deployment_id)
     WHERE id=$1`,
    [
      existing.id,
      b.revision,
      b.received_at,
      summary.total,
      summary.distinct,
      summary.largest,
      nextSeverity,
      mergedReasons,
      evidence,
      nextStatus,
      clearResolved,
      clearSnoozed,
      clearExpected,
      setRecurred,
      shouldAlert ? pendingAt : null,
      b.project_id,
      b.service,
      b.environment,
      first
    ]
  );

  await recordReportSecurityFact(tx, {
    projectId: b.project_id,
    sourceId: b.source_id,
    findingId: existing.id,
    service: b.service,
    environment: b.environment,
    name: b.name,
    action: b.action,
    severity: nextSeverity,
    eventType: "recurred",
    matchedTotal: summary.total,
    reasons: sortedReasons,
    occurredAt: b.received_at
  });
}

// A full batch requests a shorter next pass without monopolizing the worker.
export async function pruneSecurityHistory(db: Queryable): Promise<boolean> {
  const requestLimit = 5000;
  const receiptLimit = 2000;
  const findingLimit = 500;
  const factLimit = 2000;
  const requests = await db.query(
    `DELETE FROM security_request_observations WHERE (source_id,event_id) IN (SELECT source_id,event_id FROM security_request_observations
 WHERE received_at<now()-interval '1 hour' ORDER BY received_at LIMIT $1 FOR UPDATE SKIP LOCKED)`,
    [requestLimit]
  );
  // Recovery may span several passes. Preserve votes in a pending decision's
  // (T - 5 minutes, T] window. Only sign-in spread needs other accounts.
  const receipts = await db.query(
    `DELETE FROM security_receipts WHERE (source_id,event_id) IN (
       SELECT r.source_id,r.event_id FROM security_receipts r
       WHERE r.received_at<now()-interval '7 days' AND NOT r.pending
         AND (NOT r.eligible OR NOT EXISTS (
           SELECT 1 FROM security_receipts p
           WHERE p.pending AND p.source_id=r.source_id
             AND p.received_at>=r.received_at AND p.received_at<r.received_at+interval '5 minutes'
             AND p.revision=r.revision AND p.name=r.name AND p.action=r.action AND p.key_version=r.key_version
             AND (r.name='auth.sign_in_failed' OR p.ref IS NOT DISTINCT FROM r.ref)
         ))
       ORDER BY r.received_at LIMIT $1 FOR UPDATE OF r SKIP LOCKED
     )`,
    [receiptLimit]
  );
  const findings = await db.query(
    `DELETE FROM security_findings WHERE id IN (SELECT id FROM security_findings
 WHERE last_at<now()-interval '30 days' ORDER BY last_at LIMIT $1 FOR UPDATE SKIP LOCKED)`,
    [findingLimit]
  );
  const facts = await db.query(
    `DELETE FROM report_security_facts WHERE id IN (SELECT id FROM report_security_facts
 WHERE occurred_at<now()-interval '366 days' ORDER BY occurred_at LIMIT $1 FOR UPDATE SKIP LOCKED)`,
    [factLimit]
  );
  return (
    requests.rowCount === requestLimit ||
    receipts.rowCount === receiptLimit ||
    findings.rowCount === findingLimit ||
    facts.rowCount === factLimit
  );
}
