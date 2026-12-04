# Owner-only Android measurement trial: functional source review

## Result and exact scope

Original-history baseline: `d3b48072a94ba1bb7029a2fdb287676c55cdd051`.
The earlier `22348699b217b3d020e1fcf66f3651197b8e1f75` safeguards remain in history.
The export's IDENTITY.json supplies this candidate's exact commit, parent and tree.
Working tree was clean before this work. No other active implementation/merge
task was listed.

This adds an executable pairing/consent/native-start/account/receipt/S2S path,
NOT just another eligibility counter. Its actual provider configuration remains
unapproved, unconfigured and source-locked OFF. It has not been deployed or built.
Do not describe it as delivered tracking or start a provider-testing binary yet.

### Applied app and server behavior

- The existing internal Android selectors expose visible, optional pairing
  controls on registration and in Measurement test status. Neither selector is
  changed in any existing profile. Ordinary Android, build104, web, Expo Go and
  iOS have no new control or sending route.
- The phone creates a process-local random device proof only when the owner taps
  **Prepare this test device**. Only its domain-separated SHA-256 commitment is
  displayed. This is an enrollment challenge, NOT an advertising ID, attribution
  reference, provider credential or hardware attestation.
- A trusted operator approves that commitment and exact native build using the
  EXISTING administrator credential. The phone cannot approve itself. There is
  initially no enrollment; at most one unexpired, non-revoked trial is accepted.
- Operator scope lists Reddit and/or ChatGPT; the owner must separately choose
  each partner before SDK start and registration. Firebase is not changed.
  Decline leaves ordinary free registration/sign-in available.
- The first successful authenticated session on that device binds the trial.
  Clerk's server account-created time must follow the server-recorded choice
  to count a **test registration**. An older account is explicitly a returning
  login, not a new registration. Temporary test choices never become ongoing
  public advertising preferences. The normal auth/consent handoff is unchanged;
  the trial separately binds the actual successful session on the server. No
  later grant replays an old registration. Owner/session commitments, not raw
  IDs, are stored in the trial. Any later privacy-choice save ends this trial.
- Owner, device proof, exact session, exact build, independent choices and a
  maximum one-hour expiry are rechecked server-side. Client `eligible: true`
  is never an authorization input. A different device/account cannot flush work.
- Native startup permission is reserved before COMMIT returns. The phone then
  permanently consumes a SecureStore marker AND the existing native quarantine
  journal BEFORE loading the adapter. Unknown/corrupt/old journals fail closed.
- The pinned native RPC adapter is reused. Advertising identifiers, Android ID,
  network data, ad personalization and ad-storage consent remain disabled.
  The complete reviewed integration inventory blocks all unselected partners.
  There is no client logEvent or PurchaseConnector delivery.
- Background stops/disposes the native SDK and aborts pending client requests.
  Foreground may make a fresh server S2S request but NEVER resumes native start.
  Native/HTTP setup has explicit timeouts and local failure/unknown statuses.
- Withdrawal/choice editing/account switch/logout immediately fences the local
  client, aborts requests and stops the SDK. A denial-only upload can narrow
  permission after logout without a JWT. No server webhook auto-flush exists.
  Offline withdrawal cannot authorize later work: no fresh client request means
  no new S2S dispatch. Relaunch loses the proof and requires new operator review;
  it does NOT silently restore enrollment or resume an old queue.
- Expiry is enforced by server time; the phone also uses a monotonic lease
  derived from server remaining time, conservatively including the request RTT.
  Wall-clock rollback stops local use. A local UI clock is not server proof.
- Actual S2S transport uses the AppsFlyer mobile endpoint, never a parallel
  OpenAI/Reddit direct sender. It reuses the independently scoped partner deny
  list. Event names are `sr_test_openai_registration`,
  `sr_test_reddit_registration`, `sr_test_openai_sandbox_purchase`,
  `sr_test_reddit_sandbox_purchase`. No revenue value is sent.
- Authenticated RevenueCat SANDBOX / PLAY_STORE first-charge or trial-conversion
  receipts are queued only for the bound new test account and allowlisted app/
  product. Webhook handling itself never dispatches. A fresh foreground request
  with that device/session/consent is needed. Production charges, trial starts,
  ordinary renewals, restores, transfers, refunds, cancellation, family/
  complimentary/offer access and unknown environments are ignored by this route.
- The test ledger is isolated from genuine acquisition/payment state. One test
  purchase fact per trial, independent per-partner attempts, reservations after
  commit, and stable correlation IDs prevent automatic duplicate dispatch.
  Failed/ambiguous attempts are NOT acknowledged successes and are NOT retried.
  Exactly-once provider delivery is not claimed; an uncertain attempt may be lost.

