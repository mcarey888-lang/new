# Controlled Android trial: database preparation only

## Status and scope

Source parent: `85ce4e48bdf07e27c8d956c1289654952f0be000`.
The package identity records the resulting exact commit/tree and file hashes.
Build105 continues to use reviewed mobile source `26829399`; no mobile code,
OpenAPI, native dependency overlay, build profile, authentication choice,
subscription processing, provider setting, credential or budget changes.

The owner reports a separate Android SANDBOX receipt webhook saved **Disabled**;
its matching authorization is being added privately. This is not evidence of
delivery or permission to enable it. Existing real-conversion mappings remain OFF.

All source transmission locks remain false. No approval/enrollment was executed.
`CONTROLLED_MEASUREMENT_SERVICE_ENABLED` and all runtime settings were left alone.
No deployment, build, provider event, existing-database DDL or DML was performed.
The only executed database writes in verification were to fresh disposable
PostgreSQL clusters, private Unix sockets, synthetic records, no existing URL.

## Before: observed schema, not an assumption

A read-only production metadata query found `privacy_deletion_jobs` present and
both `openai_measurement` and `openai_measurement_clicks` absent. No customer data
was selected. DATABASE_URL is classified replit-managed; a Publish-only connection
override, if one exists, must still be checked by the deployment owner.

Expected existing erasure metadata: id UUID primary key; owner_user_id TEXT
not null/unique; state JSONB not null; created_at/updated_at TIMESTAMPTZ not null.
Do not recreate, drop or alter that table for this trial.

## Necessary additive schema only

The existing Drizzle source already declares these tables. No new schema source
or migration is needed for this server correction. The earlier reference
`lib/db/migrations/20261111_openai_measurement_PREPARED_ONLY.sql` is included in
the review package for comparison only, NOT an executable production rollout.

| Object | Intended shape |
| --- | --- |
| public.openai_measurement | owner_user_id TEXT PRIMARY KEY; state JSONB NOT NULL; updated_at TIMESTAMPTZ NOT NULL DEFAULT now() |
| public.openai_measurement_clicks | click_key TEXT PRIMARY KEY; owner_user_id TEXT NOT NULL |
| openai_measurement_clicks_owner | non-unique B-tree index on owner_user_id |

No new customer/product/payment/entitlement table, FK, cascade, seed/default
consent, SQL extension, trigger, RLS change, native change or automatic DDL.
The runtime stores the restricted controlled row as existing-schema JSON.
The clicks table is a dependency of the existing shared schema-readiness and
retention path, even though controlled trial sends do not claim click rows.

## Review and later rollout (NOT executed)

1. Keep service activation, controlled provider route, public sharing and the
   new RevenueCat sandbox webhook OFF. Do not enroll a tester yet.
2. Confirm the deployed API uses its intended managed production database, not
   an external Publish override. Review development metadata and the generated
   Publish diff. This task did NOT push development or production schema.
3. The only intended tracking schema changes are the two CREATE TABLE operations
   and one index above. Reject/descope unrelated drops, renames, constraints or
   other project changes. Do not overwrite production data from development.
4. Obtain separate authorization for the reviewed schema/source deployment.
   Replit-managed production schema is applied through the supported Publish
   review, not a custom migration script, startup DDL or deployment build hook.
5. After that authorized rollout, rerun the same metadata checks below against
   the actual API database. Verify ownership remains neondb_owner and runtime
   privileges under the actual serving role; a replica/metadata reader cannot
   certify the runtime connection's permissions.
6. Only after schema, cleanup scheduling, provider mappings/allowance, receiving
   exclusions and install visibility are reviewed, consider separate tester-only
   activation. None of those is granted by this package.

## Read-only before/after verification queries

Run against the intended database through the supported read-only interface;
never print connection values or select state, owner rows or receipt details.

```sql
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('openai_measurement','openai_measurement_clicks','privacy_deletion_jobs')
ORDER BY table_name,ordinal_position;

SELECT c.relname AS table_name, p.contype, pg_get_constraintdef(p.oid) AS definition
FROM pg_constraint p JOIN pg_class c ON c.oid=p.conrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public'
  AND c.relname IN ('openai_measurement','openai_measurement_clicks','privacy_deletion_jobs');

SELECT tablename,indexname,indexdef FROM pg_indexes
WHERE schemaname='public'
  AND tablename IN ('openai_measurement','openai_measurement_clicks');

SELECT c.relname, pg_get_userbyid(c.relowner) AS owner,
  has_table_privilege(current_user,c.oid,'SELECT') AS can_select,
  has_table_privilege(current_user,c.oid,'INSERT') AS can_insert,
  has_table_privilege(current_user,c.oid,'UPDATE') AS can_update,
  has_table_privilege(current_user,c.oid,'DELETE') AS can_delete
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public'
  AND c.relname IN ('openai_measurement','openai_measurement_clicks','privacy_deletion_jobs');
```

