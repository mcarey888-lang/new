# Firebase retained-session startup review

## Outcome

No retained-session delivery defect was reproduced at the application JavaScript
boundary. This change adds test coverage and evidence, not a Firebase delivery
fix. No runtime, iOS, Android build, dependency, consent, authentication, billing,
advertising or provider configuration was changed.

The owner reported build102 at 17:19 GMT on 2026-11-29: 12 focus intervals,
14 attempts/invocations/resolutions, zero pending/blocked/failed operations.
Later realtime showed two screen views and other aggregate activity. The owner
also observed activity appearing after sign-out/sign-in. These are owner-reported
observations, not events correlated independently by this investigation. Neither
the counts nor the timing establish the upload time, account identity, unique
people, completeness of receipt or cause of the delay.

## Executed boundary

The new test loader extracts the current function declarations from the original
source with TypeScript, compiles them without changing their bodies, and renders
them with real React hooks/test renderer:

- `RootApp`, including its actual provider order;
- `AuthBridge`;
- `ClerkLoadedOrTimeout`;
- `NativeServicesGate`;
- `PrivacyChoices`, including its startup initialization effect.

The actual current analytics, privacy, native-availability and local diagnostic
modules execute. The loader does not import the entire root module: top-level
production setup and unrelated imports are deliberately excluded.

Explicit substitutes:

- Clerk's auth context, account restoration and token refresh;
- navigator focus and tab contents (kept-mounted synthetic screens);
- React Native AppState and native Firebase methods;
- AsyncStorage, timers, fonts/splash, loading assets and native UI;
- unrelated app/subscription/offline providers, outbox/map work and advertising
  gates (pass-through/no-op).

This is stronger startup composition coverage than calling the analytics helpers
alone, but is NOT actual Clerk restoration, a native navigator, Android, iOS,
native Firebase execution, network transport, GA ingestion or provider testing.
Every case asserts no fetch traffic and denied Google advertising consent in
every Firebase consent call. Advertising gates themselves are not exercised here;
their original source locks are preserved and included by hash in the export.

## Source findings

Paths below are relative to `artifacts/summit-ready/`.

| Concern | Evidence |
|---|---|
| Saved consent restoration | `lib/privacy.ts:100-117` reads the stored choice and queues native configuration. `components/PrivacyChoices.tsx:25-27` starts it even when that component subsequently returns no visible panel. |
| Retained account startup | `app/_layout.tsx:63-86` binds Clerk's current owner. `lib/privacy.ts:41-44` makes the first resolved binding without an account reset. |
| Native initialization | `lib/privacy.ts:69-92` disables collection, applies saved analytics consent with all ad purposes denied, then enables collection when permitted. |
| Screen setup/dispatch | `lib/analytics.ts:125-152` checks the original consent generation and current focus before SDK invocation. SDK completion is not provider receipt. |
| Readiness/error handling | `lib/privacy.ts:107-130` awaits initialization plus queued consent/reset operations. Failed setup may be retried by a new action, not by replay. |
| Stable authentication refresh | `AuthBridge` depends on the resolved owner, not token value/getter identity. Changing only the getter or redrawing does not invoke a new owner reset or duplicate a visit. |
| Actual account transition | `lib/privacy.ts:46-54` advances the generation and queues a mandatory anonymous-instance reset. `69-92` serializes reset and consent before later dispatch. |
| Root readiness event | `app/_layout.tsx:160-167` schedules `app_ready` after mounting, not once per unique account/install. Auth-related subtree remounting can produce another root-readiness event. |

### Why resets can affect pending work

There are different meanings of "pending":

1. Before native invocation: generation/focus checks deliberately drop old work
   during account or consent changes. It must not acquire the new account's
   permission or be replayed after the transition.
2. Already invoked but the JavaScript promise is pending: an account reset does
   not recall that call. The new case holds a screen promise through sign-out and
   proves there is no automatic redispatch. It cannot prove native queue fate.
3. SDK promise resolved but not uploaded: resolution does not acknowledge GA.
   The installed RNFirebase Android wrapper's
   `UniversalFirebaseAnalyticsModule.java:39-44` calls Firebase `logEvent` inside
   a Task then returns null. Its reset at `101-106` calls Firebase
   `resetAnalyticsData` inside a Task then returns null. Neither returns a server
   receipt, pending-upload inventory, queue-preservation proof or upload flush.
   The installed JS `lib/namespaced.ts:263-265` simply forwards reset to native.

A reset could change anonymous-instance/session state and locally queued data.
This review does not execute the Google SDK's internal queue or demonstrate that
any particular build102 event was lost, flushed or delivered by resetting.
Do not add a reset as an upload workaround.

