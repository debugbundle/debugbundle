import { defineStorageSchemaMigration } from "./schema-migration-definition.js";
import type { Queryable } from "./types.js";

export const PAYOUT_SYSTEM_TABLES = [
  "referral_payout_cancelled_entries",
  "referral_payout_evidence",
  "referral_payout_email_deliveries",
  "referral_reconciliation_dismissals"
] as const;

const statements = [
  // Expand allowed payout methods on preferences and frozen batch instructions
  // while keeping each table's exact five check constraints intact.
  `DO $$
  DECLARE c record;
  BEGIN
    FOR c IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = to_regclass('public.referral_payout_preferences')
        AND contype = 'c' AND position('method' in pg_get_constraintdef(oid)) > 0
    LOOP
      EXECUTE format('ALTER TABLE referral_payout_preferences DROP CONSTRAINT %I', c.conname);
    END LOOP;
    ALTER TABLE referral_payout_preferences
      ADD CONSTRAINT referral_payout_preferences_method_check
      CHECK (method IN ('iban','wise','revolut','paypal','us_ach'));

    FOR c IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = to_regclass('public.referral_payout_instructions')
        AND contype = 'c' AND position('method' in pg_get_constraintdef(oid)) > 0
    LOOP
      EXECUTE format('ALTER TABLE referral_payout_instructions DROP CONSTRAINT %I', c.conname);
    END LOOP;
    ALTER TABLE referral_payout_instructions
      ADD CONSTRAINT referral_payout_instructions_method_check
      CHECK (method IN ('iban','wise','revolut','paypal','us_ach'));
  END $$`,

  // Expand payout batch lifecycle with safe terminal cancellation and optional
  // settlement metadata, keeping paid and cancelled batches strictly immutable.
  `ALTER TABLE referral_payout_batches
    ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
    ADD COLUMN IF NOT EXISTS cancelled_by uuid,
    ADD COLUMN IF NOT EXISTS cancellation_reason text,
    ADD COLUMN IF NOT EXISTS settled_currency text,
    ADD COLUMN IF NOT EXISTS settled_amount_minor bigint,
    ADD COLUMN IF NOT EXISTS operator_note text`,

  `DO $$
  DECLARE c record;
  BEGIN
    FOR c IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = to_regclass('public.referral_payout_batches')
        AND contype = 'c'
        AND (
          position('status' in pg_get_constraintdef(oid)) > 0
          OR conname IN (
            'referral_payout_batches_status_check',
            'referral_payout_batches_state_fields_check',
            'referral_payout_batches_cancellation_reason_check',
            'referral_payout_batches_settled_fields_check',
            'referral_payout_batches_operator_note_check'
          )
        )
    LOOP
      EXECUTE format('ALTER TABLE referral_payout_batches DROP CONSTRAINT %I', c.conname);
    END LOOP;

    ALTER TABLE referral_payout_batches
      ADD CONSTRAINT referral_payout_batches_status_check
      CHECK (status IN ('claimed','uncertain','paid','cancelled'));

    ALTER TABLE referral_payout_batches
      ADD CONSTRAINT referral_payout_batches_cancellation_reason_check
      CHECK (cancellation_reason IS NULL OR cancellation_reason IN ('invalid_destination','transfer_returned','creator_updated_details','operator_cancelled'));

    ALTER TABLE referral_payout_batches
      ADD CONSTRAINT referral_payout_batches_settled_fields_check
      CHECK (
        (settled_currency IS NULL AND settled_amount_minor IS NULL)
        OR (
          settled_currency IN ('usd','eur','gbp','cad','aud')
          AND settled_amount_minor BETWEEN 1 AND 1000000000000
        )
      );

    ALTER TABLE referral_payout_batches
      ADD CONSTRAINT referral_payout_batches_operator_note_check
      CHECK (operator_note IS NULL OR length(operator_note) BETWEEN 1 AND 500);

    ALTER TABLE referral_payout_batches
      ADD CONSTRAINT referral_payout_batches_state_fields_check
      CHECK (
        (status='paid' AND paid_at IS NOT NULL AND external_reference IS NOT NULL
          AND cancelled_at IS NULL AND cancelled_by IS NULL AND cancellation_reason IS NULL)
        OR (status='cancelled' AND cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL
          AND cancellation_reason IS NOT NULL AND paid_at IS NULL AND external_reference IS NULL
          AND settled_currency IS NULL AND settled_amount_minor IS NULL)
        OR (status IN ('claimed','uncertain') AND paid_at IS NULL AND external_reference IS NULL
          AND cancelled_at IS NULL AND cancelled_by IS NULL AND cancellation_reason IS NULL
          AND settled_currency IS NULL AND settled_amount_minor IS NULL AND operator_note IS NULL)
      );
  END $$`,

  // Immutable forensic archive of ledger entries released from a cancelled batch.
  `CREATE TABLE IF NOT EXISTS referral_payout_cancelled_entries (
    batch_id uuid NOT NULL REFERENCES referral_payout_batches(id),
    ledger_entry_id uuid NOT NULL REFERENCES referral_commission_ledger(id),
    cancelled_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (batch_id, ledger_entry_id)
  )`,
  `CREATE INDEX IF NOT EXISTS referral_payout_cancelled_entries_ledger_idx
    ON referral_payout_cancelled_entries(ledger_entry_id)`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'referral_payout_cancelled_entries_immutable') THEN
      CREATE TRIGGER referral_payout_cancelled_entries_immutable
        BEFORE UPDATE OR DELETE ON referral_payout_cancelled_entries
        FOR EACH ROW EXECUTE FUNCTION debugbundle_referral_financial_immutable();
    END IF;
  END $$`,

  // Preserve exact trigger/function identities while permitting narrow audited
  // release of referral_payout_entries ONLY after the batch is cancelled and archived.
  `CREATE OR REPLACE FUNCTION debugbundle_referral_financial_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
  DECLARE
    entry_batch_id uuid;
    entry_ledger_id uuid;
  BEGIN
    IF TG_OP = 'DELETE' AND TG_TABLE_NAME = 'referral_payout_entries' THEN
      entry_batch_id := (to_jsonb(OLD)->>'batch_id')::uuid;
      entry_ledger_id := (to_jsonb(OLD)->>'ledger_entry_id')::uuid;
      IF EXISTS (
        SELECT 1 FROM referral_payout_batches b
        WHERE b.id = entry_batch_id AND b.status = 'cancelled'
      ) AND EXISTS (
        SELECT 1 FROM referral_payout_cancelled_entries c
        WHERE c.batch_id = entry_batch_id AND c.ledger_entry_id = entry_ledger_id
      ) THEN
        RETURN OLD;
      END IF;
    END IF;
    RAISE EXCEPTION 'referral_financial_record_immutable';
  END $$`,

  `CREATE OR REPLACE FUNCTION debugbundle_referral_payout_guard() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'referral_financial_record_immutable'; END IF;
    IF (OLD.id,OLD.partner_id,OLD.currency,OLD.amount_minor,OLD.claimed_by,OLD.claimed_at)
      IS DISTINCT FROM (NEW.id,NEW.partner_id,NEW.currency,NEW.amount_minor,NEW.claimed_by,NEW.claimed_at)
      OR (OLD.status IN ('paid','cancelled') AND NEW IS DISTINCT FROM OLD)
      OR (OLD.status='uncertain' AND NEW.status='claimed') THEN
      RAISE EXCEPTION 'referral_financial_record_immutable';
    END IF;
    IF NEW.status='paid' AND NEW.paid_at<OLD.claimed_at THEN RAISE EXCEPTION 'referral_payout_time_invalid'; END IF;
    IF NEW.status='cancelled' AND NEW.cancelled_at<OLD.claimed_at THEN RAISE EXCEPTION 'referral_payout_time_invalid'; END IF;
    RETURN NEW;
  END $$`,

  // Proof-of-payment receipt metadata backed by SSE-S3 objects.
  `CREATE TABLE IF NOT EXISTS referral_payout_evidence (
    id uuid PRIMARY KEY,
    batch_id uuid NOT NULL REFERENCES referral_payout_batches(id),
    object_key text NOT NULL UNIQUE CHECK(length(object_key) BETWEEN 10 AND 512),
    filename text NOT NULL CHECK(length(filename) BETWEEN 1 AND 120),
    content_type text NOT NULL CHECK(content_type IN ('application/pdf','image/png','image/jpeg','image/webp')),
    byte_size integer NOT NULL CHECK(byte_size BETWEEN 1 AND 5242880),
    sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
    uploaded_by uuid NOT NULL,
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    removed_at timestamptz,
    removed_by uuid,
    CHECK((removed_at IS NULL) = (removed_by IS NULL))
  )`,
  `CREATE INDEX IF NOT EXISTS referral_payout_evidence_batch_idx
    ON referral_payout_evidence(batch_id, uploaded_at) WHERE removed_at IS NULL`,
  `CREATE OR REPLACE FUNCTION debugbundle_referral_payout_evidence_guard() RETURNS trigger LANGUAGE plpgsql AS $$
  DECLARE parent_status text;
  BEGIN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'referral_payout_evidence_immutable';
    END IF;
    IF TG_OP = 'INSERT' THEN
      SELECT status INTO parent_status FROM referral_payout_batches WHERE id = NEW.batch_id;
      IF parent_status = 'cancelled' THEN
        RAISE EXCEPTION 'referral_payout_cancelled';
      END IF;
      RETURN NEW;
    END IF;
    IF (OLD.id,OLD.batch_id,OLD.object_key,OLD.filename,OLD.content_type,OLD.byte_size,OLD.sha256,OLD.uploaded_by,OLD.uploaded_at)
      IS DISTINCT FROM (NEW.id,NEW.batch_id,NEW.object_key,NEW.filename,NEW.content_type,NEW.byte_size,NEW.sha256,NEW.uploaded_by,NEW.uploaded_at)
      OR OLD.removed_at IS NOT NULL THEN
      RAISE EXCEPTION 'referral_payout_evidence_immutable';
    END IF;
    SELECT status INTO parent_status FROM referral_payout_batches WHERE id = OLD.batch_id;
    IF parent_status IN ('paid','cancelled') THEN
      RAISE EXCEPTION 'referral_payout_evidence_immutable';
    END IF;
    RETURN NEW;
  END $$`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'referral_payout_evidence_guard') THEN
      CREATE TRIGGER referral_payout_evidence_guard
        BEFORE INSERT OR UPDATE OR DELETE ON referral_payout_evidence
        FOR EACH ROW EXECUTE FUNCTION debugbundle_referral_payout_evidence_guard();
    END IF;
  END $$`,

  // Dedicated payout email outbox (isolated from legacy creator-email readers during rollout).
  `CREATE TABLE IF NOT EXISTS referral_payout_email_deliveries (
    id uuid PRIMARY KEY,
    batch_id uuid NOT NULL REFERENCES referral_payout_batches(id),
    partner_id uuid NOT NULL REFERENCES referral_partners(id),
    user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    kind text NOT NULL CONSTRAINT payout_email_kind CHECK(kind IN ('payout_paid','payout_cancelled')),
    dedupe_key text NOT NULL CHECK(length(dedupe_key) BETWEEN 1 AND 200),
    payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
    status text NOT NULL DEFAULT 'queued' CONSTRAINT payout_email_status CHECK(status IN ('queued','claimed','sending','sent','uncertain','skipped','failed')),
    attempt integer NOT NULL DEFAULT 0 CHECK(attempt>=0),
    token uuid,
    lease_until timestamptz,
    next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    reason text,
    provider_message_id text,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    sent_at timestamptz,
    CONSTRAINT payout_email_dedupe UNIQUE(batch_id,kind,dedupe_key),
    CONSTRAINT payout_email_lease CHECK(status NOT IN ('claimed','sending') OR (token IS NOT NULL AND lease_until IS NOT NULL))
  )`,
  `CREATE INDEX IF NOT EXISTS referral_payout_email_due_idx
    ON referral_payout_email_deliveries(next_attempt_at,id) WHERE status IN ('queued','claimed','sending')`,
  `CREATE INDEX IF NOT EXISTS referral_payout_email_batch_idx
    ON referral_payout_email_deliveries(batch_id,created_at DESC)`,

  // Immutable audit record for operator-dismissed orphaned non-referral reconciliation events.
  `CREATE TABLE IF NOT EXISTS referral_reconciliation_dismissals (
    event_id text PRIMARY KEY REFERENCES referral_reconciliation_events(event_id),
    operator_user_id uuid NOT NULL,
    reason text NOT NULL CHECK(length(reason) BETWEEN 3 AND 300),
    dismissed_at timestamptz NOT NULL DEFAULT now()
  )`,
  `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'referral_reconciliation_dismissals_immutable') THEN
      CREATE TRIGGER referral_reconciliation_dismissals_immutable
        BEFORE UPDATE OR DELETE ON referral_reconciliation_dismissals
        FOR EACH ROW EXECUTE FUNCTION debugbundle_referral_financial_immutable();
    END IF;
  END $$`
] as const;

