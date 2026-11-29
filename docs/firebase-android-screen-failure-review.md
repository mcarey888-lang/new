# Android explicit screen-event investigation and diagnostic correction

## Status and scope

Baseline: `57224056e1dc521e54e9bb0083e6ecd4591c1c2a`, clean.
This builds on, and does not repeat or revert, the focused-visit repair
`fdde4539b839ba613bbbec3adec502a8486ad2ed`.

Owner reports build101 includes that repair: automatic first_open/session_start
appear in Android realtime but explicit screen_view/screens do not. This is
provided device/report evidence, not an independently inspected binary, logcat
trace or linked per-device GA receipt. Automatic events do not prove the
JavaScript screen path was reached.

**The remaining end-to-end cause is NOT established and receipt is NOT fixed or
certified by this candidate.** Do not rebuild merely on the assumption that this
is another proven transport fix.

## Demonstrated finding and applied correction

The old logScreenView returned silently for native unavailability, missing/
unresolved consent, obsolete visits and changed permission generations.
Its catch reported only screen_failed. Process-local successful handoff counts
were not visible in the Android test panel. This made an absent event
indistinguishable from a never-attempted, blocked or failed one during phone
acceptance. The correction is observability, not speculative payload rewriting.

Added Android-only process-local control-flow counters:

- focus intervals, attempts, pending operations;
- blocked attempts and fixed last-block reason;
- SDK invocation, SDK promise resolution, failures and setup/dispatch stage.

No screen names, event values, account IDs, timestamps, errors or payloads are
retained. Nothing is persisted or sent. Pre-consent blocked-control counters
are local diagnostics, not collected/replayed analytics. They reset on process
death and describe the entire process, not unique people or an account cohort.
No manual first_open, test event, queue, timer or auto-retry was added.

Run local checks in the existing Android Account privacy panel refreshes the
counter snapshot. It does not invoke Firebase or generate a screen event.
The diagnostic panel itself remains absent on iOS; existing iOS screen payload,
gates and dispatch behavior are unchanged.

The existing focus and consent algorithm is unchanged: redraws do not create
visits, background/blur cancels pending visits, original saved consent can
authorize a current startup visit, and a later grant never replays an old visit.
Withdrawal/account generations still fence work before SDK invocation.
An already-invoked native/provider request cannot be recalled.

## SDK evidence and what it excludes

Installed @react-native-firebase/analytics is 25.1.0. Its package exports
dist/module/index.js; the executed contract extracts the shipped release
logScreenView and logEvent methods from dist/module/namespaced.js, the release
validateStruct method, and the installed app validator implementations.

The exact current payload
`{screen_name: "subscription", screen_class: "subscription"}`
invokes the native boundary once with event `screen_view` and those parameters.
The SDK does not reserve/reject screen_view. Invalid arguments reject; native
rejection propagates. Thus a claimed snake_case screen-parameter defect or
unsupported logScreenView method is not supported by this evidence.

The installed Java UniversalFirebaseAnalyticsModule.logEvent calls
FirebaseAnalytics.getInstance(getContext()).logEvent(name, parameters) in a
Task. Resolving that Task does not prove upload or GA receipt.

This test executes shipped JavaScript with __DEV__ false and a captured native
boundary. It does NOT execute Java, the Firebase service, a native navigator,
build101, actual installed dependency versions in that binary, or Google.
The original lifecycle tests use synthetic focus/AppState/storage/native SDK.

## Validation actually run

Initial targeted command:
`pnpm --filter @workspace/summit-ready exec vitest run utils/firebaseVisits.test.ts utils/firebaseScreenSDK.test.ts utils/androidScreenPanel.test.ts --maxWorkers=2`

- lifecycle file: 32 passed (26 existing, 6 new);
- SDK boundary file: 2 failed, 1 passed;
- panel file: 2 failed.

Those four failures were test-harness issues: SDK validator extraction omitted
isNull/isArray/its regular-expression constant; the panel's new alias import
could not resolve under Vitest. Extracted dependencies were completed and the
new app import uses a normal relative path. No transport algorithm was changed
to make these tests pass.

Only the two affected files were rerun:
`pnpm --filter @workspace/summit-ready exec vitest run utils/firebaseScreenSDK.test.ts utils/androidScreenPanel.test.ts --maxWorkers=2`

5 passed. Combined final evidence: **37 passing cases across three files**.
The already-passing lifecycle file was not rerun unnecessarily.
Shared declarations and mobile TypeScript passed:
`pnpm exec tsc -b lib/membership lib/api-client-react`
`pnpm --filter @workspace/summit-ready exec tsc --noEmit`
`git diff --check` passed.

No browser journey is a substitute for this installed Android acceptance test.
No live events, purchases, builds, uploads, provider changes, production changes,
advertising activation, budget changes or remote pushes were performed.

## Smallest remaining validation dependency

Need an approved installed Android diagnostic candidate and its exact binary/
source identity, followed by a sanitized native log trace/linked DebugView
receipt. Existing build101 cannot show counters it does not contain. Do not
infer its missing execution stage from these source tests.

After independent source review and separately authorized build:

1. Record actual version/code, source revision and reviewed native overlay.
   This task selected/reserved no new build code.
2. Keep all Reddit/ChatGPT/AppsFlyer source locks and sharing OFF. Usage only
   may be opted in; decline still permits normal app navigation.
3. In Account, Run local checks and record counters. No event is sent by that
   button. A missing focus interval/attempt on a known instrumented route means
   navigator/app-hook execution must be investigated, not the Firebase payload.
4. Open Subscription (pricing), return to Account and refresh local checks.
   Account navigation adds its own screen attempt; counts are process totals,
   not one-to-one unique-user metrics. The intended pricing screen_name and
   screen_class are both `subscription`.
5. Re-enter pricing and return twice. Fresh foreground focuses count; redraw/
   reselected tab/idle should not. Pending should settle. Failure stage setup
   points to SDK/consent acquisition; dispatch points to SDK call rejection.
   A block reason explains why nothing was invoked. Never send raw error logs
   or user/account/route/location data back.
6. SDK resolved increasing without linked screen_view receipt narrows the
   dependency to native Firebase/transport/destination/reporting observation;
   it is NOT a passing receipt. Obtain sanitized logcat and the correct linked
   Android stream/DebugView evidence using an explicitly approved device-only
   procedure. No debug-provider setting was changed here.
7. Saved usage consent: force-close/relaunch, visit pricing after load; current
   visits are eligible, not a manual/replayed first_open. A new grant while
   stationary must not replay the prior view; leave/re-enter to test.
8. Deny/withdraw, including offline, relaunch and navigate. No subsequent SDK
   invocations may start from that denied work. Already-invoked requests may
   finish. Account switches invalidate old pending work; newly eligible work
   uses the existing device usage choice, not another user's ad permissions.

No purchase, cancellation, restore or subscription-management action is needed.

## Preservation

No initial dirty work existed. Owner previews, previous Apple fixes, onboarding,
subscriptions, Firebase/public client config, native dependency overlay, complete
workspace lockfile and build profiles remain unchanged. All advertising source
locks and Google advertising consent remain false. No iOS-specific source,
permission or configuration changes were made.
