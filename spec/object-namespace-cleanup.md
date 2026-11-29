# Durable project and account object cleanup

Migration `202611270003_add_durable_object_deletion` adds a cleanup outbox.
Project and user row deletions enqueue their own exact namespace in the same
transaction. The current authorisation, account OTP and return payloads continue
to apply. A project with merged origins produces one receipt for each deleted
physical project. A surviving user row keeps its avatar namespace.

The worker covers raw events, bundles, improvement bundles, reproductions,
analytics events, journeys and bundles, and avatars belonging to deleted users.
Smart Report artifacts use their existing per-key writer leases and cleanup
ledger. An account’s successful API deletion confirms committed access removal
and a persisted cleanup obligation. The namespace receipt records physical
cleanup separately.

Writers for these namespaces require a short database permit. A new permit
locks and verifies the owner row. The permit lasts up to two minutes. Object
requests use bounded timeouts. On deletion an already-issued permit can drain
before cleanup starts. The worker claims at most one bounded page at a time and
relists the prefixes through two empty passes. It waits five minutes between
passes and clears the previous empty-pass observation if a late object appears.
Partial S3 errors retry with bounded exponential backoff.

Before rollout, qualify the active and rollback API and worker pairs against
the migration. Enable `OBJECT_NAMESPACE_CLEANUP_ENABLED=true` for both API and
worker after both pairs can issue writer permits. The release bridge keeps the
existing best-effort cleanup while recording obligations. Inspect the object
bucket’s versioning and credentials. The
worker calls `GetBucketVersioning` before deleting from an unversioned bucket.
Versioned or suspended buckets and principals without that read permission
retain pending cleanup with failure evidence. Completing a receipt attests to
observations from the configured object store and its verified bucket mode.

Operational failures produce `object_namespace_cleanup_failed` with the scope
kind and attempt count. A local operator can inspect pending age and failure
counts using the outbox without reading object keys or payloads.

```sql
SELECT scope_kind, count(*) AS pending,
       count(*) FILTER (WHERE last_error IS NOT NULL) AS retrying,
       min(created_at) AS oldest_pending
FROM object_namespace_deletions
WHERE completed_at IS NULL
GROUP BY scope_kind;
```

Completed receipts are retained for 30 days. Pending obligations persist until
successful verification.
