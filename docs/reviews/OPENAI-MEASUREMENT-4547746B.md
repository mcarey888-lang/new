# ChatGPT advertising conversion preparation — DISABLED

Original baseline: `4547746b310d2ba42822c4dafd5a1ce48d968cce`.
The private delta manifest identifies the exact original result commit and tested tree.
This change adds no live measurement, production migration, provider setup or new hosted service.

## Implemented boundaries

- Separate, initially-off **OpenAI** opt-in. Existing Reddit consent is not extended.
  OpenAI choice/generation is tied to the authenticated owner; another account
  cannot use it. Essential children render without waiting for measurement.
- An installed Android adapter uses Expo Application's Play Install Referrer
  and installation-time APIs. It extracts exactly one `oppref`, URL-decodes once,
  preserves the opaque value and ignores Reddit/UTM substitutes. No GAID,
  browser fingerprint, email hash or other guessed attribution fallback.
- The ordinary generated API client carries this captured owner's bearer token,
  abort signal and redirect refusal. Delayed native/token work is fenced after
  account changes, withdrawal and unmount. Preference writes must settle first.
  Native redirect behaviour and actual Play reference preservation are not proven.
- A Clerk-authenticated optional intake checks consent version/generation,
  timestamps and original installation reference. Consent revocation supersedes
  stale grant requests. Native install facts remain client-reported, not
  cryptographic store attestation. Only opted-in, signed-in Play installations
  with an available original reference are eligible; this is not every download.
- Registration uses server-fetched Clerk creation time, never a client login
  flag. Only this installation's new account, created within ten minutes before
  the first grant, is counted. The consent copy explicitly covers this onboarding
  installation/registration. No historic account backfill or fabricated timestamps.
- A separately authenticated RevenueCat webhook queues a paying-acquisition
  milestone only for the configured app/products, PRODUCTION/PLAY_STORE,
  positive actual purchased-currency amount, NORMAL paid period and
  INITIAL_PURCHASE (or explicitly `is_trial_conversion` first paid renewal).
  Ordinary renewals, trials, intro/promo offers, free/family/test/sandbox access,
  transfers/ambiguous Clerk aliases, stale receipts and returning accounts
  without new-registration evidence are excluded. This deliberately undercounts
  ambiguous/older-account first payers rather than claiming unproved first sales.
- RevenueCat webhook bodies are whitelisted; subscriber attributes/contact
  details are neither stored nor forwarded. No purchase/entitlement logic changes.
  Original customer identity must match the established authenticated Clerk owner.
- Webhooks **only queue**. A later current authenticated client opt-in confirmation
  is required to flush. An offline withdrawal cannot trigger delivery through a
  webhook. If no later confirmation occurs within the permitted window, no send.
- Owner-locked PostgreSQL checkpoints retain stable event IDs after lost
  acknowledgements. The CAPI ID is deterministic per owner/milestone; claims
  prevent an installation or transaction being reassigned to another owner.
  At-least-once retries use the same ID for OpenAI deduplication, not a claim of
  exactly-once networking. Sent payloads are discarded.
- Cancellation/refund/expiry suppress pending positive payments, including
  out-of-order events. Already delivered conversions cannot be recalled by
  consent withdrawal; no unsupported negative/refund CAPI event is fabricated.
  Future refund reconciliation with Ads Manager is an external activation gate;
  gross paid conversions must not be described as net revenue or active subscribers.
- Dedicated bounded lazy measurement connection pool; missing schema fails closed.
  Non-waiting existing erasure advisory lock + deletion-job check prevent late
  writes from reviving a deleting/deleted owner's measurement. Failed rollback
  connections are discarded. Account cleanup removes both optional measurement
  tables and records OpenAI provider follow-up; provider erasure is not promised.
- Outgoing payload whitelist: hashed event ID, type, actual event timestamp,
  action source, original `oppref`, opt-out flag and minimal plan/value/currency.
  No raw account ID, name/email, IP/UA, GPS, readiness, fitness or coaching content.
  `oppref`/event hashes remain pseudonymous personal data, not anonymous data.

## Hard activation locks

Both mobile and server contain `OPENAI_MEASUREMENT_RELEASE_VERIFIED = false`.
Adding a credential or toggling an environment value cannot activate this source.
No disabled request may access measurement data, Clerk user lookup or CAPI.
The mobile disabled wrapper does not read Play referrers or request tokens.

