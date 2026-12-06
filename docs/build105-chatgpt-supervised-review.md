# Build105 supervised ChatGPT-only test: unpublished review candidate

## Scope and evidence

Base: 57d52e2c80b318e51a0cba4f408e1ac80545b8d6 (published checkpoint,
same tree as reviewed/live e588d6cd31bd45099ae48d9429fb632579b16544).
Candidate/tree and per-file before/after hashes are in the private export's
IDENTITY.json and MANIFEST.json. No mobile file, native dependency, iOS setting,
database schema, provider setting, credential or production deployment is changed.
No enrollment, provider event, real purchase or cloud build was performed.

Owner-reported provider readback, not independently queried by this code:
- Android uk.summitready.app has exactly openai_int and reddit_int active.
- Welcome allowance: 12,000 units remaining, ending 11 November 2027.
- ChatGPT maps sr_test_openai_registration and sr_test_openai_sandbox_purchase
  to custom, This partner only, no values/revenue; forwarding OFF.
- Separate TEST ONLY custom definitions match those source names and neither
  is a campaign goal. First paid subscription is the genuine campaign goal.
- Reddit forwarding OFF; no isolated AppsFlyer-to-Reddit test route demonstrated.

Provider custom-name preservation remains a TEST OBJECTIVE, not a prerequisite
we pretend has already passed. AppsFlyer source eventName is distinct, but its
custom mapping and no-values forwarding may discard eventValue run/test markers.
Do not count a generic custom receipt as registration, payment or a subscriber.
An unnamed custom receipt is at most inconclusive forwarding evidence.
Do not forward test events to registration_completed, subscription_created,
rdt_signup or rdt_first_time_purchase. Do not select test definitions as goals.

## Changes and independent switches

New server policy permits only build "105" and partners ["openai"]; mixed/Reddit
enrollment fails before writing. The full reviewed inventory still contains both
partners: native startup and S2S explicitly exclude reddit_int. S2S additionally
checks scoped build/partner/consent/expiry immediately before the injected POST.
Build selectors and device-proof possession are not cryptographic Play attestation.
The admin must approve only the owner's privately supplied device commitment.

The existing public OpenAI/Reddit/AppsFlyer source flags and legacy
CONTROLLED_PROVIDER_ROUTE_REVIEWED remain false. The former unconfigured
controlled production wiring is replaced by an explicitly scoped policy; the
legacy false flag is NOT the activation control for this new ChatGPT-only path.
No general sender or public mobile source lock is opened.

Both runtime flags default OFF and have NOT been set:
1. CONTROLLED_MEASUREMENT_SERVICE_ENABLED=true exposes existing trial routes.
2. CONTROLLED_CHATGPT_TEST_ENABLED=true permits only this policy after valid review.

CONTROLLED_CHATGPT_TEST_REVIEW is a non-secret JSON operator attestation:

```json
{
  "reviewedAt": 0,
  "expiresAt": 0,
  "allowanceEndsAt": 0,
  "remainingUnits": 12000,
  "integrations": ["openai_int", "reddit_int"],
  "testDefinitionsReviewed": true,
  "testDefinitionsExcludedFromCampaignGoals": true,
  "noValuesOrRevenue": true,
  "partnerOnlyScope": true
}
```

The zero timestamps above are deliberately INVALID, not activation defaults.
Use real UTC Unix-millisecond timestamps from a fresh signed-in operator review,
not the date of this document. Review must not be future-dated, must expire within
60 minutes of reviewedAt, and must not outlive the provider allowance. Enrollment
must occur within 15 minutes of review and its entire requested duration must fit
before review expiry. Missing/malformed/extra fields, duplicates, missing or
additional partners, depleted allowance or false attestations fail closed.
No automatic extension or re-dating of events occurs.

This is HUMAN verification with short expiry, not an automatic AppsFlyer query,
a reservation of free units, authentication proof or a guarantee of no provider
charges. Stop if provider inventory, mappings, allowance or campaign goals change.
Do not refresh review to extend an active trial or restart a consumed native run.
No keys need re-entry; existing server credentials stay in secure configuration.

## Exact-run closeout, no paid scheduler

New POST /api/admin/controlled-measurement/closeout uses the SAME existing admin
guard and service gate, strict generated body validator and no-store response.
Body: {"run":"<the exact existing 32-character lowercase hexadecimal trial run>"}.
Use the established trusted admin client; never put credentials in chat or URLs.