### Normal refresh versus unresolved authentication

Same-user, still-loaded token-getter replacement/redraw causes no reset in the
executed application components.

A separate deliberately forced `isLoaded=false` after initial binding does cause
privacy fencing/reset, then another reset when the same owner resolves. Collection
is not re-enabled while that bound owner is unresolved; it resumes for fresh work
after restoration. This is the existing fail-closed behavior, not evidence that
Clerk actually toggles `isLoaded` during normal token refresh. Removing this fence
would weaken isolation without evidence and was not done.

## Executed tests

`utils/firebaseStartup.test.ts` contains 16 distinct executed passing cases:

1. Retained login + saved consent; navigation and background/foreground.
2. Delayed consent read while retained authentication restores.
3. Authentication restores after consent has already loaded.
4. Same-user getter refresh and redraw: no reset/repeated screen.
5. Cold JS restart with the same retained login/grant: no account reset.
6. Forced unresolved authentication: fail-closed, then fresh work resumes.
7. Sign-out/sign-in comparison: resets occur, but were not needed at startup.
8. Delayed native setup: one current screen, no redraw resend.
9. Background/blur during setup: drop stale startup, send only focused resume.
10. Account transition during setup: do not reassign old pending work.
11. Native invocation pending during reset: no recall claim or duplicate retry.
12. Saved denial: no screen/event dispatch.
13. New consent: no replay of earlier screen or app_ready.
14. Withdrawal survives navigation, account transitions and cold JS restart.
15. Setup rejection: failure classified; fresh visit can retry.
16. Mandatory account reset rejection: no new-account screen until successful retry.

Execution receipts:

- Initial 12 cases: `pnpm --filter @workspace/summit-ready exec vitest run utils/firebaseStartup.test.ts --maxWorkers=2`
  — 12 passed, 0 failed; start 17:32:06, duration 3.32s.
- Four newly added boundary cases only:
  `pnpm --filter @workspace/summit-ready exec vitest run utils/firebaseStartup.test.ts -t 'cold restarts with the same|forced unresolved auth|blurred during setup|failed mandatory reset' --maxWorkers=2`
  — 4 passed, 12 skipped, 0 failed; start 17:32:52, duration 1.69s.
- Mobile TypeScript: `pnpm --filter @workspace/summit-ready exec tsc --noEmit`
  — exit 0.

The two test runs cover all 16 distinct cases. The initial 12 were not needlessly
rerun after adding the four cases. No test failures were observed. Older passing
suites were not rerun. No build or live event was sent.

## Precisely unresolved native evidence

Use existing build102 if its installed identity/source can be confirmed. This
test-only candidate does not need a replacement binary to evaluate runtime
behavior, because runtime bytes are unchanged.

For a controlled owner/device investigation, retain only bounded technical
evidence; do not share identifiers, raw account/route data or unfiltered logs:

1. Confirm the installed version/code and that this is the internal diagnostic
   binary. Source comparisons here do not independently inspect build102.
2. Cold launch with a retained login and the already-saved Firebase usage grant.
   Do not sign out, reset app data or toggle consent to force delivery.
3. Record UTC times and local before/after counters; visit the existing bounded
   screen categories, revisit a tab, then background/foreground once.
4. Inspect owner-device native Firebase technical logs locally: was analytics
   storage granted, collection enabled, each screen accepted by native, and was
   upload deferred, rejected, retried or acknowledged? Local JS resolution alone
   cannot answer this. Never upload unredacted diagnostic logs.
5. Confirm the intended Android Firebase app/stream is linked to the viewed GA
   property using configuration metadata, not matching display names alone.
6. Record when the same aggregate screen categories become visible. Allow for
   observed delivery/report latency; no fixed realtime arrival guarantee is
   established by these tests.
7. Only as a separate comparison, sign out/in and repeat the bounded sequence.
   Distinguish reset time, new native dispatch, upload and reporting visibility.
   A before/after coincidence is not proof that sign-in enabled collection.

Native logs establishing that collection remains disabled after a retained-login
startup, or actual source-owned account state changes causing unexpected resets,
would demonstrate a narrower defect to repair. Native acceptance plus delayed
upload/reporting would instead locate the gap beyond these JavaScript gates.

## Preservation

Only the test, test-only source loader and this review document are changed.
No runtime repair is claimed. Existing source identity, runtime hashes, private
export exclusions and unchanged advertising/build configuration hashes accompany
the review archive. No native overlay, lockfile, mobile design, onboarding,
subscription behavior, iOS setting or production state was modified.
