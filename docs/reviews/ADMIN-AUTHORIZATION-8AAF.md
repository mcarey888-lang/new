# Undeployed administrator authorization review

## Source and isolation

- Audited production baseline: `8aaf0367f757bac87e26436b8ad6d81e543cba4d`.
- Owner-reported deployment: `97b89fc5-fcbd-48dc-bc76-70edbfad7930`.
  This review does not independently re-establish the active backend revision.
- Review branch: `review/admin-authorization-8aaf`.
- Separate worktree: `.local/review-worktrees/admin-authorization`.
- Preserved editor source: `0482e3a5830d335fd7235ebc87550c7c49f7546a`.
  It is newer than the baseline and was not checked out, reset or modified.
- No GitHub push, production branch merge, deployment, migration, secret change,
  auth-provider change, store build, purchase or real-user operation.

These are review patches, not permission to publish an old branch wholesale.
Applying them to a later candidate must preserve and retest newer intended work.

## Before / after

Before: hill-verification sessions, statistics and hills could be read, and
sessions approved/rejected, without a server-side administrator check.
Mountain-verification run/batch/history endpoints had the same omission.
CORS, throttling and a frontend password comparison were not authorization.
Ordinary signed-in writes could reach the global erasure-ledger middleware
before encountering a router-local check.

After:

1. The existing trusted `requireAdminKey` mechanism protects both verification
   namespaces before Clerk and erasure-ledger middleware. Each verification
   router also guards its own handlers for defense in depth/alternative mounts.
2. Missing/blank server configuration returns 503; absent/wrong credentials
   return 401. Neither causes handler reads, writes or provider calls.
3. Existing raw and UTF-8/base64 key headers and the existing legacy server
   variable remain supported. No Clerk user is promoted or invented. A valid
   admin here means possession of the existing trusted administrator credential;
   ordinary Clerk authentication alone is insufficient.
4. Shared key comparison uses equal-length SHA-256 digests and constant-time
   comparison. Malformed base64 is rejected.
5. The website no longer compiles a password or fallback into AdminGuard.
   A no-data `/api/admin/access` response must explicitly verify the key.
   Verification requests attach the established encoded header, including
   approve/reject and mountain run/history/batch.
6. Stored browser keys are reverified; a rejected key is cleared. sessionStorage
   remains tab-local convenience, never the authority.

Protected domain operations: GET sessions/stats/hills; POST approve/reject;
POST mountain test/batch; GET mountain results. The access challenge is also
protected. Namespace comparison accounts for case and decoded-path variants.

## Verified checks

- 58 tests in five files: new real-router HTTP authorization tests, actual
  app.ts upstream-stack tests, website transport/verification tests, existing
  VX administrator tests and requireAuth-mode tests.
- 48 further tests in four files: membership access/policy, expedition admin
  integration and artwork promotion. External services/database boundaries
  are mocked; fixtures do not represent real users.
- Guest, ordinary authenticated-user simulation, wrong key, missing/blank
  configuration, valid key, encoded key, legacy variable, case variants,
  malformed headers and false HTML/JSON success responses checked.
- Unauthorized requests assert zero database select/update/insert calls;
  actual app middleware tests assert no Clerk/downstream execution.
- Valid admin reads and approve/reject mutate only an in-memory fixture.
- API and landing TypeScript checks passed.
- API bundle and website production compilation passed locally.
  Vite emitted its existing large-chunk warning; not treated as a failed build.
- Whitespace checks passed.

Reproduce from this worktree:

    cd artifacts/api-server
    pnpm exec vitest run src/__tests__/verificationAdminAuthorization.test.ts src/__tests__/verificationAdminClient.test.ts src/__tests__/verificationAdminUpstream.test.ts src/__tests__/vxAdmin.test.ts src/__tests__/requireAuthMode.test.ts --maxWorkers=2
    pnpm exec vitest run src/__tests__/membershipAccess.test.ts src/__tests__/membershipPolicy.test.ts src/__tests__/expeditionAdmin.integration.test.ts src/__tests__/artworkPromotion.test.ts --maxWorkers=2
    pnpm run typecheck

## Adjacent administrator operations reviewed

- VX review/recalculation: existing per-operation `requireAdminKey`.
- Expedition authoring: existing namespace-level guard.
- Route review: existing development-only/shared-key guards.
- Activity review: existing namespace-level shared-key guard.
- Artwork mutations/review/promotion: existing server guards.
- Atlas mutations and GitHub status/queue/publish: existing server guards.
  Atlas brands, asset types, status and image reads remain public in the
  baseline. Whether all returned metadata should be public needs a separate
  content/privacy decision; this patch does not silently redesign that API.
- Reddit verification endpoint uses its separate server-only test-key check;
  not exercised against a provider.

This was a bounded review of privileged families, not certification of every
application route or infrastructure ingress setting.

## Remaining release gates

- Shared keys authorize their holder, not an individual named administrator;
  this preserves the existing mechanism, not a new role-management system.
- Owner verifies the real configured key through the updated interface after
  any approved rollout. No real key was read or used in tests.
- Browser/sessionStorage still relies on site/XSS security; no secret is now
  baked into this UI, but entered keys remain sensitive.
- API and website must ship together to preserve legitimate admin UI access.
  No currently running API is claimed fixed by this review.
- Actual deployment identity, live access denial and authorized-owner checks
  must be verified after an independently approved deployment.
- No physical-device, production, or full browser UI test was performed here.
