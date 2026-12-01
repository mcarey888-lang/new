# Firebase journey handoff repair

## Source and scope

Original clean editor: `b08bc4c3fcd0f80faf7d427225c94dc47f21c3ce`.
The private review package records its exact tree, resulting commit/tree,
before/after bytes, unified diff and every payload hash/length.

This is mobile source preparation, not a build, deployment or provider test.
Build102 remains unchanged. No accounts, receipts, live analytics or provider
records were used. No dependencies, full workspace lockfile, native dependency
overlay, signing, version, billing, product gates, onboarding UI or preview
concepts were changed. Server payment/advertising code remains unchanged.

## Demonstrated defects and corrections

### Successful authentication

The original two-case reproduction executed real privacy, analytics and local
deduplication modules with synthetic native/storage boundaries. A successful
sign-up logged immediately before the owner transition was dropped: zero SDK
event calls. Generic event-generation fencing was working as designed, but the
successful-auth action needed an explicit session-bound handoff.

Email, Google, Android Apple fallback and native iOS Apple now capture an
in-memory usage permission before finalize/setActive. Only successful activation
completes that action. AuthBridge supplies the actual resolved SDK session
locally. Its exact matching session can cross at most one owner/session
transition; no consent revision change, unrelated account, switch away/back,
missing session or subsequent opt-in can authorize it. The completion is one-use
and waits at most five seconds for the matching bridge. It is never persisted,
backdated or automatically retried. The generic event owner fence remains.

Another executed reproduction showed native Apple activation unmounting its
screen before the awaited activation returned also lost its usage event.
Successful activation now completes the consent/session-bound usage handoff
independently of the UI's mounted-state guard. UI callbacks and error/recovery
remain guarded. No authentication/provider behavior was replaced.

Existing Google/Apple new-account versus returning-login classification is
preserved. Event method remains one of email/email_mfa/google/apple. Session and
owner values are local matching inputs, never analytics parameters.

### SDK handoff and deduplication

The original failed SDK event call was swallowed by the best-effort logger, then
incorrectly persisted as a successful deduplication marker. A fresh eligible
attempt therefore did not reach the SDK.

The new explicit handoff result is true only after the SDK promise resolves.
Deduplication requires that exact result and the original still-current usage
permission. Blocked, failed, withdrawn or switched-owner operations do not write
success. The existing void logger interface remains for ordinary callers.
There is no automatic replay or event journal.

Purchase milestones are deduplicated separately so retrying a failed sibling
does not resend its already-resolved sibling. These are local SDK-handoff
markers, NOT proof of server receipt, provider-side deduplication or exactly-once
delivery. A request already accepted by native/provider cannot be recalled.
Persistence failure after SDK acceptance can leave a future fresh action
uncertain. Older incorrectly written markers are not removed or backfilled.

### Test purchases versus paid acquisition

Successful SDK purchase actions now inspect the entitlement's explicit sandbox
flag:

| Evidence | Usage action |
| --- | --- |
| Sandbox, normal purchase | `test_purchase_completed` |
| Sandbox, trial | `test_trial_started` |
| Environment missing | `purchase_environment_unverified` |
| Explicit production, trial | `trial_started` |
| Explicit production, non-trial | `subscription_purchase_completed`, `purchase_completed` |

The bounded `environment` property is sandbox/production/unverified. Existing
bounded tier is Explore/Expeditions/Pro. No product identifier, amount, receipt,
email, route, location, fitness or coaching value is added to outgoing payloads.
Access-confirmed and upgrade actions carry the same environment and are not
first-payment counts.

Entitlement updates, restores, account fencing and ordinary subscription access
are unchanged. Executed provider-hook cases retain sandbox normal/trial access,
while restore/cancel do not invoke purchase-success reporting. Background renewal
or restored-access listeners do not call this purchase-success callback.

No client event proves a genuine first payer, including production completion.
The unchanged server paths require authenticated validated production Play
receipts, positive payment, product/app/owner matching, eligible initial payment
or genuine charged trial conversion, consent/provenance and duplicate protection.
They reject sandbox, ordinary renewal, trial start and invalid/complimentary
payment evidence. Advertising source locks and senders remain OFF.
Firebase's own automatic store events, if present, are also not unique
first-paying-subscriber evidence; this patch does not certify their test labels.

### Screen counts and shared navigation

Build102's owner-supplied aggregate 19 screen_view and seven local resolutions
do NOT establish duplicate named dispatch. The installed RNFirebase Android
Gradle logic defaults Activity-level automatic screen reporting to true, and
firebase.json did not override it. That permits an additional native screen
producer alongside the named React Native route producer.

An Android-only config plugin now writes one application metadata override:
`google_analytics_automatic_screen_reporting_enabled=false`, including the
manifest merger replacement attribute. Other metadata and all iOS configuration
are preserved. This removes that second producer in the next native candidate;
it does not prove how many of the nineteen events it produced. Automatic
first_open/session_start are not replaced with manual events.

The existing manual focus hook is unchanged. No duplicate wrapper/child hook
was found and no speculative global suppression was added.