After independent review and separately authorised activation, the server would
also require these **names only** (no values are part of this review):

- `OPENAI_MEASUREMENT_ENABLED`
- `OPENAI_ADS_PIXEL_ID` — WEB data-source Pixel ID
- `OPENAI_ADS_CAPI_KEY` — dedicated server-only measurement credential, NOT the AI API key
- `OPENAI_ADS_RC_WEBHOOK_AUTH` — separate long webhook authorization secret
- `OPENAI_ADS_RC_APP_ID`, `OPENAI_ADS_PRODUCTS` — exact approved store app/product allowlists

`lib/db/migrations/20261111_openai_measurement_PREPARED_ONLY.sql` is source only.
It was applied **only** to a newly created disposable Unix-socket-only synthetic
PostgreSQL cluster in tests, never an existing development/production database.
No automatic DDL/schema fallback exists in the application.

## Actual checks / reproduction

Final private receipts record commands, exact tested revision/tree, times,
exit codes, raw output and hashes. Reproduce in the same workspace layout at
the manifest's original result revision with the locked dependencies installed:

```sh
PRIVACY_DISPOSABLE_DB_TEST=1 pnpm --filter @workspace/api-server exec vitest run \
 src/__tests__/openaiMeasurement.test.ts src/__tests__/openaiMeasurementRoutes.test.ts \
 src/__tests__/accountDeletionSafety.test.ts src/__tests__/accountDeletionFlow.test.ts \
 src/__tests__/accountDeletionDisposableDatabase.test.ts

pnpm --filter @workspace/summit-ready exec vitest run \
 utils/openaiMeasurement.test.ts utils/openaiMeasurementMounted.test.ts \
 utils/privacyRuntime.test.ts utils/privacyConsent.test.ts \
 utils/subscriptionIdentity.test.ts utils/subscriptionListenerMounted.test.ts \
 utils/clerkTokenCache.test.ts utils/clerkStartupFallback.test.ts \
 utils/clerkPasswordSignIn.test.ts utils/membershipTrial.test.ts \
 utils/membershipJourney.test.ts --maxWorkers=2

pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/summit-ready run typecheck
git diff --check
```

The PostgreSQL tests require existing `initdb`/`pg_ctl` executables. They create,
stop and remove a new /tmp cluster; no DATABASE_URL connection is used.
Other provider/auth/SDK/data boundaries are synthetic. No store, device,
Clerk service, RevenueCat service or OpenAI event call was executed.

Early development runs caught a future purchase fixture predating its synthetic
consent grant and missing explicit pg dependency/types; both were corrected.
The broader regressions also exposed stale existing test fixtures: Node's
missing React Native `__DEV__`/path-alias setup and an assertion predating the
owner-approved expedition training-import option. Only those tests were corrected;
the intended product/subscription/training behaviour was retained.

## Remaining acceptance gates — not a release-readiness claim

1. **Real Play handoff:** with separately authorised internal Android build/test,
   prove an actual ChatGPT ad preserves the original `oppref` through Google Play
   to `getInstallReferrerAsync`; verify installation timestamp and native redirect
   behaviour. Direct Play ads with no preserved referrer produce no attributed
   events. No claim that a newly invented reference repairs historical clicks.
2. **New Android binary:** this changes native dependency declaration and consent/
   startup code. Existing installed store binaries do not contain it. No build or
   upload is authorised/performed by this preparation.
3. **Provider setup/review:** owner creates the WEB data source separately and
   supplies server credentials through secure settings only. Verify the actual
   RevenueCat webhook payload, authorization, app/product mapping, trial
   conversion/refund behaviour and canonical Clerk identity. No client key.
4. **Data activation:** separately review/apply the prepared schema, set a bounded
   retention/cleanup policy for inactive consent/reference records and provider
   follow-up, and validate isolated delivery/deduplication before removing either
   source lock. No background worker/hosting was created.
5. **Privacy operations:** approve OpenAI-specific disclosure, consent and erasure
   handling, including offline withdrawal limitations and already delivered data.
   Settle post-delivery refund reconciliation before using paid events for
   financial reporting or paid-ad optimisation.
6. **Runtime:** independently identify deployed backend source/schema and run
   authorised device/provider validation. Editor/source tests do not prove these.

Official references reviewed:
https://developers.openai.com/ads/conversions-api
https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields
