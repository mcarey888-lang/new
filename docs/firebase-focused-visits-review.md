# Firebase focused visits and saved-consent startup review

## Source and scope

Original baseline: `78661e9147c150ea4bbcbdfb0cfc4003bb3ebda5`.
This already contains the owner's unrelated preview change, checkpointed before
this repair began. Its file bytes are preserved; no preview was replaced.
The final result commit/tree and exact changed-file hashes are in the private
export's IDENTITY.json and CHANGED-FILES.json.

Build100 tests at 11:08 and 11:15 UK, 29 November2026, remain unconfirmed.
Earlier aggregate first_open/session_start/sign_in events are not attributed to
the owner. This repair does not infer a GA-property link or a device receipt.

## Demonstrated source boundaries and changes

- The old hook used a mount-only effect. Kept-mounted tabs did not report
  returning focus. It now uses Expo Router's existing useFocusEffect and a stable
  callback, with an AppState listener only while focused. One attempt is made
  per foreground focus interval. Duplicate active notifications and ordinary
  redraws do not create visits. Background/blur/unmount invalidate pending
  screen work. Foreground resume is defined as a new visit.
- Previously the event caller checked permission before saved consent had
  loaded. A legitimate saved grant could miss a cold-start mount. An event
  may now await only the original persisted choice and only if its permission
  generation is unchanged. Absent/denied/malformed/read-failed consent drops
  the event. A new opt-in never retries a past visit or replays past actions.
  No event journal, backdating or offline event-replay queue was added.
- AuthBridge adds an analytics-only layout effect. Observed sign-out/account
  changes invalidate old permission tickets before passive focused-screen
  effects. Account IDs stay process-local; no user ID is sent to Firebase.
  Anonymous SDK instance reset and consent configuration are serialized.
  A failed account reset remains required on the next eligible setup attempt.
  Existing auth token installation, routing and authentication behavior are
  unchanged.
- Usage consent remains the existing DEVICE choice, including signed-out use.
  Account switching does not automatically grant either advertising purpose,
  nor does it widen a usage choice. New eligible actions after a switch may
  use that saved device usage choice; old asynchronous actions may not.
- Every event awaits current queued native configuration/reset, not just an
  old successful initialization promise. Transient setup/acquisition failures
  can be retried on a NEW eligible action. The original failed action is not
  retried. Concurrent callers share native module acquisition, never payloads.
- The previous snake_case Firebase consent repair remains intact:
  analytics_storage is opt-in, and ad_storage/ad_user_data/ad_personalization
  remain false. Web/ExpoGo still never load the missing native SDK.

## Diagnostics and delivery limits

lib/usageDiagnostics.ts exposes a small process-local copy of status/counters.
It stores no event names/parameters, owner IDs, device IDs, credentials, routes,
locations or raw errors. Fixed warning codes are consent_read_failed,
native_setup_failed, event_failed and screen_failed. A successful native setup
is not server receipt. A resolved SDK call is counted as handed-to-SDK only.
Counters are neither unique users nor conversions and are not uploaded.

No automatic retry is made after an event handoff/rejection: the provider may
already have accepted it. New visits are independent observations, not retries.
An SDK call already invoked, or an event already received/queued internally by
the native SDK/provider, cannot be recalled by JavaScript cancellation. Withdrawal
blocks subsequent app calls, serializes native disable/reset, and invalidates
pending app work. It is not a guarantee of remote erasure or cancellation of
requests already in flight. Native/provider transport and erasure remain device/
provider validation gates; mocks cannot establish either.

Uninstrumented routes have not gained fabricated screen events. Existing
membership_options_viewed/paywall_viewed mount milestones are unchanged and
must not be treated as per-focus unique-user counters. SDK automatic events
(first_open/session_start/native screens) are separate from explicit app screen
views and Google Play download counts.

## Executed synthetic evidence

Command:

    pnpm --filter @workspace/summit-ready exec vitest run utils/firebaseVisits.test.ts utils/privacyRuntime.test.ts utils/firebaseConsentContract.test.ts --maxWorkers=2

56 checks passed in three files: 26 new visit/startup cases, 24 existing
privacy-runtime cases, six installed-SDK consent contract cases.
The new tests mount the actual app hook in React test renderer with a synthetic
navigation-focus boundary, mocked AppState/storage/SDK, and fetch forbidden.
They do NOT drive an actual Android navigator or SDK.

