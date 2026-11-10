# Account cleanup corrections (original development project)

## Baseline and scope

Original baseline: `404946d60754fead404356df7f16bfbc15458bea`, branch
`claude/route-map-server`, clean before editing. The reviewed deletion service
was 7,130 bytes, SHA-256
`0f8299968605b41d2107a9644cad124c2a092d5d902e17066bf9272a3971d00f`.
This correction is a direct descendant, not a replacement or sanitized history.
Only two backend implementation files and two regression-test files change;
this report is the fifth tracked file. Sharing, offline recording/maps,
offline-authority revocation, native builds and historical refs are untouched.

## Corrections

1. Use the existing bounded `privacyLockPool` for deletion's exclusive advisory
   lock, not the CRUD pool needed by checkpoints and row-cleanup transactions.
   Waiting deletions no longer occupy the work pool. No new pool or setting.
2. Return a lock connection only after positively confirmed unlock; destroy it
   on failed/uncertain unlock. Preserve the operation's original result/error
   instead of masking it with an unlock error.
3. Validate and checkpoint new Firebase/Reddit erasure matching identifiers on
   retries before inventory/provider work. Only enrich pending providers, never
   overwrite existing identifiers/evidence or repopulate resolved providers.
4. Build direct GPS-owner and canonical-link predicates independently from the
   actual schema inventory. Direct-owner legacy GPS rows are deleted even
   without optional canonical columns; linked rows precede canonical FK changes.
   Other owners and global catalogue data are not selected.
5. Log a fixed diagnostic event and boolean request-persistence metadata only.
   Do not serialize thrown errors, causes, SQL, provider responses or identities.
   Existing client-facing deletion status and warning behavior is retained.

## Reproducible verification

Run at repository root with the existing locked dependencies:

```sh
PRIVACY_DISPOSABLE_DB_TEST=1 pnpm --filter @workspace/api-server exec vitest run \
  src/__tests__/accountDeletionSafety.test.ts \
  src/__tests__/accountDeletionFlow.test.ts \
  src/__tests__/accountDeletionDisposableDatabase.test.ts
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/api-server run build
git diff --check
```

The first two suites have 21 checks, including seven retained orchestration
checks. The opt-in third suite adds three actual PostgreSQL checks (24 total,
not 21+24). It creates a new `/tmp` cluster with a private Unix socket, disabled
TCP listening, synthetic tables/owners and mocked external services. It never
uses DATABASE_URL or a pre-existing database. It stops/removes the cluster
afterward. It requires existing `initdb`, `pg_ctl` and `postgres` binaries.
Without opt-in the three PostgreSQL checks are skipped.

Coverage includes eight concurrent deletions with only two CRUD connections,
legacy schema variants, FK cleanup ordering, another owner's preserved records,
idempotent retry, guest rejection before downstream calls, identifier evidence
preservation, pending/resolved-provider enrichment, uncertain unlock disposal
and nested-private-error log exclusion.

Initial focused execution: 21/21 passed. First execution including disposable
PostgreSQL: 24/24 passed. Initial typecheck found two test-only `unknown` to
`string` typing errors in JSON parameter decoding; corrected with explicit
casts. Final receipts, exact tested revision, source hashes and patch are
retained in `generated-artifacts/account-cleanup-404946d6/`. Receipt counts are
selected suites, not a full API/mobile/device test run.

## Remaining operational evidence

No live account was deleted; no app database schema/data was changed; no provider
was called by these tests. No production deployment/restart, secret change,
remote push, cloud build or store submission is part of this correction.

The provider follow-up operator tool remains restricted and defaults read-only.
Firebase, Reddit, AI/support logs/backups and unattributed legacy-record review
can remain pending. A provider outcome needs actual erasure/retention evidence,
an opaque case reference, and lawful-basis/review-date evidence for retention.
New identifiers improve matching, not proof of provider deletion. Retry after
Clerk identity removal may require the existing restricted operator workflow;
this work does not add a public retry endpoint or automate provider follow-up.

The production privacy-deletion table/migration and effective running backend
revision are not independently established by local source or this disposable
cluster. Before activation, obtain the active deployment's source/digest mapping
and verify the ledger's existing columns/constraints with authorized read-only
schema metadata. Do not infer either from the mobile receipt or editor HEAD.
No new migration is required by these code changes. Public privacy claims were
not changed. Apple build 76 and submitted subscriptions were untouched.

Rollback before activation is simply to retain/review the original baseline.
Any later deployed rollback needs separate authorization and must preserve the
durable deletion ledger and provider evidence; reverting code cannot restore
erased records or media. These local results are not production/device proof.