| Visible destination in Expedition shell | Actual target | Expected manual name |
| --- | --- | --- |
| Basecamp with an active expedition | `/(expedition)/base-camp` | `expedition_base_camp` |
| Explore | `/(tabs)/explore` | `explore` |
| Expeditions | `/(expedition)/mountains` | `virtual_tab` |
| You | `/(expedition)/profile` | `expedition_profile` |

`virtual_tab` is retained for report compatibility. With no active expedition,
Home also targets Mountains, not Basecamp. Training-shell Expeditions shares the
same component/name. Source wrapper checks establish one hook owner.

The shared-navigation regression executes the installed Expo Router
useFocusEffect implementation and existing analytics hook over real target
mapping/source names. Navigation objects, AppState and native SDK are synthetic;
full native navigator/UI execution is NOT claimed. It covers repeat focus
notifications, kept-mounted shared destinations, redraw, revisit and foreground
resume. The expected six named calls are Basecamp, Explore, virtual_tab,
expedition_profile, Explore revisit, Explore foreground resume.

## Executed verification

No browser, provider or device tests were performed. SDK/storage/auth and
navigation boundaries are synthetic. No network event was sent.

1. Before runtime edits: measurementHandoff, 2 cases, **2 expected failures**
   demonstrated auth transition loss and false dedup success.
2. Initial focused set: **169 cases across 12 files; 156 passed, 13 failed**.
   Failures were stale historical byte-preservation expectations (3) and
   incomplete existing subscription-harness alias mocks (10).
3. Retried only those two files after harness updates: **16 passed, 10 failed**,
   with six unhandled harness `__DEV__` errors. Fixed the absent native global
   and compared build config preservation against this repair's actual baseline,
   not the older Apple repair's superseded EAS configuration.
4. Those two files then **26 passed**, zero failures.
5. Three additional auth boundary cases plus strengthened access assertions:
   measurementHandoff and subscriptionCompletion, **31 passed**.
6. Native Apple unmount reproduction: **1 expected failure**, 16 skipped.
   After correction, the changed Apple component suite **17 passed**.

Final coverage: **173 distinct passing cases across the 12 files**, assembled
from these scoped runs, not one invented final full-suite run. Unchanged passing
files were not rerun. The private validation receipt lists the exact commands,
counts, limitations and intermediate failures.

Mobile `tsc --noEmit` and `git diff --check` passed after the final runtime edit.
The plugin's Android manifest transformation/idempotence and installed SDK
default were executed/inspected without generating or compiling a native app.
The actual next merged manifest and APK remain device/build gates.

## Phone checklist for the next internal Android candidate

1. Review the delta first. A replacement native binary is needed to evaluate
   the Android metadata change. Do not treat build102 or an Expo Go/web preview
   as this candidate. Confirm its build number/source receipt and the merged
   manifest override. No build number is reserved by this repair.
2. Confirm all AppsFlyer/Reddit/ChatGPT release locks and sharing remain OFF.
   Usage analytics is separately optional; Google's advertising consent remains
   denied. Do not enable partner sharing or advertising identifiers.
3. Decline usage analytics. Navigate normally: no manual SDK screen/event calls
   should dispatch. Internal local diagnostics may still show attempted/blocked
   operations; they are process-local and are not transmitted.
4. Grant usage analytics. No earlier view/auth/purchase should be replayed.
   Leave/re-enter the destination to make a fresh eligible visit.
5. With an existing retained login/grant, cold reopen without signing out.
   Record UTC times and counter deltas. Visit Basecamp, Explore, Expeditions,
   You, Explore again; redraw without navigation, then background/foreground.
   Check the bounded names above. Redraw and repeat focus notifications should
   not add a visit; actual foreground return may add one.
6. Use designated owner-controlled test accounts for email/Google signup versus
   returning login. Capture consent before activation; verify sign_up versus
   login after successful activation, no event on cancellation/failure, and no
   old-account action adopting a new account's permission. Do not put identifiers
   or raw native logs in the review response.
7. Withdraw while offline and relaunch/switch accounts. No fresh usage dispatch
   should occur until a later explicit grant; that grant must not replay earlier
   events. Already accepted native/provider requests cannot be recalled.
8. **Before ANY purchase**: verify the exact purchasing Google account is a
   configured Google Play license tester, install from the intended Internal
   track, and require checkout to explicitly show a test payment method/test
   card. Internal-track membership alone is insufficient. If checkout shows a
   real charge or wrong account, STOP. No purchase is needed for screen testing.
9. Only then test a sandbox purchase/trial/cancellation/restore. Access should
   work normally; test_purchase_completed/test_trial_started are usage actions,
   never genuine first-paid counts. Restore/cancel must not report new purchase
   success. Do not use accelerated test renewals as production acquisition proof.
10. Compare intended Android Firebase stream receipt with UTC/counter deltas and,
    if needed, locally sanitized native collection/upload diagnostics. SDK
    resolution is not receipt. Do not infer ownership, unique users, duplicate
    events or causation from aggregate realtime figures or reporting delay.

Production receipt delivery, delayed real trial conversion, native merged-manifest
and queue behavior, provider receipt/routing, and real-device navigation/auth
acceptance remain unverified here. The unchanged advertising locks stay closed.