The server reuses the existing JSON measurement store/table; no schema creation,
migration or live database access occurred. The private control row is
`user_srControlledAndroidTrialV2`. This is not a new project or a second app.
Deployment must verify the existing measurement/erasure schema and define cleanup
of this expiring control row. Expiry prevents dispatch, not guaranteed physical
deletion at a specific wall-clock time. Do not activate without a cleanup plan.

## Actual checks

Executed focused checks (raw receipts include intermediate failures):

```
pnpm --filter @workspace/summit-ready exec vitest run \
  utils/controlledTrialClient.test.ts utils/controlledMeasurementMounted.test.ts \
  utils/appsFlyerAndroid.test.ts utils/appsFlyerMounted.test.ts \
  utils/appsFlyerGateConsent.test.ts --maxWorkers=2
# Latest complete selection: 52 passed; 7 failed because two older gate test
# mocks lacked the newly imported privacyDecisionRevision export.

pnpm --filter @workspace/summit-ready exec vitest run \
  utils/appsFlyerMounted.test.ts utils/appsFlyerGateConsent.test.ts --maxWorkers=2
# After correcting ONLY those mock exports: all 7 passed; 2 files.
# The other 52 passing cases were unchanged and were not needlessly rerun.

pnpm --filter @workspace/api-server exec vitest run \
  src/__tests__/controlledTrial.test.ts \
  src/__tests__/verificationAdminAuthorization.test.ts --maxWorkers=2
# 88 passed; 2 files
```

**147 distinct focused checks passed after correction: 59 mobile + 88 server.**
Mobile and server TypeScript passed.
OpenAPI clients/Zod were regenerated; shared declarations passed.
The operator script passed syntax checking and an explicit no-request dry run.
No unaffected historical payment/business suite was rerun.

Coverage: empty enrollment, approval scope/expiry, wrong device/build, no consent,
pre-consent account creation, actual mounted selector exclusion, both independent
partner directions, safe native argument ordering, startup/storage failure,
timeout, foreground/background, withdrawal/regrant/logout/account/session changes,
relaunch no-resume, commit failure, concurrency, duplicate/reordered sandbox facts,
production/trial/restore/renewal/complimentary exclusions, non-acknowledged failed
handoff, early administrator protection and the actual selected S2S JSON DTO.
Five HTTP tests use real loopback Express requests with synthetic store/auth/
receipt/provider boundaries. They are NOT phone, Clerk or AppsFlyer tests.

Initial failures are preserved in receipts: nullable UID typing, a mounted-test
mock missing the newly imported registration boundary, server test discovery,
test-only JSON/mock typing, one HTTP fixture with the wrong allowlisted
app/product, and the two older gate mocks' missing revision export. These were
corrected with targeted reruns. There is no known remaining failing check.
Native module behavior, merged manifests, device UI,
provider receipt and actual click/install attribution remain unverified.

## Provider procedure: documented support and real external blockers

Official references reviewed:

- https://support.appsflyer.com/hc/en-us/articles/48439655791249-ChatGPT-Ads-OpenAI-integration-setup
- https://support.appsflyer.com/hc/en-us/articles/360011016138-Reddit-campaign-configuration
- https://support.appsflyer.com/hc/en-us/articles/360001559405-Testing-the-SDK-integration-for-marketers
- https://support.appsflyer.com/hc/en-us/articles/207034486-Server-to-server-events-API-for-mobile-S2S-mobile

Both integrations document real mobile install/in-app postbacks and partner event
mapping. The reviewed guides do NOT document forwarding OpenAI `validate_only`
or Reddit direct-CAPI `test_id` through AppsFlyer. Do not assume those work.
The AppsFlyer registered-device live viewer requires advertising/device IDs;
its Android S2S instructions specifically require GAID. That viewer is not a
promised verification method here. Mobile S2S itself does not universally require
GAID/premium raw-data exports; do not conflate those capabilities.

**No isolated AppsFlyer-to-partner sandbox has been established.**
An OpenAI direct validation would not establish this chosen route and was not
performed. Nor was a direct Reddit test or any real provider request.

### Smallest bounded real test, requiring separate review/activation

1. Read-only verify the Android app's COMPLETE active AppsFlyer integration
   inventory, actual current allowance/cost entitlement and existing partner
   settings. Pin the reviewed inventory and expiry in server configuration.
   Keep advanced matching and all advertising identifiers disabled.
2. Obtain a provider-approved excluded test data source/destination if available.
   Otherwise explicitly approve a controlled REAL-data test: one operator-
   verified device, exact internal build, <= one hour, one chosen partner per
   attribution trial, one actual first launch, one genuinely new registration,
   at most one sandbox receipt fact, no automatic retry, no real payment.
