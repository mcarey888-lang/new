# ChatGPT measurement operations preparation — transmission remains OFF

## Provenance / scope

Original clean baseline: `1f980b9e536271ee3a3200192dd2e1861fa6bc65`,
on `claude/route-map-server`. Its parent is verified correction
`cdafce1b67b0d424aca5556275123c5b757c770d`; intervening change is asset metadata only.
Original history and all owner work are preserved. The private delta's manifest
records the exact result/tested commit, tree, before/after hashes and receipts.
This is a delta, not a complete build input or rewritten/sanitized Git history.

No keys/settings, advertising budgets, campaigns, databases, deployments, store
builds or customer events are changed. Both client/server transmission locks stay
false. No live validation request is made during this preparation.

## Implemented retention

- Original acquisition/referrer text and pending payloads have a 90-day maximum
  acquisition lifetime, checked on actual service intake/receipt access.
- Cleanup compacts records inactive for 90 days as well. It clears click text,
  install timestamp, transaction suppression lists and all event payloads.
- It retains a compact **pseudonymous account-lifetime safety tombstone**:
  exact consent time/generation, retired/withdrawn status, three milestone keys
  and statuses, and suppression status. Existing hashed global acquisition/
  payment claims remain until account deletion. These are NOT anonymous.
- This exception is necessary: deleting ordering/milestone/claim evidence would
  allow old grants or paid receipts to produce new acquisition conversions.
  Retirement cannot be reversed by either an old request or a newly dated grant.
  Later account activity does not reset the acquisition lifetime.
- New suppression receipts use one bounded flag, not an ever-growing list.
  Once the first payment milestone exists, new transaction claims are not added.
  Normal successful first payments still use the original event timestamp and ID.
- New state is additive JSON; existing prepared tables need no new columns.
  Missing/incompatible schema fails closed. No automatic DDL.
- Existing account deletion removes both tables' owner rows/claims and records
  OpenAI provider follow-up as pending review. It does not promise external erasure.

### Scheduling, capacity and activation (not performed)

With explicit `OPENAI_MEASUREMENT_RETENTION_ENABLED=true`, API startup attempts
one bounded cleanup pass, then every six hours while that instance is running.
No timer/socket starts without this independent opt-in. A pass handles at most
100 rows, uses a separate max-one connection pool, statement timeouts,
SKIP LOCKED and the existing nonwaiting erasure advisory lock.
It cannot overlap itself; busy rows retry on a later pass. Errors log only
aggregate status/count, not underlying database/provider details.

Autoscale can sleep. Therefore in-process scheduling is **not an assured
wall-clock deletion SLA**. A separately authorized durable scheduler can run
the prepared `pnpm --filter @workspace/api-server run measurement:cleanup`
against the same approved backend settings, without booting the application.
It also performs at most 100 rows per invocation and safely exits disabled
without opt-in. Configure frequency against actual volume/backlog before
activation; no scheduler/service has been provisioned here. Cleanup is a
90-day policy target plus scheduling/lock backlog, not an invented guarantee
that an asleep server deletes at an exact moment.

## Trusted operator diagnostics and validation-only check

Two operator-only routes, mounted before Clerk/erasure/data routers:

- `GET /api/admin/openai-measurement/diagnostic`
- `POST /api/admin/openai-measurement/validate-only`

Use the existing server administrator authorization, never an app-embedded
shared admin key or ordinary member token. Missing admin config denies access;
guests/ordinary users cause zero diagnostic database/provider work.
Responses are no-store. Never put credentials in URLs, screenshots or reports.

Diagnostic returns credential/config **presence flags only**, source-lock status,
retention/validation enable flags, metadata-only schema/privilege readiness and
build-time source revision/dirty marker. Unbundled or Git-less builds report
unknown. The build marker is local build provenance, **not** a signed provider
attestation, deployed source proof or evidence of working transactions.
Readiness checks required public-schema columns/types/non-null fields/primary
keys plus each needed SQL privilege and erasure owner column. It does not read
customer rows, write data, migrate, or prove successful provider delivery.

Validation-only needs separate explicit `OPENAI_ADS_VALIDATE_ONLY_ENABLED=true`
and server-only Pixel/CAPI configuration. Its code accepts **no caller event,
reference, user, URL, timestamp or validation flag**. It always POSTs a fresh
synthetic app-installed example with `validate_only:true`, no click reference
or customer data, to the documented fixed HTTPS endpoint, with redirect refusal
and timeout. It never invokes the conversion send boundary. Responses expose
only disabled/missing_configuration/validated_only/rejected/unavailable.
The documented provider contract is that validate_only validates without saving
events. This has been tested with a synthetic HTTP boundary, not the real service.
Credentials, provider response bodies and nested errors are never returned/logged.
Neither operation removes either source transmission lock.

## Payment, refunds and erasure: actual provider limits

Metric is **one first gross paid acquisition subscription**, not active
subscribers, net revenue, repeat renewals or post-refund revenue.
Eligibility remains: exact authenticated Clerk owner/server account-creation
fact, original click provenance, separate consent generation, recent onboarding,
approved RevenueCat app/Google Play product, PRODUCTION store receipt, positive
real amount/currency, NORMAL initial purchase or genuine trial conversion.
Sandbox, free/promo/family/ambiguous identities and ordinary renewals stay excluded.
Returning accounts are not relabelled new registrations.

