# Controlled Android owner-test preparation

## Scope and result

Baseline: `ef0dafd4158033694bcb6ae539707f5da32bb971`, clean at start.
The earlier `6c3e96c9ba4b14f55961ebe5f856837b3cb3dd01` consent repair remains
in its original history. No other implementation/merge task was listed.

This is a **non-transmitting source candidate**, not a provider-ready binary.
Build104 is the owner's already-released, source-locked internal build; it does
not include these new safeguards. No new binary, build job, upload, provider
request, account, key, migration, provider setting, advertising budget or
production change was made. There is no reason to build this candidate for a
positive provider test yet.

## What changed

- A source-reviewed account-and-device enrollment boundary, initially **empty**.
- Maximum one-hour permission, exact native build, Android installed-app/internal
  selectors, active authenticated session, foreground state and independent
  partner grants. The test consent must follow enrollment, not be inherited.
- Local capabilities captured before work; withdrawal, unsettled saves,
  background, expiry and permission-generation changes invalidate old work.
  Logout/account/session/device switching latches the process off. Switching
  back does not revive old work.
- A device proof is read from SecureStore only after matching a source-reviewed
  account/build. It is never generated, displayed, logged or sent by this code.
  Account/device SHA-256 commitments are domain-separated. No GAID, Android ID,
  model, email, location or device fingerprint is used as proof.
- A consumed lease marker must be written and read back before identity is
  usable. Any existing/unknown marker fails closed. Relaunch cannot silently
  resume the same enrollment, including after a local wall-clock rollback.
  Permission expiry also uses elapsed monotonic time in the current process.
- An explicitly selected internal panel separates **simulated eligibility**,
  this preparation route's **actual SDK attempts (zero)** and **provider receipt
  (not tested)**. The button cannot enroll, start an SDK or send an event.
- Original SDK quarantine, all mobile/server release locks, usage analytics,
  subscriptions, six-page onboarding and both design concepts are unchanged.

The guard is independent of provider routing. It is mounted as a local observer
beside, NOT instead of, the existing hard-off AppsFlyer production gate.
No test transport or callback that could send data is exposed by the runtime.
Synthetic eligibility never overrides `CONTROLLED_MEASUREMENT_OUTBOUND_ENABLED`.

## How a tester would be designated

There is **no enrolled tester now**. There is no remote toggle, hidden-screen,
deep-link or environment-only enrollment path.

After a separate review, a trusted operator would need to:

1. Verify the owner-controlled test account and a device-local proof, without
   putting plaintext account identifiers, proof values or credentials in source,
   chat, review archives, analytics or provider payloads.
2. Review and pin domain-separated account/device commitments, exact Android
   build, protocol, permitted partner list and issuance/expiry (at most one hour)
   in the source enrollment registry. Provision the matching proof to that
   device's SecureStore using an approved owner-local procedure.
3. Verify no prior consumed marker is being bypassed. A new enrollment/reset
   requires explicit operator review; this candidate provides no provisioning
   screen or marker-reset helper.
4. Obtain a new explicit per-partner test choice after enrollment. Permission for
   Reddit never grants ChatGPT or Firebase, and vice versa.

This is a source-pinned, operator-reviewed local authorization boundary, **not
hardware attestation** or a deployed server authorization service. Hashes are
pseudonymous commitments, not anonymous data. Rooted/modified clients and erased
device storage are not independently attested. A future sending server must
independently enforce enrollment/session/partner scope and receipt authority;
it must not accept a client `eligible: true` assertion.

The operator enrollment/provisioning workflow is intentionally still blocked:
no real account/device detail was acquired and no key was created. A genuinely
new-registration phone test also needs a reviewed way to bind an enrolled
pre-auth device to the exact new successful account/session. Pre-enrolling only
an existing account cannot prove first-ever registration, and later enrollment
must not retroactively authorize an earlier signup.

## Diagnostics and privacy

Both selectors are required, in an installed Android app:

```
EXPO_PUBLIC_BUILD_VARIANT=measurement-internal
EXPO_PUBLIC_CONTROLLED_MEASUREMENT_TEST=true
```

No existing profile was modified to set the second selector. It enables only
local preparation/diagnostics, never enrollment or transmission. Build104,
ordinary internal builds, public Android, Expo Go and iOS cannot activate it
through a consent choice. Existing production/iOS build configuration is intact.