Expected before: only erasure-table metadata. Expected after: exact additive
columns, primary keys and index above; erasure schema unchanged. These queries
are a review checklist, not a claim that an after-production state exists.

## Cleanup and erasure correction

- Every trial service transaction now removes terminal payload (expiry, revoke
  or invalid timing) before and after operating. An active valid trial is not
  cleared, even if the server clock moves backwards; existing time gates deny
  invalid activity. No timestamp, consent or trial lifetime is advanced.
- Physical removal deletes device commitment, owner/session commitments, raw
  AppsFlyer SDK ID, install attestation, choices and event details from this row.
  It retains ONLY a domain-separated hash of the random run ID in retiredRuns.
  It is a restricted replay tombstone, not a claim of mathematically anonymous
  data. It is never sent to providers or exposed through the phone interface.
- Reusing a retired run fails closed. No tombstones are evicted; at 4096 entries,
  new enrollment is blocked pending a separately reviewed ledger strategy.
  A new run requires explicit operator approval and new consent; no event replay.
- The existing bounded measurement retention sweep also handles this shared row,
  independently of its ordinary 90-day owner-attribution criteria. SKIP LOCKED
  leaves an in-flight transaction alone; a later tick retries. Generic owner
  compaction can no longer accidentally process an active controlled trial.
- The existing scheduler is explicitly opt-in via
  OPENAI_MEASUREMENT_RETENTION_ENABLED=true. The default interval is six hours.
  No timer/settings were enabled. For cleanup without traffic on an autoscaling
  API, schedule the already-existing standalone measurement:cleanup entrypoint
  in an explicitly authorized durable scheduler. No new infrastructure was made.
  Expiry immediately denies delivery; physical cleanup is the next successful
  request/sweep, not guaranteed at expiry or while a disabled/asleep scheduler
  cannot run. Define/approve the schedule before enrollment.
- Account-record erasure locks the same shared row in its record-deletion
  transaction, removes only the matching bound account's trial, and retains its
  run tombstone. Another owner's active trial is unchanged. If this step fails,
  account-record deletion rolls back and the existing durable job must retry.
- The controlled persistence adapter checks the durable account-erasure ledger
  both before mutation and before COMMIT. This closes the first-bind race when
  an erasure job is recorded during account lookup; no owner state/reservation
  can commit after that check finds a job. No raw account ID is added to the
  control row; the database computes the comparison against the ledger.
- Pre-registration devices have no bound account to match. Deleting an unrelated
  account must not remove them; expiry/withdrawal cleans them, and first bind of
  an erased account is blocked. Never infer account identity from a device model.
- A deletion or withdrawal cannot recall a provider request already dispatched.
  A job committed just after the final check is an in-flight race, not a promise
  of provider recall. HTTP/SDK resolution remains distinct from provider receipt.

## Rollback implications

Preferred rollback: disable the controlled service, keep provider/public locks
false and webhook Disabled, and retain tables, erasure ledger and tombstones.
Do not return to pre-fix account-erasure/cleanup behavior for a populated trial
row. The phone protocol remains compatible with build105.

New JSON fields are additive; old servers ignore them, but old servers DO NOT
enforce the replay/erasure correction. Keep the service disabled if rolling code
back. Do not drop/recreate tables, delete retiredRuns or restore stale trial
state to retry a failed send. Removing tracking tables destroys consent/dedupe
and could resurrect/repeat facts if later restored incorrectly. Any later table
removal or restore needs its own reviewed retention/privacy decision; this
package includes no destructive rollback script.

## Verification and phone expectations

The package includes exact diffs, before/after source, changed-file hashes,
baseline/candidate/tree identity and raw synthetic-test/typecheck receipts.
Intermediate failed tests are retained and explained in the final test receipt.
Disposable PostgreSQL proves the executed SQL/transaction behavior, not deployed
permissions, native stop/queue clearing, AppsFlyer attribution or partner receipt.

Executed final selection: **114 passed across six test files**, with the
disposable-database opt-in enabled; server TypeScript and diff whitespace checks
passed. The first selection had two fixture failures: the existing non-waiting
advisory lock correctly rejected simultaneous work, but Promise.all returned
before its other transaction finished and contaminated the next test's seed.
The fixture now waits for all settled transactions and separately checks
contention/no-duplicate behavior. No runtime retry or lock weakening was added.
Both initial and final receipts are retained; no known failing check remains.
The development API alone was rebuilt/restarted once and listened cleanly.
No production restart or deployment occurred.

Build105 is unchanged. With the route lock off, expect provider_route_not_reviewed
or unavailable service, not delivery. Once separately activated/enrolled, expired
or withdrawn runs and erased accounts cannot flush. Reusing a retired operator
run is rejected; use a genuinely new approved run, not restored payload.
Real payment is not needed for these regressions. Any later sandbox checkout
requires verified Play license-tester status AND an explicit test payment method.