- closed_verified resolves only AFTER transaction commit: trial payload removed,
  anti-replay run tombstone retained. Repeating it verifies the same retired run.
- different_trial_not_changed leaves a different trial untouched, even if expired.
- run_not_found is NOT proof of successful cleanup of a previously known run.
- 503/timeout is NOT success: stop delivery, retry the SAME run and verify.
- No ordinary attribution rows, accounts, receipts, revenue ledgers or click
  records are swept. No migration, broad retention invocation or tombstone deletion.
- Matching erasure-job fencing remains active. If erasure prevents closeout,
  resolve through the existing erasure workflow; never bypass its fence.
- Serializing closeout prevents later reservations, not recall of a request that
  already passed its final check or reached a provider. Closeout is not cancellation
  of a Google Play subscription, account deletion or provider-data deletion.

For ONE supervised run, an identified operator must remain available through
closeout, set an alarm at expiry, and retain sanitized closeout success/failure
evidence. Authorization expires immediately regardless of cleanup execution.
Transaction cleanup also retires expired/withdrawn trials when called, but alone
cannot promise a wall-clock deletion deadline if no further request arrives.

Perform closeout while the service is ON. The route flag can be turned OFF first
to block any new provider start/S2S handoff while allowing exact-run closeout.
If the API is unavailable, keep provider forwarding/webhook off; retry closeout
when service recovers. Never sign off until closed_verified is obtained. Then
disable service. If an operator cannot own this obligation, do NOT activate.
This needs no new paid scheduler; existing compute/provider usage may still cost.
This manual arrangement is NOT an ongoing unattended retention system.

## Deployment and activation: separate later authorization, not executed

1. Independently review exact diff/receipts. Preserve current production e588d6cd
   until approved publication. Next Publish snapshots the current workspace;
   recheck its full tree and supported schema preview. This change needs NO DDL;
   stop on any proposed unrelated schema operation.
2. Publish only this reviewed server candidate with BOTH switches absent/false,
   no review document, empty enrollment, sandbox webhook and forwarding OFF.
   Verify release identity, DB ready and service disabled. No mobile build needed.
3. Immediately before activation, operator rechecks signed-in AppsFlyer inventory,
   allowance and receiving settings, and ChatGPT's two test-only definitions and
   sole genuine goal. Verify the correct Android app and existing receiving
   credential setup without exposing values. Keep advanced matching/ad IDs off.
4. Record fresh review JSON above. Only after approval enable the two scoped
   flags and expose service. Any configuration propagation/restart must use the
   supported deployment process, not an assumed live environment update.
5. Enable ONLY the two ChatGPT test mappings for This partner only/no values or
   revenue. Verify the global forwarding toggle cannot also forward the original
   real-conversion mappings: if individual mapping exclusion is unavailable,
   review their removal/disablement before enabling. Reddit stays OFF.
6. Confirm the separate RevenueCat webhook is SANDBOX Android-only, exact endpoint
   https://summitready.uk/api/controlled-measurement/receipt and matching existing
   authorization; enable only for the approved test. Do not change the real
   subscription webhook or entitlement processing.
7. Approve only owner device commitment/build "105"/partners ["openai"], duration
   1..60 minutes fitting review expiry. Use a fresh random run ID. Existing admin
   POST /api/admin/controlled-measurement/trial returns approved only if valid.
   Never replace an active trial, reuse a consumed run or reset quarantine.

## Phone checklist: already installed Android105

These labels were read from the preserved build105 source 26829399, not inferred
from the older mobile files intentionally present in this isolated server branch.
The trial controls are in the existing internal measurement interface.

1. Before any trial: verify installed build105, internet, correct API origin,
   access to internal Play listing, and an owner-controlled NEW SummitReady
   account plan. Keep ordinary public advertising choices OFF. Firebase remains
   independent and consent-controlled.
2. Tap "Prepare this test device". Give the displayed commitment privately to the
   trusted operator, not keys. Select ChatGPT test measurement ON, Reddit OFF.
   The operator enrolls that commitment; tap "Check owner approval".
