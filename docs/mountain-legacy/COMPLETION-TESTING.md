# Execution evidence and limits

The private export includes raw receipts and before/after source, not a claim of
physical-device success. All SQL test data used synthetic owner namespaces in
development; no production/customer rows were inspected or migrated.

## Focused checks actually run

- Native `vitest run mountainLegacy legacyModel onboardingContinuation
  --maxWorkers=2`: **96 passed across 6 files** before the final additional
  mixed-encoded-URI regression. Its subsequent receipt is included separately.
- Server `vitest run src/__tests__/mountainLegacy.test.ts
  src/__tests__/mountainLegacyRoutes.test.ts
  src/__tests__/mountainLegacyCompletion.test.ts
  src/__tests__/mountainLegacyMedia.test.ts`: **78 passed across 4 files** in the
  standalone receipt. Two further lineage/erasure-inventory checks were then
  added and passed in the final whole-server run.
- Whole workspace `pnpm run typecheck`: **passed**.
- Read-only canonical evidence: Welsh 15 / National 3 matched their reviewed
  IDs/coordinates; Snowdon qualifying route estimates **0**, correctly unavailable.

The exact code revision/tree and receipt hashes are in the export manifest.

## Full runs

Final server: **2,080 passed, 2 failed, 51 skipped**; 149 files.
Both failures reproduced on clean preserved `f2d1f578`:

- `canonicalActivityContract`: outdated source-text assertion about deletion SQL.
- `publicDisplayName`: existing source-text serialization assertion.

Final native `vitest run utils components --maxWorkers=2`:
**2,469 passed, 15 failed, plus 2 suite-loading errors**; 218 files.
The same 15 failures and 2 loading errors reproduced in an isolated baseline
worktree whose workspace packages resolve to baseline libraries, not the editor:

- Android diagnostic panel (3); AppsFlyer native config (2).
- Clerk password continuation (3).
- Existing Explore, Firebase paywall, Apple config, public-name, Track, saved
  routes and training-shell expectations (7 total).
- Existing measurement-status/registration-mounted suites: `__DEV__` missing in
  the Node test environment.

An initial broader discovery also selected a standalone Node `.mjs` test script
as a Vitest suite; the final native command scopes the actual utils/components
Vitest suites. That discovery error is not misrepresented as an app regression.
No existing tests or unrelated auth/analytics code were weakened to turn these
red results green. **The full project suite is not clean.**

## What the new tests establish

Actual shared logic, hook/storage orchestration, Express handlers and
owner-scoped development PostgreSQL are exercised:

- Historical canonical/backup/training lineage and transitive alias deduplication;
  repeat outings remain separate, no unowned record assignment.
- Manual/estimated/GPS/unknown and indoor/virtual context separation.
- 409 fetch/resolution, tombstones, archives, failed fetch/retry and account fences.
- Stable upload mapping, raw transport, real Sharp decode/metadata stripping,
  quota, private reads, cross-owner attachment rejection, reference/archive-aware
  deletion and owned-orphan inventory.
- In-flight photo cache cancellation/revocation and untrusted file URI rejection.
- Prospective competition consent, replay hashes, revision invalidation,
  withdrawal/rejoin, following vs mutual, independent coarse regions.
- Quality/anomaly exclusions, canonical summit dwell, pause handling and no
  inference from selected/planned summits.

Object Storage is an in-memory transport substitute in HTTP tests; image decoding
is real. Clerk HTTP identity is synthetic only inside isolated test servers.
Native tests use mocked platform/runtime adapters, not iOS/Android hardware.

## Browser acceptance

Attempted once with the approved programmatic Clerk helper. It returned
`CLERK_SECRET_KEY secret cannot be found`; authenticated acceptance could not run.
The live development sign-in/privacy gate and unauthenticated 401s were verified;
no auth bypass, real account or secret change was used.

The tester widened its provider stubs after the initial signed-out load attempted
RevenueCat initialization/subscriber requests. Receipt of those initial SDK
requests was not verified. This is not advertising, a purchase or paid
subscription evidence; no measurement delivery is claimed. Subsequent browser
work remained at the signed-out gate. Physical/native/signed-in checks listed in
the checklist remain open.
