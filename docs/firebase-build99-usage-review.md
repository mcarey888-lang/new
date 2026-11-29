# Firebase build99 usage analytics: review candidate

## Original editor and preservation

Original editor: `fab617d2e2d6fabae2554e9f4257d668cf19d68a`.
The review export records the resulting commit/tree and exact before/after hashes.
No other implementation task was active at the initial check.

The existing unrelated dirty generated preview registry was left untouched:
`artifacts/mockup-sandbox/src/.generated/mockup-components.ts`, SHA-256
`c9f3238799c0b7406a0118f472103801e0092cad633db5e46472aada514052b0`.

Today's iOS Apple sign-in/photo candidate
`31dfb6b85701cd6502a6bb2f1dd81f2a8e8a1fea` remains in the original history.
Its Apple components, auth screens and iOS configuration are not changed by
this update. The existing onboarding design and both previews are preserved.

## Owner observation, not a diagnosed device trace

The owner reported enabling usage analytics at23:26 GMT on28November2026,
saving, visiting pricing, retaining the choice across navigation/sign-out/sign-in,
then fully closing/reopening build99 online and holding pricing for one minute.
GA realtime for property539385512 / account395234761 showed no users/events
at23:30 and23:34. This is absence of receipt evidence, not proof of one cause.

No customer/event records, provider credentials or live analytics were accessed
or transmitted for this investigation. Official public documentation and local
source/SDK files were inspected.

## Build99 identity and destination evidence

The retained original-history native source reference is
`de508f6a051494dacb7a55cf89426bbb2c285bce`, parent
`68d2fc00fd253ae8e099cee7789f20e0eb093332`.
The prior source-preservation receipt identifies owner-reported Android build99:
`6e060368-d92d-4d6e-b684-94543795da85`.

That receipt records the four native-overlay files matching the previously
verified complete source package. It is not an inspection of the installed
APK/AAB. No build was polled, started, downloaded or uploaded in this turn.

Build99's retained source and the original current editor have byte-identical
Firebase client configuration, native-availability guard, privacy runtime and
analytics adapter. Selected public configuration:

- Android package: `uk.summitready.app`
- Firebase project ID: `summit-ready`
- Firebase project number: `425086594731`
- Firebase Android app ID: `1:425086594731:android:cd083997c9f1505cb151ee`
- RNFirebase app/analytics dependency resolved in the retained lock to25.1.0.
- Native default collection and default analytics storage are false.
- Google ad-ID/SSAID collection and advertising-storage/data/personalization
  defaults remain false.
- Permanent analytics deactivation is not configured in firebase.json.

The GA account/property/Android-stream relationship is not stored in these
client files. Matching names do not verify the link to539385512. That requires
read-only Firebase/GA administration metadata or device evidence. Neither the
actual binary's embedded Firebase resources nor its network receipt was
independently verified here.

## Demonstrated defects and fixes

### 1. Saved usage grant did not supply the native SDK's consent key

The application used `analyticsStorage`, `adStorage`, `adUserData`,
`adPersonalization`. RNFirebase25.1.0's installed JavaScript setConsent method
validates their boolean values but forwards their names unchanged.

Its Android UniversalFirebaseAnalyticsModule reads `analytics_storage`,
`ad_storage`, `ad_user_data`, `ad_personalization` using Bundle.getBoolean.
Absent keys read false. A source-derived native boundary model reproduces the
old payload leaving analytics storage denied despite the JS call resolving.
That explains why storage/save success was not sufficient evidence of native
consent. It is not proof that this was the sole cause of the owner's GA result.

The fix uses the SDK's public ConsentSettings type and exact keys. Only
analytics storage can become true; all advertising purposes stay false.
Default-off native configuration, explicit opt-in, withdrawal/reset, revision
fences, Expo Go/web exclusions and independent partner choices remain in place.

### 2. A transient initialization rejection stayed cached forever

The former initialization function retained a rejected promise. A subsequent
successful privacy save did not clear it, so every later event could still fail
before reaching the SDK. Executing the old function reproduces this; the fix
clears only the failed initialization promise so a later eligible action can
retry configuration. It never retries or replays the failed event.

### 3. Missing save confirmation