Only bounded local counters/reasons are shown. No identity, device proof,
payload, event timestamp, route, health/coaching value or customer record is
included. Simulation can run with consent OFF: it counts a **local blocked
check**, not an analytics event. There is no network access or event persistence
in the guard/identity resolver. The sole new persistence is the fail-closed
consumed-enrollment marker, reachable only with a matching source enrollment.
An unresolved identity operation leaves eligibility blocked, not an SDK attempt.
Read/write/hash errors produce no identity; they are not successful delivery.

SDK attempts here are structurally zero because no SDK adapter exists in this
route. This is not an account-wide/provider traffic counter and says nothing
about separately consented Firebase traffic. A future SDK-resolved promise or
HTTP acknowledgment must remain separate from provider display and attribution.

Expiry/withdrawal rechecks run on privacy notifications, foreground changes,
every second and at capability use. Future side effects must check `current()`
immediately before dispatch. No local cancellation can recall a request already
received by a provider, nor does AbortSignal prove erasure of a native queue.
The existing native quarantine is retained for that reason.

## Payment and registration authority

This candidate does NOT replace the existing successful-auth classification,
pre-action consent capture or authoritative payment/transaction deduplication.
It adds no event queue or purchase flow and cannot count a simulated action as a
real subscriber. Client checkout, entitlement access, restores, trials, renewals,
sandbox purchases and complimentary access remain distinct from genuine first
payment. Existing server-only production-receipt checks remain unchanged and
undeployed by this work.

No new proof of registration or payment receipt follows from these tests.
An eventual test adapter must use separate test categories/ledgers and omit real
revenue values; it must never relabel a sandbox receipt as a production receipt.
Any simulated first-payment fixture is synthetic, not acquisition or revenue.
Exactly-once provider delivery is not established by local transaction dedupe.

## Focused executed evidence

Final scoped run:

```
pnpm --filter @workspace/summit-ready exec vitest run \
  utils/controlledMeasurement.test.ts \
  utils/controlledMeasurementMounted.test.ts \
  utils/appsFlyerMounted.test.ts \
  utils/appsFlyerGateConsent.test.ts --maxWorkers=2
```

**73 passed, 0 failed, 4 files**, 1.85 seconds.
Mobile `pnpm --filter @workspace/summit-ready run typecheck` also passed.
No dependencies were installed. Shared declarations already present were used.

Coverage includes empty enrollment, exact account/device/build, partner scope,
consent before action, no inherited/pre-consent grant, withdrawal/regrant,
unsettled saves, background/foreground, logout/switch-away/back, session changes,
expiry/clock behavior, relaunch, serialized one-process lease consumption,
missing/corrupt proof, storage/hash failure, failed persistence readback,
ordinary release/iOS/web/Expo Go exclusion and actual mounted observer/panel
isolation. Actual identity hashing, SecureStore, SDK, authentication and provider
boundaries are synthetic in these tests; no real account/device is designated.

The first run had 51 passing tests and one mounted suite import failure (a
missing test alias mock), not an app runtime failure. Correcting the test
boundary gave 9/9 mounted cases; subsequent expanded final run above passed.
Both initial/final logs are retained, not replaced with only a PASS summary.
Unaffected historical business/payment suites were not rerun.

A 393px web-preview capture showed the existing startup spinner with no new
JavaScript exception in its captured log. It could not display this native-only,
selector-gated panel. Panel assertions above use the actual component mounted
with synthetic React Native boundaries, not a verified phone layout or receipt.

## Smallest provider-supported checks without advertising IDs

Public documentation reviewed during preparation:

1. [AppsFlyer SDK integration testing](https://support.appsflyer.com/hc/en-us/articles/360001559405-Testing-the-SDK-integration-for-marketers)
2. [AppsFlyer mobile S2S](https://support.appsflyer.com/hc/en-us/articles/207034486-Server-to-server-events-API-for-mobile-S2S-mobile)
3. [AppsFlyer Android privacy](https://dev.appsflyer.com/hc/docs/preserve-user-privacy-android)
4. [ChatGPT AppsFlyer integration](https://support.appsflyer.com/hc/en-us/articles/48439655791249-ChatGPT-Ads-OpenAI-integration-setup)
5. [OpenAI Conversions API](https://developers.openai.com/ads/conversions-api)
6. [Reddit event verification](https://ads-api.reddit.com/docs/v3/capi-verify-events)

### A. OpenAI schema validation: smallest non-recording provider check

OpenAI documents top-level `validate_only: true`: validates events **without
saving them**. `user` and `oppref` are optional, so a minimal synthetic validation
does not require advertising IDs, personal identifiers or a fabricated click.
A future authorized operator could validate a synthetic mobile custom event,
without `user`, `oppref`, revenue or real purchase facts, using the existing
secure server credential workflow. Do not include real tokens in fixtures.

**Not executed.** This would prove direct API request validation only, NOT
AppsFlyer forwarding, mobile install attribution, partner display, payment,
production conversion recording or any customer acquisition. It is not a reason
to add/activate direct CAPI alongside the chosen AppsFlyer route. No assumption
that AppsFlyer forwards `validate_only` is supported by the reviewed guide.

### B. Reddit test channel

Reddit documents sending one event per request with its Events Manager
`test_id`, then examining Event Testing; up to five seconds of display delay is
documented. This is a possible separately reviewed direct-CAPI test procedure,
not evidence the selected AppsFlyer postback route supports the same test flag.
Required matching fields and account test destination must be checked before
constructing or sending a request; no customer data or invented match keys are
authorized. No request, settings change or alternate delivery route was made.

### C. Actual chosen mobile route

AppsFlyer supports S2S events using a real SDK-generated `appsflyer_id`; do not
invent one or require premium raw-data exports just to use mobile S2S.
Advertising IDs remain disabled. The documented registered-device live viewer
requires device identifiers (and its S2S viewer instructions specify GAID on
Android), so that specific test viewer cannot be promised for this configuration.

A later reviewed procedure could first inspect consented SDK-to-AppsFlyer
acknowledgment and app-scoped reporting using the actual SDK ID, while blocking
all partner sharing. That is MMP receipt only, NOT Reddit/ChatGPT receipt.
No SDK is started by this candidate.

For end-to-end partner receipt, review either an isolated supported destination
or an explicit controlled-live-test procedure, complete active integration
inventory/deny lists, current allowance/cost bounds, test event mappings and
reporting exclusions. A test-device registration, custom event prefix or test
campaign label alone does NOT guarantee exclusion from production reports.
No production in-app postbacks should be enabled simply to get a positive test.
If no isolated route can be established, that end-to-end check stays blocked.

ChatGPT documentation requires conversion events to exist in Ads Manager,
correct mappings and a genuine eligible ad click through the generated link for
click attribution. Reporting can take 24–48 hours. An ordinary store open,
manually invented reference, device model, organic install or test-link click is
NOT proof of a ChatGPT ad acquisition. A generic AppsFlyer `pid=Test` install
would be a Test-source install, not a ChatGPT-attributed install.

## Phone checklist and remaining gates

### Build104 now (no new build)

1. Record installed native build identity and OFF/source-lock status.
2. Exercise independent saved choices, decline, free continuation, returning
   sign-in and consent withdrawal. No positive partner transmission is possible.
3. Do not expect the new panel, registration attribution or provider receipts.

### Prepared candidate after review (not built)

1. Review delta/hashes, retained hard-false locks and empty enrollment first.
2. Do not start a binary build for provider testing until enrollment/provisioning,
   pre-auth new-account binding, destination and transport review are complete.
3. With the two internal selectors, local Run checks must show enrollment 0,
   eligible 0, blocked checks, SDK attempts 0, provider NOT TESTED. No credentials
   are entered into the panel; there is no enroll/unlock button.
4. Synthetic fixtures cover the positive enrollment/expiry/withdrawal boundaries.
   Only a later operator-reviewed enrollment can enable eligibility on a phone;
   even then this candidate has NO outbound adapter.
5. Future real-device checks must separately verify no traffic before choice,
   independent partner grants, cancellation, withdrawal while offline,
   switch-away/back, expiry, consumed-lease relaunch rejection and native queue
   safety. Observe only redacted bounded diagnostics; do not export device
   proofs, account/session IDs, SDK IDs or raw native request logs.
6. Returning sign-in must not produce registration. A new-account test needs the
   pre-auth enrollment binding described above, not an existing owner login.
7. **No real purchase.** If a later Play sandbox test is separately authorized,
   verify the actual Google account is a Play license tester AND checkout names
   an explicit test payment method. Internal-track membership is not sufficient.
   Stop if real payment is requested. Sandbox evidence must never become genuine
   first revenue. Delayed real trial conversion remains synthetic here.

There is no cloud/native build, merged manifest, phone observation or provider
receipt to report for this candidate. iOS-specific code/config, native dependency
overlay, original full lockfile, existing profiles and server runtime are intact.