3. Resolve the install test sequence BEFORE proceeding: this app is already
   installed and pairing proof belongs to that installation. An ordinary Play
   open, direct attribution link click or reinstall is not proof of a new
   ChatGPT ad acquisition. Use an actual eligible ChatGPT ad click with the
   documented attribution URL/click-ID macros through Google Play. If a reinstall
   is necessary, re-pair/reapprove the new commitment before starting its SDK;
   never assume proof or install referrer survives. Do not change campaigns or
   fabricate click IDs to force attribution. Without an eligible path, only
   forwarding/organic behavior can be explored, not verified ad attribution.
4. Tap "Save test choices and start approved test" BEFORE fresh registration.
   Enrollment alone must not start the SDK. Declining remains usable for normal
   free onboarding/sign-in. Editing an enrolled choice stops that enrollment.
5. Complete one fresh registration. Repeat login must not add a registration.
   Keep app foreground. Operator inspects the exact SDK install commitment using
   existing admin GET /api/admin/controlled-measurement/install and independently
   observes a matching processed attributed openai_int install in AppsFlyer.
   After at least 60 seconds from SDK binding, operator may POST the existing
   install confirmation only for that exact commitment/run/build/media source.
   The minimum delay or any HTTP200 alone never substitutes for actual observation.
6. Record local SDK attempt/resolution, server handoff status, AppsFlyer named
   event/attribution and ChatGPT receipt/name separately. The phone correctly
   continues to say provider receipt NOT VERIFIED; operator evidence is separate.
   Verify exact TEST ONLY custom definition identity downstream. Missing/wrong/
   generic-only identity is a FAILED/inconclusive test, never a real subscriber.
   No-values forwarding may remove trial markers. Allow provider reporting delay
   (OpenAI documents 24–48 hours) without extending sending permission.
7. Before purchase: operator verifies Google Play LICENSE TESTER membership AND
   checkout explicitly displays a TEST payment method. Internal track membership
   is insufficient. STOP if any real payment would be used. Use only the chosen
   test account/product. Existing authenticated SANDBOX/PLAY_STORE receipt must
   queue sandbox_purchase once; no client purchase assertion counts as evidence.
   No purchase, free-trial start, restore, normal renewal, complimentary access or
   generic custom event may be called a genuine first paid subscriber.
8. Observe wrong account, logout, withdrawal, expiry, other device and relaunch
   refusal safely; not all can share a single successful one-shot session.
   Use synthetic receipts for the full matrix and separate explicitly approved
   runs for disruptive phone checks. Never clear consumed markers to resume.
9. Tap "Withdraw and stop test", operator disables controlled route and ChatGPT
   forwarding/webhook, executes exact-run closeout and verifies closed_verified,
   then disables the service. Stop native SDK/close the phone session. Public
   switches remain OFF. Delayed provider reporting may still appear afterward.

## Test and source evidence boundaries

Focused synthetic tests cover scoped enrollment, strict/fresh inventory, default
off, pre-consent/decline, install hold, duplicate registration/payment, excluded
receipts, wrong device/account/build/logout/expiry/withdrawal, failed handoff and
idempotent closeout/commit failure. An injected transport checks actual DTO names,
Reddit deny list, no advertising identifier/revenue and no standard conversion.
Existing focused lifecycle cases exercise disposable PostgreSQL only. A new
exact-run database test verifies ordinary records and their timestamps remain
unchanged, closeout commits and replay is rejected. Local HTTP tests use loopback.
No provider, real-device, installed-binary or downstream custom-name receipt is
proved by these checks. Raw executed commands/results are exported separately.

Codegen also regenerates previously absent shared client hooks/types for the
existing controlled routes as well as the new closeout operation. These are
additive library exports, not mobile UI edits or automatic requests.

Provider references reviewed during preparation:
- https://support.appsflyer.com/hc/en-us/articles/48439655791249-ChatGPT-Ads-OpenAI-integration-setup
- https://developers.openai.com/ads/conversions-api
- https://help.openai.com/en/articles/20001372-set-up-mobile-measurement-partner-integrations
- https://support.appsflyer.com/hc/en-us/articles/360011016138-Reddit-campaign-configuration
- https://business.reddithelp.com/s/article/verify-events-in-the-events-manager

Reddit's documented direct-CAPI test_id is NOT proof that AppsFlyer forwards it.
Keep Reddit out of this first trial. Campaign status is not assumed or changed.
