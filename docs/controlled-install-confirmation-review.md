# Controlled Android trial: processed-install gate

## Exact scope and identity

Reviewed source baseline: a4f06a421baa19437858b8631476ad4edd3dedd9.
Editor parent: 72fed47600ba0dae99829e3fa09adf3941e42b2c (attachment metadata only).
The fresh package's IDENTITY.json records the full candidate, original parent and
tree. Existing history, prior packages and owner work are retained.

This is source/export preparation, NOT permission to build, deploy or transmit.
The owner's AppsFlyer dashboard is signed out; the owner has been asked to log in.
No provider record or account was accessed here. Campaign status is UNKNOWN:
do not repeat the stale paused-campaign assertion. Campaigns/budgets were not
inspected or changed.

## Demonstrated gap and correction

The previous client could bind the SDK ID and flush a newly created registration
immediately. Its 15-second throttle did not postpone the initial request. The old
local HTTP test acknowledged a flush after only 100 ms of synthetic time.

AppsFlyer documents install processing of 20–30 seconds OR MORE and warns that
earlier S2S events can become unattributed organic. Native startup/UID acquisition
is not processing proof. API HTTP 200 performs only minimum validation.

The corrected server now requires BOTH:

1. A 60-second minimum after its first successful SDK-ID binding, with a valid
   server startup anchor. Repeat binding cannot reset the anchor. Old stored
   trials missing anchors fail closed and require new enrollment.
2. An existing-authorized administrator's explicit attestation to the actual
   processed install AND actual media source seen in AppsFlyer. It must match the
   exact run, Android build and domain-separated SHA-256 of the observed SDK
   install ID; media source must be a separately permitted partner.

Sixty seconds is only a conservative minimum, NOT a guarantee of processing.
Time alone never releases events. The operator must wait longer if the install
has not appeared or its source is missing/organic/unattributed. No app button,
client timestamp, account creation, SDK callback or HTTP success can confirm it.

Confirmation is a HUMAN ATTESTATION, not an independently verified provider API
receipt or proof of downstream partner receipt. Its status is deliberately
`operator_install_confirmed_not_partner_receipt`. Operator truthfulness remains
an explicit trust boundary; do not confirm from a guess or copy a server hash
without independently matching the actual provider install.

Pending registrations and authenticated sandbox facts retain their original
timestamps. Holds consume no attempt/dedupe marker. Confirmation itself does not
send, grant consent, extend expiry, restart native collection or replay an old
queue. A subsequent fresh eligible foreground client request may flush. The
server rechecks enrollment/device/account/session/choices/expiry/provider config
and install confirmation before reservation and immediately before delivery.
Withdrawal/account switch/expiry still blocks; already-received requests cannot
be recalled. Failed/ambiguous sends are not acknowledged or automatically retried.

The sandbox ledger remains separate from genuine subscriber results. No live
payment, revenue value, trial start, renewal, restore or complimentary access is
promoted to a genuine new payer by this change.

## Practical operator procedure — after receiving settings are reviewed

All commands below are owner-local review tools, not build commands. Use the
existing administrator credential securely in its existing local environment.
Never paste credentials or SDK identifiers into chat, logs or command arguments.
Tools default to dry-run; --execute is an explicit authenticated operator action.
No such executed action was performed in this preparation.

1. Finish provider/credential checks below BEFORE any native build. Verify the
   source and complete native-input package; no build number was reserved here.
2. After a separately authorized internal build, use the exact paired phone and
   expiring enrollment from the existing approval procedure. Only explicitly
   chosen partners are eligible. No choice grants another partner or public
   permission. Firebase stays independently consent-controlled.
3. Use a verified eligible partner click and Play INTERNAL installation where
   supported. A manual store open, device model or generic Test-source link is
   not ad acquisition; one install cannot establish two acquisition sources.
4. Start the explicitly approved native test once. Native resolution is NOT
   install receipt. The operator can inspect its private status with:

   node scripts/src/confirm-controlled-install.mjs --inspect --endpoint "$REVIEWED_API_ORIGIN"

   Only after checking the intended service, add --execute. This GET requires
   the existing admin authorization. It returns a commitment and bounded run/
   build/timing status, NEVER the SDK ID, account/session, proof or dev key.
5. In the logged-in AppsFlyer dashboard, find ONLY the designated test install
   using an available supported report. Independently match its exact SDK install
   ID, package uk.summitready.app, actual media source and intended test click/
   campaign context. Reports unavailable without advertising IDs are NOT
   magically supplied by this tool. Do not use unrelated customer records.
6. After the minimum hold, if the actual install AND attribution are visible,
   feed that exact observed install ID through private stdin (not an argument)
   and run:

   node scripts/src/confirm-controlled-install.mjs --confirm --run "$TRIAL_RUN" --build "$EXACT_BUILD" --media-source openai_int --sdk-id-stdin --install-seen --attribution-seen --endpoint "$REVIEWED_API_ORIGIN"

   Replace media source with reddit_int only for an actually observed Reddit
   install. The tool hashes stdin locally, never prints the identifier and sends
   only its commitment. Add --execute only after the observation is genuine.
   If mismatched, expired, unconsented, too early or unreviewed, confirmation fails.
7. Prefer confirming before fresh owner registration. An earlier consented
   registration may remain pending until confirmation, retaining its actual
   server-created timestamp. Returning login must create no registration.
   Remain in the same active trial/session and foreground to request handoff.
8. Check AppsFlyer actually RECORDED each named `sr_test_*` event and associated
   it with that processed install/media source. Then separately check actual
   partner receipt and agreed report exclusions. HTTP 200 alone is not enough.
9. Sandbox checkout requires BOTH verified Google Play license-tester membership
   AND an explicitly marked TEST payment method. Internal-track membership alone
   is insufficient. Stop if a real charge could occur. Only the authenticated
   genuine sandbox receipt can queue the test purchase; no fabricated receipt.
10. Test withdrawal (including offline), expiry, account/session switch and
    relaunch. None may release old events or resume native work. Repeat
    confirmation must not extend expiry; repeat flush must not duplicate.

## Remaining prerequisites — not silently satisfied by this package

- Owner login to AppsFlyer and actual credential/receiving-setting verification.
  Registered workspace secret names contained no AppsFlyer alias during the
  preceding read-only inspection. Existing owner-local credentials may exist:
  reuse them securely, never create or ask for replacement values in chat.
- Correct app-specific SDK and S2S credentials and trusted RevenueCat SANDBOX
  webhook authorization/delivery to a reviewed deployed API. Existing direct
  OpenAI/Reddit CAPI keys are not AppsFlyer credentials.
- Reviewed full integration inventory, allowance/cost bounds, independent partner
  filters, receiving mappings and report exclusions. The controlled server
  source lock remains FALSE and its actual integration inventory remains empty.
- Supported visibility of the install attribution without advertising IDs.
  If no such report is available, do not confirm; report that exact capability
  blocker. Premium raw exports are not assumed necessary.
- No isolated AppsFlyer-to-partner sandbox was established. In particular, do
  not map a sandbox receipt into genuine Reddit purchase/subscriber conversions.
  Test prefixes alone do not guarantee partner reporting exclusion.
- A supported eligible click, whose availability/campaign status is not assumed.
  No campaign, provider, secret, budget or deployment settings changed here.
- Existing deployment, privacy erasure/retention and native queue/backup checks
  from the previous review still apply; this timing correction does not certify
  native behavior or create provider evidence.

## Executed verification

- 103 focused server checks passed in two files. This includes the corrected
  real loopback-HTTP synthetic flow and service cases covering early hold,
  elapsed-time-only rejection, wrong run/build/install/source/attestations,
  authorized confirmation, no automatic dispatch, unchanged timestamp, one-shot
  send, consent/expiry/account isolation, commit failure, clock rollback,
  old-schema denial, sandbox hold and secret-free operator status.
- Server and mobile TypeScript passed after OpenAPI codegen/shared declarations.
- Operator script syntax and no-request/no-stdin/no-credential dry run passed.
- No unaffected mobile suites were repeated. Previous receipts remain historical.
- All test identities/receipts/transports were synthetic. The local HTTP server
  is not a provider, device, production database or entitlement test.
- No native build/prebuild, upload, provider event, real tester enrollment,
  customer record, production restart, migration, remote push or iOS edit.

## Export boundaries

The review ZIP contains exact before/after/diff/hashes and these fresh receipts.
The separate complete Android-input ZIP reads the preserved candidate's tracked
mobile/workspace dependency closure, retains the FULL lockfile and patches, and
applies the historical reviewed overlay exactly once in memory:
be50c05f058ea9cb631ce473c3df0eadb387ba7add9c3bec45246457209e30c3.
No dependency or native overlay is applied to the editor.

Only the exported measurement-internal Android profile additionally enables
EXPO_PUBLIC_CONTROLLED_MEASUREMENT_TEST=true. Public release locks remain false;
the server still refuses native authorization until its receiving config is
separately reviewed. Production/iOS profile settings and all other source remain
unchanged. No new build number is selected or signing/native manifest claimed.
The ZIP is complete source input, NOT a build authorization or delivered binary.