RevenueCat documents refunds as CANCELLATION with cancel_reason CUSTOMER_SUPPORT,
and allows null currency/price fields. The whitelist now accepts those nulls
as unknown values; they cannot become positive paid evidence. Authenticated
cancellation/refund/expiration cancels a queued unsent payment conservatively.
UNSUBSCRIBE is not itself a refund: all cancellation suppression remains
conservative and can undercount, rather than claim false net reporting.
REFUND is retained as an internal compatibility input, not claimed as a
documented RevenueCat standalone subscription event.

Already-sent milestones stay marked sent after refund or withdrawal. No negative
or fabricated CAPI event, supported delete-event API or historical correction
was found in the reviewed CAPI documentation. Provider erasure/reconciliation
still requires an agreed external process. Account deletion clears local data
and fences concurrent writes, but does not erase events from a provider by magic.
Do not use this gross acquisition metric as a net-revenue/active-subscriber KPI.

## Direct Google Play handoff — what is and is not proved

Official pages reviewed 2026-11-11:

- https://developers.openai.com/ads/conversions-api
- https://developers.openai.com/ads/conversion-tracking
- https://developers.openai.com/ads/measurement-pixel
- https://developer.android.com/google/play/installreferrer/library
- https://developer.android.com/distribute/marketing-tools/linking-to-google-play
- https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields

OpenAI describes oppref as opaque: forward the original value unchanged.
The server does not capture it automatically. Native lifecycle events use
a WEB-source Pixel ID with action_source mobile_app; no native OpenAI SDK or
native data source is required/supported by that documentation. validate_only
is explicitly documented as not saving events. The seven-day event window
remains separate from the user's consent-choice age.

Android's Install Referrer returns the referral content stored by Google Play.
The pure `openaiPlayHandoff.ts` preparation helper constructs:

1. inner URLSearchParams `{oppref: originalOpenAIReference}`;
2. outer Play details URL for package `uk.summitready.app`;
3. outer `referrer` parameter containing the encoded inner query.

It rejects missing/invalid references, never creates a click ID and never
modifies the opaque original after parsing each query layer once.
Tests cover literal +, /, =, %, &, ?, # and Unicode and malformed/missing/
duplicated provenance. No synthetic test value is a real ad-click reference.
This helper is NOT a new redirect service and is not wired into campaigns.

**External unresolved handoff:** documentation inspected does not establish a
supported Ads Manager macro that dynamically nests the auto-added click oppref
inside Play's referrer. An outer oppref on an ordinary Play URL is not proof
of this nesting. Ask OpenAI to confirm the supported direct-Play setup. Do not
invent a macro or replace the reference with a campaign/Pixel ID. If direct-Play
nesting is unsupported, a separately reviewed first-party handoff design and
an owner-approved destination change are necessary. Current UK ads/budgets
are unchanged; missing provenance remains unattributed even though CAPI offers
broader matching options.

### Physical/provider acceptance sequence (NOT performed)

1. Owner obtains supported ad-reference handoff instructions from OpenAI.
2. In a separately authorized test build, use a genuine ad click through Play.
   On device verify equality between original click reference and decoded
   Install Referrer without printing/storing it in shared logs.
3. Verify installation time, true new Clerk registration, separate opt-in,
   offline withdrawal and account switch; unavailable referrer gives no attribution.
4. Configure dedicated server-only CAPI and RevenueCat webhook authorization,
   exact app/product allowlists through secure settings; never ship them in Android.
5. After explicit authorization, apply reviewed prepared schema, deploy exact
   reviewed server and configure durable retention. Invoke administrator diagnostic;
   authorize validation-only call separately. No real conversions should be recorded.
6. Approve consent/retention/provider-erasure/refund process, authorize hard-lock
   activation as a separate reviewed source change and new Android build.
7. Only then perform approved provider/device acceptance and duplicate-delivery
   checks. No build, deploy, settings change or real event is authorized by this report.

## Reproduction

Consult private manifest/receipts for exact tested source revision, output,
counts/skips, timing and exit status. All fixtures are synthetic:

```sh
PRIVACY_DISPOSABLE_DB_TEST=1 pnpm --filter @workspace/api-server exec vitest run \
 src/__tests__/openaiMeasurement.test.ts \
 src/__tests__/openaiMeasurementConsentAge.test.ts \
 src/__tests__/openaiMeasurementRoutes.test.ts \
 src/__tests__/openaiMeasurementOperations.test.ts \
 src/__tests__/openaiMeasurementRetentionDatabase.test.ts \
 src/__tests__/verificationAdminAuthorization.test.ts \
 src/__tests__/adminKeyProtection.test.ts \
 src/__tests__/accountDeletionSafety.test.ts \
 src/__tests__/accountDeletionFlow.test.ts
pnpm --filter @workspace/summit-ready exec vitest run \
 utils/openaiPlayHandoff.test.ts utils/openaiMeasurement.test.ts \
 utils/openaiMeasurementMounted.test.ts utils/privacyRuntime.test.ts --maxWorkers=2
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/summit-ready run typecheck
```

The disposable SQL tests create/start/stop/remove a new Unix-socket-only cluster
under /tmp and use no DATABASE_URL. Its initialization is not an existing-database
migration. Unit route tests run a loopback Express fixture; no app/customer
provider is contacted. Declared generated API bindings follow the OpenAPI spec.