const readySql = `
  to_regclass('public.referral_payout_cancelled_entries') IS NOT NULL
  AND to_regclass('public.referral_payout_evidence') IS NOT NULL
  AND to_regclass('public.referral_payout_email_deliveries') IS NOT NULL
  AND to_regclass('public.referral_reconciliation_dismissals') IS NOT NULL
  AND to_regclass('public.referral_payout_evidence_batch_idx') IS NOT NULL
  AND to_regclass('public.referral_payout_email_due_idx') IS NOT NULL
  AND (SELECT count(*)=6 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='referral_payout_batches'
      AND column_name IN ('cancelled_at','cancelled_by','cancellation_reason','settled_currency','settled_amount_minor','operator_note'))
  AND EXISTS(SELECT 1 FROM pg_constraint
    WHERE conrelid=to_regclass('public.referral_payout_batches')
      AND conname='referral_payout_batches_state_fields_check' AND convalidated)
  AND EXISTS(SELECT 1 FROM pg_constraint
    WHERE conrelid=to_regclass('public.referral_payout_preferences')
      AND conname='referral_payout_preferences_method_check' AND convalidated)
  AND EXISTS(SELECT 1 FROM pg_constraint
    WHERE conrelid=to_regclass('public.referral_payout_instructions')
      AND conname='referral_payout_instructions_method_check' AND convalidated)
  AND EXISTS(SELECT 1 FROM pg_trigger
    WHERE NOT tgisinternal AND tgname='referral_payout_evidence_guard' AND tgenabled='O'
      AND tgrelid=to_regclass('public.referral_payout_evidence')
      AND tgfoid=to_regprocedure('public.debugbundle_referral_payout_evidence_guard()'))
  AND EXISTS(SELECT 1 FROM pg_trigger
    WHERE NOT tgisinternal AND tgname='referral_payout_cancelled_entries_immutable' AND tgenabled='O'
      AND tgrelid=to_regclass('public.referral_payout_cancelled_entries')
      AND tgfoid=to_regprocedure('public.debugbundle_referral_financial_immutable()'))
  AND EXISTS(SELECT 1 FROM pg_trigger
    WHERE NOT tgisinternal AND tgname='referral_reconciliation_dismissals_immutable' AND tgenabled='O'
      AND tgrelid=to_regclass('public.referral_reconciliation_dismissals')
      AND tgfoid=to_regprocedure('public.debugbundle_referral_financial_immutable()'))
`;

export const PAYOUT_SYSTEM_MIGRATION = defineStorageSchemaMigration({
  id: "202612310002_add_referral_payout_evidence_and_lifecycle",
  description:
    "Add payout proof-of-payment evidence, safe batch cancellation/release, payout email outbox, expanded payout methods and orphan reconciliation dismissal audit.",
  statements: [
    ...statements,
    `DO $$ BEGIN IF NOT (${readySql}) THEN RAISE EXCEPTION 'payout_system_schema_incomplete'; END IF; END $$`
  ]
});

export async function payoutSystemSchemaAvailable(db: Queryable): Promise<boolean> {
  const row = (await db.query<{ ready: boolean }>(`SELECT (${readySql}) AS ready`, [])).rows[0];
  return row?.ready === true;
}