3. Review test-specific event mappings BEFORE sending. Do NOT change or reuse
   `sr_registration` / `sr_first_paid` mappings for these test events.
   OpenAI documents a custom fallback, but the custom conversion must exist.
   Reddit's guide lists predefined identifiers; it does not establish an
   isolated custom sandbox-purchase outcome. **Do not map a sandbox purchase to
   live `rdt_purchase`, `rdt_subscribe` or `rdt_first_time_purchase` and call it
   genuine revenue.** A supported excluded test destination or an expressly
   approved, accurately labeled non-revenue mapping is required. If unavailable,
   Reddit purchase-receipt forwarding remains blocked even if install/signup work.
4. Every test event carries `sr_test=true`, a random run ID and a stable test
   event ID in its AppsFlyer values. Preserve the private run/time/partner ledger.
   Exclude that run/source/campaign and the four `sr_test_*` categories from
   genuine subscriber/acquisition reports and privacy-safe dashboard imports.
   A name/flag alone does NOT guarantee a partner excludes it. Native install
   postbacks cannot be assumed to carry our S2S run flag; their install/campaign/
   time exclusion must be independently possible BEFORE the live test.
5. To test AD attribution, use the partner-generated link and a genuine eligible
   ad click. ChatGPT documents `clickid={oppref}` and other macros in **Tracking
   parameters**, not fabricated substitutions. Use the actual Reddit generated
   link for Reddit. Keep original click provenance at the provider, not in our
   event DTOs. A manual link/store open does not prove a paid ad acquisition.
6. Campaign status is **unverified**, not assumed paused. A genuine eligible ad
   click or provider-supported eligible preview/test click needs verification.
   Do not change campaigns or budgets to obtain one without separate authority.
   **We did not inspect or alter campaign settings.**
   Never label a `pid=Test` install, organic install or reinstall as ChatGPT/Reddit
   acquisition. One install cannot independently prove two acquisition sources.
7. SDK start/resolve is only local evidence. An AppsFlyer HTTP 200 is MMP
   acknowledgement, NOT partner receipt. Verify the test event in AppsFlyer,
   then separately in the intended partner data source, then attribution.
   Registered-test-device status does not establish production-report exclusion.

### Concrete unavailable inputs / deployment work

Existence-only development-secret inspection found the existing ADMIN_API_KEY.
It did NOT find the prepared adapter's `APPSFLYER_DEV_KEY`,
`APPSFLYER_S2S_KEY` or `APPSFLYER_RC_WEBHOOK_AUTH` names in this workspace.
No secret values were read. These credentials may already exist in the owner's
established local workflow under these or other names: reuse/map them securely;
do not request them in chat, rotate/create substitutes, or use OpenAI CAPI keys
as AppsFlyer credentials.

Before activation, a reviewed server must have:
- Those existing provider/app/webhook credentials available through secure
  configuration; the current source never accesses them for outbound delivery.
- The real reviewed integration/cost inventory, not guessed partner IDs alone.
- The chosen partner test procedure/mappings and install-report exclusions.
- An authorized API deployment reachable by the internal Android build, matching
  the existing Clerk instance, and authenticated SANDBOX receipt delivery.
  No API deployment or RevenueCat webhook configuration was done here.
- The existing measurement tables/erasure protection and controlled-row cleanup.
- A separate review changing ONLY `CONTROLLED_PROVIDER_ROUTE_REVIEWED` and its
  reviewed trial configuration. Every public production release lock stays false.

The current source keeps `CONTROLLED_PROVIDER_ROUTE_REVIEWED=false`, empty
integration inventory, zero inventory/allowance expiry and the service disabled
unless `CONTROLLED_MEASUREMENT_SERVICE_ENABLED=true`. No real tester is enrolled.
Those facts are blockers, not a delivered or tested provider route.

## Exact phone/operator steps after the above review (not authorized execution here)

### Prepare once, without changing public app or iOS

1. Verify this source/diff/package, then finish the blocked server/provider
   configuration and approved deployment. Do not build a phone binary before
   those functional test prerequisites are settled.
2. Only the reviewed internal Android input selects both:
   `EXPO_PUBLIC_BUILD_VARIANT=measurement-internal` and
   `EXPO_PUBLIC_CONTROLLED_MEASUREMENT_TEST=true`. Use the preserved complete
   native dependency overlay once; no dependency/lock/native config changed here.
   Confirm Android package, Expo project, signing, exact source, resolved native
   build and effective no-ad-ID manifest in that later build. No build number is
   reserved by this source work; `105` in synthetic tests is NOT a resolved code.