Coverage includes focused revisits, no-redraw duplicates, background mounted
screens, active/resume notifications, blur/unmount/startup cancellation, saved
Android/iOS consent, absent/denied/malformed choice, new grant with no replay,
save/withdrawal, withdrawn restart, unresolved auth/sign-out/account changes,
pending and failed account reset, transient setup failure and uncertain dispatch.
Diagnostics tests inject a synthetic secret-shaped marker and verify it is not
logged. No actual secret or provider request is used.

The existing consent-contract tests execute the installed RNFirebase25.1.0 JS
setConsent method, with an explicitly source-derived Android Bundle model.
They are not executed Java, native consent or GA receipt tests. Their historical
before-case evidence requires original Git history.

Type checking passed:

    pnpm exec tsc -b lib/membership lib/api-client-react
    pnpm --filter @workspace/summit-ready exec tsc --noEmit

git diff --check passed. Retained receipts include the executed output. Earlier
development iterations are not counted as extra passing checks. One additional
race exposed the need to share concurrent module acquisition; the final retained
run covers it. React test renderer has an existing deprecation warning.

## Preserved boundaries

No dependency, workspace lock, app/EAS/Firebase client configuration, subscription,
purchase, Apple sign-in, photo permission, onboarding, preview or backend source
was changed. The only root-layout change is the usage owner-boundary effect and
imports. All three advertising source locks remain hard-false. No provider,
budget, campaign, consent default or remote setting was changed.

No live analytics, customer-record access, purchase, deployment, native generation,
cloud build, store upload, OTA or public release was performed. The reviewed
native dependency overlay is still separate from the editor; a later build must
retain it, not replace the full workspace lock with a reduced export.

## Repeatable Android phone check AFTER review and a separately approved build

1. Do NOT retest this change in Android100: that frozen binary predates it.
   Record the actual new version/code, EAS job ID, exact result commit and native
   overlay hash before installing. Record upload/processing separately. No new
   code/job is selected or reserved by this source repair.
2. Keep Reddit/ChatGPT choices and all partner sharing OFF. No purchase, trial,
   subscription cancellation, restore or campaign change is required.
3. Begin with usage analytics declined. Open You, pricing and other tabs;
   normal use must work. Explicit app screen/milestone events must not be sent.
4. Enable usage only and Save; wait for the saved confirmation. Do not expect
   earlier navigation to appear or a stationary page to emit another visit.
5. Leave and freshly open the existing plan-comparison screen:
   expected explicit event `screen_view`, `screen_name=subscription`,
   `screen_class=subscription`. This does not select a plan or start checkout.
   Returning to the profile reports `account` in Training, or
   `expedition_profile` in the Expedition shell. Repeat the same sequence twice
   without restarting. Each fresh foreground focus counts once, including
   previously mounted tabs. A redraw, repeated tap on the selected tab or
   waiting on the same visible page must not add a visit.
6. Background the app, then resume on the same screen: one fresh foreground
   visit is expected. A background mounted screen must not report. A modal
   obscuring a screen should blur it and prevent it reporting until return.
7. With usage still saved, fully close/reopen. The current focused screen may
   wait for the original saved grant and native setup, then report once.
   Do not expect a manual first_open or prior visit replay. Quickly navigating
   away during setup must cancel the no-longer-focused screen's pending report.
8. Withdraw usage, including offline; later navigation must stop explicit app
   events. Relaunch and confirm the saved decline. A new opt-in is not permission
   to replay anything from the declined interval.
9. Sign out/switch between already-authorized test identities if available;
   no old pending action should acquire the next account's permission. Do not
   create customer accounts for this test. Usage is the documented device
   choice; the separately scoped advertising choices remain OFF.
10. Verify the selected Firebase Android stream/project is actually linked to
    the intended GA property. Check sanitized owner-device SDK/DebugView evidence
    where separately authorized; aggregate realtime alone cannot identify the
    owner. Include time, actual build code, explicit bounded screen_name and
    counts/delays only, never app-instance IDs/tokens/customer/location content.
    Source tests do not prove this step passed.

If expected events remain absent, record fixed warning codes, actual code/job,
usage-save result and stream/link/filter/reporting-delay checks. Do not enable
advertising, change subscriptions or attribute old aggregate events to the owner.
