# Signup clarity — development review

## Boundary

Extends the original SummitReady app, not a replacement onboarding product.
Preserves its six tour pages, photography, mascot, typography, colours,
Elevation Bank explanation, coach safety boundary and membership system.
Previous source is retained in `docs/prototype/onboarding-pre-refinement/`.
Baseline `fa844645` is preserved by `preserve/signup-clarity-before-fa844645`.
No backend, database, native configuration, dependency, subscription product,
provider setting, advertising gate or budget change is part of this release.
Nothing here is delivered to public Play users until a separately approved release.

## Journey and actual differences

1. Existing landing and introduction use **Your mountains. Your next adventure.**
   Supporting copy: **Explore and record your climbs, take on virtual expeditions,
   or train for your next mountain.**
2. The existing tour now explains three purposes in one account: Explore & record,
   Virtual expeditions, Train for a mountain. A virtual objective is explicitly
   not a claim to have physically summited it. Switching remains available.
   Existing Elevation Bank and coach explanations remain intact.
3. Free discovery/recording and personal history are explained before signup.
   No payment details are required. The ready page names paid Expeditions/Pro
   benefits without inventing prices, trials or a Basic tier. Real offers and
   store prices remain in the existing paywall; existing explicit paywall-return
   context is preserved, including its free continuation. Signup itself never
   opens a compulsory purchase/trial.
4. The introduction can still be skipped. Three starting choices preserve the
   existing bounded local intent and shell destinations; absent/stale intent
   safely defaults to Explore for the new-account welcome journey.
5. Email signup keeps Clerk's challenge, creation, verification, activation and
   timeouts. Resend and Change email are now usable after code delivery failure.
   Change email resets only Clerk's local pending attempt and clears password,
   code and the incomplete registration-measurement draft. An interrupted
   unverified-email attempt is recognized from the pinned SDK resource; it is
   not falsely treated as successful registration.
6. Only an explicit successful **new** signup outcome opens
   `/welcome-mountains`: **Which mountains have you climbed?** Google/Apple
   returning login and restored sessions do not get relabelled as signup.
   Native Apple authentication itself is unchanged; only its already-known
   outcome is passed to the existing navigation callback.
7. Add my past summits opens the existing `/mountain-legacy?action=quick&welcome=1`.
   Search, multi-select, optional detailed logging, repeated visits, unknown
   dates/gain, duplicate protection, ownership and sync use the existing store.
   There is no second history store. Skip for now and a beginner Explore path
   remain available. Actual saved personal history and existing personal awards
   can be shown; no rank, summit gain, date, virtual progress, verification or
   competitive credit is manufactured.
8. After saving, the existing celebration/collection has Continue to my starting
   point. It labels self-reported history and local-versus-synced status. Multiple
   same-frame continue taps and late account-switch callbacks are fenced.

## Privacy and measurement

First-launch privacy used to leave only a 58px introduction scroll region on a
320x640 browser. The root prompt is now compact; Not now declines all optional
purposes. Privacy choices opens the full existing independently controlled,
scrollable choices. Closing without saving does not grant anything. Account
settings and the introduction's existing first-party choice remain accessible.
The latter can still make the shortest screen visually dense; scrolling works.

Existing consented first-party attempt/success, onboarding step/completion/skip,
pricing, selection and checkout events remain in place. New bounded events:
`onboarding_starting_point_selected` (only explore/expedition/training),
`history_invitation_viewed`, `history_completed`, `history_skipped` (no fields).
New history events never contain summit names/IDs, counts, dates, ascent, routes,
photos, location or user content. Completion is after successful local save,
not proof of cloud sync or provider receipt. Failed/old-account saves do not emit
it. Signed-out, pre-consent, withdrawn and stale permission handling remains in
the existing analytics dispatcher. No historical tracking is backfilled.

Automated fixtures never send analytics. Browser analytics stayed declined;
web preview does not send native Firebase events. The browser did observe
RevenueCat's automatic SDK-initialization telemetry, not a payment.
No identities are guessed to exclude test activity. Native consented receipt and
report exclusion must be checked with the owner's established designated test
identity/debug-device procedure before comparing public acquisition cohorts.
Separate screen/event totals are not an ordered matched funnel.

## Review and exact device checks

Development web preview: open the existing SummitReady preview in a new browser
tab at `/?preview=onboarding`; this is an existing development-only tour entry,
not an authentication bypass. Continue opens real signup. Do not use production
accounts for review. The private review export also contains browser screenshots
and clearly labelled isolated HTML renders of the actual welcome component with
empty/synthetic supplied history. Those are not signed-in acceptance.

No account was created or logged into for automated browser acceptance.
Before approving release, use a dedicated authorized development account on
both iOS and Android:

- With optional usage declined: Skip intro -> signup -> free Explore, no payment.
- Choose each purpose; new email verification and Google registration continue
  through optional history to the chosen destination. Returning email/Google
  and working Apple login retain their normal destinations and subscriptions.
- Mistyped email -> Change email, invalid/expired code -> readable error/resend;
  cancel social auth -> retry; background/relaunch pending signup -> recover
  verification if Clerk retained the attempt. Large text, keyboard, small-screen
  scroll, hardware/back and screen-reader focus need real-device confirmation.
- Skip history, beginner route, select multiple past summits, save/repeat, and
  continue from both celebration and collection. Unknown date/gain stays unknown.
  Check actual owner data, awarded personal milestones and no GPS-only rank,
  virtual objective, paid entitlement or verified ascent from manual history.
- Offline history save/relaunch/sync, account switch with pending work, duplicate
  retry and withdrawal: existing Legacy and analytics regression applies, but
  physical-device integration remains required.
- If explicitly opting into Firebase for the designated test device, check actual
  DebugView/receiving reports and established test exclusions. A resolved SDK
  promise is not receipt proof. Ads remain OFF; do not enable them for these tests.
- Existing recorder start/save, You > Saved hikes, Track > Your saved routes,
  expedition/training navigation, account switching and existing subscriptions
  must remain usable. Do not make real purchases for this review.

The installed internal build105 cannot automatically load this changed JS.
A compatible existing **development** client must already include this SDK's
native Firebase, Clerk, RevenueCat and other linked modules and connect to this
Metro development server. Expo Go is insufficient for full native provider
acceptance. No `expo-dev-client` dependency/configuration was added. If there is
no compatible existing client, owner approval for a separate development-client
configuration/build is required; this task neither creates nor submits one.