Privacy choices already had failure text but no explicit success state.
The panel now shows Saving, a saved permission/withdrawal confirmation, and
an accessible error/retry state. Success appears only after the save resolves.
Duplicate saves are fenced, switches are disabled while saving/loading,
editing clears stale success, and account switching suppresses a former
account's late confirmation. Saved permission is explicitly not Firebase receipt.
Errors do not claim that a failed native operation proved SDK shutdown or
successful delivery: app-event gating is fail-closed, but native delivery status
is explicitly unconfirmed until device evidence exists.

## Pricing event path

The existing three-tier page is `app/subscription.tsx`:
`useScreenView("subscription")` and `membership_options_viewed` on mount.
The paid page is `app/paywall.tsx`:
`useScreenView("paywall")` and `paywall_viewed` on mount.
There is no missing pricing-event call at these entry points and no new event
was added merely to make a dashboard appear active.

The actual existing mount callbacks were executed with the current analytics
adapter and synthetic SDK boundaries. Events before consent are dropped.
After opt-in, a NEW visit reaches the mock SDK with the corrected grant.
Waiting on an already mounted pricing page does not replay its earlier view.
Firebase calls resolving in these tests do not mean an event was uploaded.

SDK first_open is not a store download counter. This patch does not manually
emit Firebase's reserved first_open, synthesize historical first opens,
backdate views or turn late consent into complete acquisition coverage.

## Executed verification

-38 focused synthetic tests passed in three files:
  firebaseConsentContract, privacyRuntime, measurementChoicesMounted.
- Tests execute the installed SDK's actual JS setConsent method against a
  synthetic bridge; the Android Bundle read is explicitly modeled from source,
  NOT compiled/executed Java or physical Android.
- Old consent payload and rejected-initialization failures were reproduced.
- Grant, decline, withdrawal/regrant, restart restoration, failure recovery,
  no pre-consent replay, pricing callbacks, independent partner purposes,
  Expo Go/native guards, save feedback and stale account-save results covered.
- Every external fetch in these boundaries was mocked; no provider SDK/network
  was initialized. The tests do not access accounts, routes or health data.
- Mobile TypeScript passed after shared membership/api-client declarations.
- git diff --check passed.
- A development web screenshot showed the existing bootstrap/Clerk spinner
  without a JavaScript exception. It did not inspect the signed-in privacy UI,
  Firebase receipt or the installed build99. Mounted component tests verify the
  changed feedback states synthetically.

## Release and device gates

A replacement internal Android binary is needed to test these fixes. Build99
is frozen and unchanged. No OTA update, cloud/native build, upload, store
submission, backend deployment/restart, migration, remote push, provider
setting, campaign or budget change occurred.

All advertising source release locks remain hard-false. No AppsFlyer/Reddit/
ChatGPT partner sharing is activated by this patch or a usage-only grant.
The reviewed complete-workspace native overlay remains separate and unchanged;
the existing preserved native input must accompany a future replacement build.
Do not replace the full lockfile with a smaller exported workspace.

After source review, for an owner-only controlled retry:

1. Verify one replacement build includes this candidate plus the same reviewed
   native overlay; record its actual version/build. Do not reuse99 as evidence.
2. Read-only: verify Firebase project summit-ready is linked to GA property
   539385512 and that its Android data stream matches the app ID above. No keys
   or customer records are needed.
3. Keep both partner choices OFF. Initially decline usage; verify normal app
   use, persistence and no opted-in Firebase collection.
4. Allow usage only, Save, wait for the saved confirmation, then leave pricing
   and visit the three-tier page and paid page again. Do not buy anything.
5. Fully close/reopen, visit pricing again, verify permission restoration.
   Check approved device diagnostics/DebugView or aggregate realtime in the
   correct stream. Record only bounded event names/build/time, not app-instance
   IDs, tokens, account details or location.
6. Withdraw, including offline; reopen and verify no later events are accepted.
   Existing in-flight/provider-received data cannot be recalled.
7. If still absent, obtain sanitized native Firebase errors/network and stream
   metadata. Investigate linkage, SDK initialization, transport and report
   filters/delays separately; do not widen consent or activate advertising.

The owner has not yet executed these replacement-build/device checks.

## References

- Installed @react-native-firebase/analytics25.1.0:
  lib/namespaced.ts, lib/types/analytics.ts and
  android/src/main/java/io/invertase/firebase/analytics/UniversalFirebaseAnalyticsModule.java.
- https://firebase.google.com/docs/analytics/android/configure-data-collection
- https://rnfirebase.io/analytics/usage
