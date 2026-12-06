# Mountain Legacy release-readiness evidence

## Source and preservation

Functional baseline: `dbdad155fe67ff9ec4ea23fae2854e5591fa2678`.
Starting editor: `049dadfdfff35e9a78d1dca04d602a7ac68a9442` (Library metadata only).
Preserved reference: `preserved/before-legacy-readiness-049dadfd`.
Work branch: `feature/mountain-legacy-readiness-dbdad155`.
The review export's `SOURCE-IDENTITY.json` supplies the exact new candidate/tree.

This is verification and regression repair, not another Legacy implementation.
The only application-runtime delta is restoration of the existing explicit
email-display-name privacy warning in Edit profile. Authentication, consent,
subscriptions, GPS processing, Legacy sync/media/rankings and production API
behavior have not been rewritten. No dependencies or native configuration changed.

All other changes are test fixtures/assertions, the deliberate real-storage
integration harness, and this review documentation. No old failing test was
skipped, deleted, or made to pass by changing application behavior to match it.
One unresolved pre-existing product/navigation assertion remains failing.

## Development sign-in: concrete blocker and owner action

Current presence check: `CLERK_DEV_SECRET_KEY` exists; `CLERK_SECRET_KEY` does not.
The development API's existing command privately binds the former to the latter
inside its own child process. That does not create the helper's workspace binding.
The management check reports external Clerk. The approved `signInClerkUser`
helper documents Replit-managed Clerk, requires its fixed expected binding, and
offers no alternate secret-name parameter. Its previous attempt failed before
sign-in. Renaming/copying a key alone is not demonstrated to solve external
Clerk or Expo-host redirect support. No credential value was retrieved.

No authorized signed-in test-browser session has been established. This phase
did not repeat the same failed helper, create Clerk users, mint tickets, bypass
authentication, edit Clerk settings, or run signed-in browser acceptance.

**Smallest owner action:** approve test-browser takeover and sign in to a
designated development-only disposable test account, then return control.
The supported takeover capability is available. Do not share credentials in
chat, use a customer account, or copy a production credential into the helper.
If no such development account/environment exists, the owner must designate one
before authenticated acceptance; no live sign-in changes are needed for this
package. The signed-in journey must then be run with external measurement/AI
traffic intercepted before the first page load.

## Executed results

| Check | Actual result | Limit |
|---|---|---|
| Real private App Storage + HTTP + fresh PostgreSQL | **8 passed** | Synthetic injected principals, not real Clerk sessions |
| Focused native Legacy/onboarding | **99 passed / 6 files** | React Native/storage/network platform adapters simulated |
| Targeted historical-failure harness run | **170 passed / 10 files** | Overlaps the full run; before the final privacy-copy restoration |
| Full server suite | **2,082 passed, 51 skipped / 149 files** | Six pre-existing opt-in suites remain skipped; no new skips |
| Full native `utils components` | **2,497 passed, 1 failed / 218 files** | Remaining saved-route placement contract; no suite-loading errors |
| Final complete workspace typecheck | **passed** | No native compilation |
| `git diff --check` | **passed** | Source formatting check, not acceptance |
| Signed-in browser | **blocked, not rerun** | Approved development session needed |
| Physical iOS / Android / two phones | **not run** | Owner acceptance required |
| Real outdoor GPS / real summit dwell | **not available / not inspected** | Owner-designated recording or safe field test required |

The static Expo preview capture reached the startup spinner only. It is retained
as such, not relabelled a loaded Legacy screen or successful UI acceptance; a
single early capture also cannot establish an indefinite startup hang.
The screenshot tool does not offer request interception. Its logs reported
RevenueCat browser-mode initialization and Clerk's development-key notice;
incidental SDK network traffic was not audited. Do not infer zero vendor
background traffic, customer/payment evidence or advertising delivery from it.

Do not add these counts together: focused runs overlap full runs. Compare exact
receipts, not a claimed total number of distinct tests.

### Commands and receipts

From the workspace root:

```sh
pnpm --filter @workspace/summit-ready exec vitest run mountainLegacy legacyModel onboardingContinuation --maxWorkers=2
pnpm --filter @workspace/api-server exec vitest run --maxWorkers=2
pnpm --filter @workspace/summit-ready exec vitest run utils components --maxWorkers=2
pnpm run typecheck
LEGACY_QA_DEVELOPMENT_ONLY=1 pnpm --filter @workspace/api-server exec vitest run --config vitest.legacy-storage.config.ts
```

Receipts are `readiness-native-focused.log`, `readiness-server-full.log`,
`readiness-native-full.log`, `readiness-typecheck-final.log` and
`readiness-real-storage.log` under `generated-artifacts/mountain-legacy/`.
`readiness-native-triage.log` is the 170-check targeted run. The initial
real-storage receipt is retained as superseded: its sole failure expected
complete provider erasure rather than the correct `accountDeleted` result.
That fixture expectation was corrected, not the erasure runtime.
Run from the preserved original checkout with its Git history, installed
dependencies, PostgreSQL `initdb`/`pg_ctl` and existing authorized private-storage
bindings. This delta ZIP is not a standalone app/build-input or credential bundle.

