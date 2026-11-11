# OpenAI consent-age correction — transmission remains DISABLED

Reviewed implementation: `01613a923c58b1d09e6c074fc1f648f79cae9607`.
Actual clean editor baseline: `b4b2a727406d5ff926ace707824715a24de2bf58`.
The intervening commit changed only `.agents/agent_assets_metadata.toml`.
It and all original history are preserved; the package manifest records the exact
new result/tested commit and tree. No reset, rewritten history or remote push.

## Reproduced before changing the service

Two tests against the actual baseline service, with synthetic clock/authenticated
owner/provider and clone-on-save state, failed exactly as independently reported:

1. Consent and registration on day zero; genuine first payment on day eight
   queues successfully, but unchanged consent confirmation returned `denied`.
2. Withdrawal chosen offline on day one, received on day ten, returned `denied`
   despite being newer than the stored day-zero choice.

The retained red receipt has **two failures / 29 filtered-out tests**. These were
intentional pre-fix reproductions, not final failures. The new test file's red-run
hash is recorded; its final version adds one further generation/time-pair test.

## Small production change: service only

- Consent timestamps are validated as positive, safe-integer, nonfuture times
  and ordered against the account's stored choice, without a seven-day age cap.
- A current unchanged consent choice may confirm a recent queued conversion
  after day seven. An older but chronologically newer offline withdrawal still
  takes effect, scrubs attribution/pending payloads, and blocks older grant replay.
- Lifecycle confirmations must match stored choice time and generation. A grant
  cannot refresh its stored generation's timestamp; a genuinely new grant uses
  a new generation and later choice time. Equal-time grants cannot revive withdrawal.
- Actual choice times, original installation/registration timestamps, original
  server grant time for an unchanged choice, event IDs and payment time are not
  re-dated. No expiry workaround or fake "consented now" refresh.
- Conversion/installation acquisition retains the **seven-day timestamp limit**.
  All timestamps must be positive safe integers and no later than server time;
  the earlier one-minute future tolerance is removed. Invalid/future installation
  inputs are denied; invalid/future receipt facts are ignored, including suppression
  receipts. Expired pending conversions are cancelled rather than re-dated.
- Owner locking, attribution claims, exact generation checks, webhook-only
  enqueueing, paid eligibility and erasure boundaries remain in place.
- Client and server source-level `OPENAI_MEASUREMENT_RELEASE_VERIFIED` locks
  remain `false`, byte-identical except for the bounded service logic above.
  No key, public Pixel ID, environment toggle or new consent can enable this source.

Test-only adjustments to the older service fixture:
its positive receipt was one second in the synthetic future; it now uses the
synthetic server's exact current time. Its regrant uses a new generation, matching
the actual privacy client. No production purchase/consent time is rewritten.

## Regression coverage and receipts

`openaiMeasurementConsentAge.test.ts` exercises the two reproductions, late
withdrawal/regrant ordering, stale/equal-time replay, exact generation/time pairs,
account isolation, original timestamps, duplicate intake/receipts, exactly one
eligible recent payment, the inclusive seven-day boundary, expired queued events,
and invalid/future consent, installation and payment timestamps.

The package includes final raw receipts with exact tested revision/tree, commands,
exit codes, per-file hashes, and original source/diff bytes.
Synthetic boundaries only; no live Clerk/OpenAI/RevenueCat/customer calls.

```sh
pnpm --filter @workspace/api-server exec vitest run \
 src/__tests__/openaiMeasurementConsentAge.test.ts \
 src/__tests__/openaiMeasurement.test.ts \
 src/__tests__/openaiMeasurementRoutes.test.ts
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/summit-ready exec vitest run \
 utils/openaiMeasurement.test.ts utils/openaiMeasurementMounted.test.ts \
 utils/privacyRuntime.test.ts --maxWorkers=2
```

No schema changes, migrations, database writes, builds, store uploads, billing/
provider/secret changes, production deployment or live transmission were performed.
Disposable PostgreSQL tests were not rerun: persistence adapter/schema are
unchanged; their earlier results remain historical evidence, not this run.

## Actual ChatGPT direct-to-Play reference handoff: UNVERIFIED

Required chain:

1. ChatGPT produces the genuine click-specific `oppref`.
2. A **supported, verified** ad-link handoff preserves that exact opaque value
   inside Google Play's encoded `referrer` query parameter.
3. Google Play records that installation's referrer.
4. The installed Android app reads `getInstallReferrerAsync`, extracts exactly
   one original `oppref`, and (only after separate consent and authorised
   activation) presents it to the authenticated measurement endpoint.

An outer `oppref` on an ordinary Play URL is NOT evidence that Google Play stores
it in Install Referrer. The public WEB Pixel ID is a data-source identifier,
not a click reference or proof of this chain. We have no supported end-to-end
ChatGPT-to-Play-to-installed-app receipt, device test or documented active link
configuration establishing this handoff. Do not invent a macro, identifier,
redirect service, or claim all direct-Play installs are attributable.

If the ad platform cannot demonstrably populate/preserve Play's referrer directly,
the owner needs a supported handoff design reviewed separately; no such redirect
or service is added here. Until original provenance is genuinely available,
missing `oppref` remains unattributed and nothing is sent.

## Remaining activation gates

- Separately authorised physical Android/Play handoff and native behaviour tests;
  the existing client code still needs a new binary before any future activation.
  This correction itself changes no native dependency/UI/startup/build configuration.
- Dedicated server-only measurement credential and verified source/webhook/
  product/identity configuration, supplied only through secure settings.
- Separate consent/disclosure, retention, provider-erasure and post-delivery refund
  reconciliation review; already delivered events cannot simply be recalled.
- Explicit review and authorisation before schema/backend rollout or changing
  either hard-off source lock. This is not a production-readiness claim.
