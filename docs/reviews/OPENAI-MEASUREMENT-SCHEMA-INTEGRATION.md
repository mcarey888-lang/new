# Measurement storage in the normal schema — preparation only

Clean original baseline: `022373b6df2147f177ca26c64641e535f7bd4193`,
branch `claude/route-map-server`. Application code matches reviewed `3b997bac`;
the intervening commit changes asset metadata only. Original history is preserved.
The private manifest records the exact result/tested revision and per-file hashes.

## Narrow source change

Two table modules are exported from `lib/db/src/schema/index.ts`, the exact
schema entry already selected by the unchanged `lib/db/drizzle.config.ts`:

- `openai_measurement`: owner text primary key, explicit non-null JSONB state,
  non-null timestamptz updated_at with database now() default.
- `openai_measurement_clicks`: global click/transaction hash text primary key,
  non-null owner text, named nonunique btree owner index
  `openai_measurement_clicks_owner`.

Insert validators and inferred models follow the existing package pattern.
There is no state/consent default, FK, cascade, policy, grant, timestamp-on-update
hook, startup DDL, reseed, new connection, workflow change or dependency change.
Existing account deletion remains the authority for removing owner state/claims.
No backend measurement behavior or client code changes. Both source transmission
locks, reviewed prepared SQL and normal database configuration stay byte-identical.

## Actual supported generation / compatibility checks

Tests import the normal schema barrel, without importing its database client.
The already-installed drizzle-kit 0.31.9 API generates a before/after snapshot:
before is the same barrel with only the new exports excluded. The additive
migration contains exactly **two CREATE TABLE statements and one CREATE INDEX**.
Every prior table snapshot remains equal; repeated generation yields no SQL.
This exercises the same Drizzle schema model used by the existing push workflow
without loading database configuration, calling pushSchema or reading DATABASE_URL.

The retained offline generation output in the private package is **review/test
evidence**, not a production migration runner or a replacement migration history.
It is not installed under a migration journal or automatically executed anywhere.

With explicit `PRIVACY_DISPOSABLE_DB_TEST=1`, tests create one new private
Unix-socket-only cluster and two disposable databases:

1. One receives the unchanged reviewed PREPARED_ONLY SQL.
2. One receives only Drizzle's generated additive delta.

Catalog comparison verifies column types/nullability/defaults, primary keys,
indexes and absence of additional constraints. An unrelated sentinel survives.
Real exported storage, cleanup, metadata-readiness and account-erasure services
are then tested against the generated schema with synthetic state/providers:

- Explicit state is required; owner and global claim keys remain unique.
- One account cannot claim another's acquisition/payment hash.
- Missing erasure ledger is not ready; adding a synthetic ledger makes it ready.
- Default PUBLIC access does not permit an unrelated role to read measurement.
- A distinct worker role needs explicit CRUD on measurement tables and SELECT
  on the ledger. Those grants occur only in the fresh disposable cluster.
- Cleanup retains consent-ordering/deduplication tombstones and other accounts.
- Actual account erasure removes only that owner's state/claims, is idempotent,
  and the ledger fences attempts to recreate deleted-owner measurement.

No generated-versus-reviewed storage incompatibility was observed in the
disposable checks. This is not evidence about an existing database's full drift,
live role permissions, deployed backend or real customer/provider behavior.

## Workflow and permission assumptions for a later authorized rollout

The normal `@workspace/db` push now sees these two tables through its existing
schema entry; no manual SQL-file execution is necessary for that workflow.
Before authorizing any push, review the **entire target diff**: this isolated
additive source delta does not prove an existing database has no unrelated drift.
Do not use force/overwrite to bypass that review.

After explicit authorization, use the project's supported Development schema
application workflow. For managed Production, the reviewed Development schema
is promoted through Replit Publish's schema diff/confirmation flow; this change
adds no direct-production migration mechanism or deploy/startup migration hook.
If the actual deployed connection is external rather than Replit-managed,
establish that binding and its supported migration procedure first.

There are no new blanket grants or PUBLIC policies. A table-creating database
owner has owner privileges; a separate API role requires approved explicit
privileges. The existing authenticated operator diagnostic checks required
metadata/individual privileges. Schema registration does not grant per-owner SQL
RLS: owner isolation is the reviewed service/transaction/advisory-lock boundary.

## Evidence and limits

The package contains exact before/after source, full patch, generated SQL,
generation metadata and final test/compiler receipts with exact source revisions.
Earlier broad results are not relabelled as fresh. Tests use only newly created
temporary databases; no existing database is connected or changed.

Commands used for focused reproduction (existing locked dependencies/tools):

```sh
pnpm --filter @workspace/db exec tsc --build
pnpm -w run typecheck:libs
PRIVACY_DISPOSABLE_DB_TEST=1 pnpm --filter @workspace/api-server exec vitest run \
 src/__tests__/openaiMeasurementSchema.test.ts \
 src/__tests__/openaiMeasurementRetentionDatabase.test.ts \
 src/__tests__/accountDeletionDisposableDatabase.test.ts \
 src/__tests__/openaiMeasurementWebhookHttp.test.ts \
 src/__tests__/openaiMeasurementOperations.test.ts \
 src/__tests__/openaiMeasurement.test.ts \
 src/__tests__/openaiMeasurementConsentAge.test.ts \
 src/__tests__/openaiMeasurementRoutes.test.ts
pnpm --filter @workspace/api-server run typecheck
```

No deployment, migration to an existing database, setting/credential change,
provider request, webhook activation, native/cloud build, scheduler provisioning,
ad change or real conversion occurs. The saved/validated CAPI key is neither
requested, used nor tested again. Original remaining operational and physical
Play-attribution gates remain separate.