## What real-storage integration proves

The command starts a fresh private PostgreSQL cluster on an owner-private Unix
socket, with TCP listening disabled. Every database call in this isolated
Express harness targets that cluster, never `DATABASE_URL`, shared customer rows
or the application's controlled-advertising trial row. Minimal existing parent
tables are fixtures; the four Legacy tables/indexes use the reviewed SQL verbatim.

Only synthetic, randomly named `legacy-readiness-*` subjects are accepted by
the injected Clerk adapter. The harness binds to loopback on an ephemeral port.
There is no test authentication route/bypass in the application.

The existing approved App Storage client and actual private bucket are real.
The checks executed reservation/raw upload/complete/read; stable-identity lost
response retry; real Sharp sanitization and absent EXIF; anonymous GCS denial;
cross-owner read/attach denial; reference-protected deletion; quota rejection;
two independent HTTP clients' stale-revision conflict and explicit rebase; and
account erasure of actual final/staging/orphan objects. Other-owner media survived.
Final cleanup removed synthetic object/SQL fixtures and stopped/removed the
private test cluster. Credential-bearing SDK error internals are suppressed
before the test reporter receives them.

Clerk identity deletion and RevenueCat erasure are explicitly mocked. Live
account/media erasure can finish while external-provider retained-record reviews
remain pending. `accountDeleted: true` must not be relabelled universal
`deleted: true`; no actual subscription/customer or provider erasure occurred.

## Offline and two-client evidence

Added execution of the actual native hook across unmount/remount with retained
AsyncStorage bytes: offline outing identity retries once, and an explicit
keep-mine conflict decision plus both archived versions survive a disconnected
relaunch. Existing local/server/keep-both/tombstone/photo/account-change tests
remain. The real server separately rejects stale two-client revisions.

These are complementary integration/unit results, **not** two real phones,
native filesystem persistence, actual OS process eviction or real Clerk ownership
verification. The conflict archive remains device-local and bounded to 50.

## Schema and backfill safety

No schema or data migration was applied to development or production in this
phase. Supported development inspection was table/column metadata only.
`DATABASE_URL` was classified as current managed development, without values.

The fresh-cluster test applied baseline `schema-additions.sql`, inserted a
synthetic existing preference, then applied `completion-schema-additions.sql`
twice. The saved opt-in/name survived; new local choice stayed false, region and
competitive cutoff stayed null, and no verification was backfilled. Script
checks allow only transactional CREATE/ADD operations. The baseline creation
script is one-time, not advertised as idempotent.

The prior completion delta is three preference columns, two tables and two
indexes; first release also needs the two baseline tables/one baseline index
if absent. No startup DDL, automated production migration, existing-activity
rewrite, inferred ownership or historical competitive backfill was added.
Before any later publication, inspect the supported schema preview and stop for
unrelated/destructive operations. Roll back code while retaining private data;
do not DROP photo inventory and orphan media.

## Go/no-go matrix

| Requirement | Evidence state | Release decision |
|---|---|---|
| Owned history, repeats, multi-peak gain/source separation | Focused/server/native regression evidence | Locally supported; signed-in/device checks pending |
| Conflict/offline recovery | Actual-hook simulated relaunch + real HTTP revision checks | Two-device acceptance pending |
| Private photos, quotas, delete/erasure | Real storage/HTTP/isolated SQL passed | Native files, sharing and actual Clerk erasure pending |
| Welsh 3000s / National Three Peaks | Existing reviewed canonical 15 / 3 registry and tests retained | Supported; no timed-challenge claim |
| Route estimates | Fail closed; earlier real Snowdon read returned zero eligible | Unavailable where evidence is absent; no invented estimates |
| GPS rankings and summit checks | Synthetic conservative-rule regressions passed | Real recording and summit dwell **not proven** |
| Coarse Local / Following / Mutual | Existing opt-in/isolation regressions retained | Device/privacy acceptance pending |
| Login, tracking, training, expedition, subscription regression | Broad mocked/local tests | No actual device/provider/purchase claim |
| Full server suite | No failures; 51 pre-existing skips disclosed | Local server check passes, not exhaustive |
| Full native suite | One pre-existing unmodified navigation-contract failure | Not a clean full-suite sign-off |
| Authenticated and accessible iOS/Android UI | No authorized session/device evidence yet | **NO-GO for release** |

**Review package is ready; release acceptance is not complete.** The remaining
independent work genuinely needs an approved development sign-in, owner/device
participation and a decision on the pre-existing Saved hikes/route placement
contract. See the individual failure triage and the concise owner checklist.

No deployment, store build/submission, purchase, campaign/budget change, provider
configuration, secret change, tester ad enrollment or advertising transmission
was performed. Public and controlled advertising source locks remain unchanged
and false. App Storage requests are storage QA, not conversion/provider receipts.