3. Use one designated owner-controlled phone. Check Google Play INTERNAL tester
   access. For a later sandbox checkout, independently verify the actual Google
   account is a **Play license tester** AND the checkout explicitly displays a
   **test payment method**. Internal-track membership alone is insufficient.
   Stop if real payment is requested. No purchase is made by the pairing UI.

### Consent, click/install and fresh registration

4. A real attribution trial starts with the eligible partner click, then Google
   Play installation of the reviewed internal binary. Verify installed version
   before proceeding. An existing app/reinstall can be subject to AppsFlyer's
   reinstall/re-attribution rules; do not assume a reset or invent attribution.
5. On first registration, select **Prepare this test device**. It displays a
   device commitment; it does not contact providers or self-enroll. Choose the
   desired test partners before checking approval. Normal free sign-up remains
   available if declined. No provider event before the later explicit Start.
6. The owner verifies the physical device/build/commitment out of band. On the
   already credentialed operator machine, syntax is:

   ```
   node scripts/src/approve-controlled-trial.mjs \
     --device <displayed-commitment> --build <verified-native-code> \
     --partners openai --minutes 30 --endpoint <reviewed-https-api-origin>
   ```

   This is a dry run. After verifying scope, add `--approve` to make the one
   administrator enrollment request. It reuses ADMIN_API_KEY without displaying
   it. Never put credentials or the private device proof into CLI arguments.
   Use `--partners reddit` for the separate Reddit trial, or `openai,reddit`
   only when both scopes/mappings were independently reviewed.
7. Tap **Check owner approval**, then **Save test choices and start approved
   test**. Only an approved server route can authorize native start. This source
   currently displays `provider_route_not_reviewed`; do not pretend that is a
   positive delivery test. Wait for SDK resolved before continuing in an
   activated trial; that status still is NOT provider receipt.
8. Follow `docs/controlled-install-confirmation-review.md` first: the minimum
   settling hold AND trusted operator confirmation of the matching processed
   install/media source are now mandatory. SDK resolve or time passing alone
   cannot release S2S events. Then create a genuinely NEW owner-controlled account using the normal auth flow.
   Do not reuse the existing owner's login and expect registration. The test
   choices precede account creation, and the trial binds the actual new session
   without granting permanent public advertising permission.
   Verify one test registration for each separately granted partner; the other
   partner must receive none when declined. Existing account sign-in is a
   negative test and must report no new registration.

### Test purchase and stop conditions

9. Only after the actual Google license-test/test-payment checks, use the normal
   pricing flow for a sandbox purchase. The app's entitlement/restore behavior
   is untouched. No client button claims a payment. The authenticated RevenueCat
   sandbox receipt must arrive; the next consented foreground request flushes it
   once into the separate sandbox category, WITHOUT revenue.
10. Inspect MMP acknowledgement and actual partner receipt separately. Repeated
    requests and duplicate/reordered receipts must not repeat the same test fact.
    Cancellation, restore, trial start, ordinary renewal, complimentary access
    and any PRODUCTION receipt must never produce a test first-paid claim.
    Longer trial conversions outside the expiring trial are intentionally blocked.
11. Tap **Withdraw and stop test**. Exercise offline withdrawal, expiry, switching
    account and logout. No new S2S dispatch can occur without fresh authorized
    requests; there is no webhook auto-send. Native stop must be checked with
    redacted physical network evidence, not inferred from our counter.
12. Relaunch: enrollment/proof is NOT restored and the native consumed marker
    cannot be reset from UI. Expect no SDK restart or advertising delivery.
    Background/foreground within the still-active process can flush an already
    queued sandbox fact with fresh auth but must never restart native SDK.
    A new trial/install requires explicit operator review, not hidden resets.

Withdrawal cannot recall requests a provider already received. Native stop is
not a proven cache-erasure API. Do not interpret a resolved promise, local
counter, generic device model, event total or fixture as independent receipt,
attribution, revenue or a guarantee against an already-in-flight request.

The existing development API was restarted once and returned to listening
cleanly. No production restart/deployment occurred. A 393px web screenshot again
showed the existing startup spinner without a new JavaScript exception. That
capture does not verify the selector-gated native phone controls; their current
UI evidence is mounted synthetic React Native checks, not device observation.

## Review package contents and unchanged areas

Before/after files, unified source patch, commit patch, exact changed-file hashes,
original/candidate identities and all retained focused-test receipts are included.
The package is a source-review delta, NOT a complete Android build input or AAB.

No native/cloud build, upload, release, production/API publication, OTA, migration,
remote push, new project/account, real purchase, provider request/settings change,
secret change or budget/campaign change occurred. Existing app authentication,
Firebase consent, billing/entitlements, native iOS/config, all public advertising
locks, both onboarding concepts and the six-page production tour were preserved.
