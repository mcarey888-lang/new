# Disabled Android SDK delivery successor

## Scope and source

Original baseline: 7eae625817631be2abb446f9e776516138b1549c, including
both metadata commits after the reviewed ae0e5774 preparation.
The review archive PROVENANCE.json identifies the exact resulting original
commit/tree, before/after bytes, and final test source. No rewritten history.

This delivers the authenticated server-to-SDK authorization implementation,
not a completed installed native integration. All measurement release locks
(AppsFlyer client/server and existing direct OpenAI client/server) remain false.
Nothing is activated by adding a credential.

## Attribution and the free plan

Owner-observed account evidence on 2026-11-12:
registered uk.summitready.app, GBP, Europe/London; active Welcome Plan with
12,000 remaining units for 2026-11-12–2027-11-11; no upgrade.
Premium APIs expire 2026-12-11. Owner-supplied official account guidance says
untouched Welcome falls back to Zero. These facts supersede the earlier
unknowns about registration and allowance existence. They do not prove behavior
at quota exhaustion or availability of every integration on Zero.

The previous preparation required independent server attribution lookup before
any lifecycle delivery. Such premium Pull/Push/raw-data API access is not
established beyond the trial; no accessible read-only account evidence proves a
permanent free server attribution-proof API. This successor DOES NOT use one.

Instead the server authenticates business facts, and the AppsFlyer SDK/provider
attributes SDK events itself. An SDK UID or GCD hint is NOT server-verified
attribution. Responses explicitly say mmp-decides, not ChatGPT-acquired.
Organic/unknown users may have consented business events within AppsFlyer;
they must NOT become ChatGPT acquisition postbacks. Before activation the
OpenAI integration must forward only partner-attributed users/events, never
organic/all-media sources. Native install is automatic SDK attribution, not a
fabricated manual app_installed event.

Normal SDK logEvent needs no server S2S key, premium attribution API, paid
RevenueCat integration, or expiring premium feature. This is an architectural
dependency statement, not an assertion of this account's feature entitlements.
The older unmounted S2S DTO/preparation remains for history/tests and is NOT
selected by the new routes. No extra direct OpenAI route is enabled.

Retained official public evidence:
generated-artifacts/appsflyer-preparation/public-research.json and the prior
APPSFLYER-ANDROID-PREPARATION.md. No new provider requests were made.
Relevant official pages: AppsFlyer ChatGPT integration article
48439655791249, AppsFlyer React Native repository SDK7 migration/Expo guide,
and AppsFlyer pricing. Do not substitute SDK6 examples for the real SDK7 core.

## Actual implemented connection

* POST /api/appsflyer-measurement requires Clerk authentication. Guest, disabled
  release, malformed consent and missing app/product mapping cause no state or
  user lookup. Owner comes from Clerk, never the body.
* Uses existing measurement store's transaction/advisory/row locks, global
  install/payment claims, privacy-erasure fence and JSON namespace. No schema
  changes or runtime DDL. No database was accessed for this task.
* Monotonic consent ordering and sticky withdrawal remain; consent need not be
  seven days old or newer. Conversion facts still expire after seven days.
* Server-created registration time, recent enrollment, stable IDs and verified
  RevenueCat webhook facts authorize at most one registration and first eligible
  positive payment. Returning accounts cannot register again.
* POST /api/appsflyer-measurement/revenuecat requires independent constant-time
  webhook authentication before parsing or storage. Valid processed/duplicate/
  permanently ignored receipts return HTTP200, not202; actual failures503,
  bad auth401, invalid input400, disabled404.
* The four owner-verified public Android product identifiers and RC app ID are
  fixed configuration, not invented credentials. No webhook has been configured.
* Trials, ordinary renewals, free/promotional/family/sandbox/wrong-store or
  cross-account receipts are excluded. Explicit first positive trial conversion
  qualifies. Refunds cancel a pending event but cannot retract an attempted SDK
  event. This is first eligible gross paid receipt, not net revenue or an
  independently audited lifetime payment history.
* Webhook queues only. No receipt or provider sends an event in the background.
  Current authenticated consent confirms and durably reserves the event before
  the response. Server response loss produces loss, not automatic duplicate
  delivery. attempted means reservation, NOT Apple/Play/provider delivery.
  The subsequent committed-dispatch correction described in
  APPSFLYER-COMMITTED-DISPATCH.md also moves the reusable sender out of the
  reservation callback; UPDATE/save alone must never authorize dispatch.
* Generated OpenAPI client sends original consent time, local install time and
  SDK UID with an explicit captured-owner bearer token; checks owner/currentness
  before/after async token work. No email/contact/GPS/fitness data is included.
  Local install time is advisory, not server-attested.
* Real installed JS core logEvent is invoked only for a fresh same-generation
  response, with stable event ID, original occurrence time and approved payment
  fields. No other server/customer payload fields reach the SDK. SDK timestamps
  the delivery itself; sr_occurred_at preserves business occurrence, and does
  not pretend to backdate the native SDK envelope.
* App foreground/network/privacy observation can retrieve a newly queued
  payment while the one-shot native controller is still live. GCD source proof
  is not needed. A withdrawn choice can upload its tombstone without loading
  native code or reading installation identity.

## Native and privacy limitations — not completed claims

No react-native-appsflyer native package/plugin was installed. The environment's
Expo library policy disallows adding a non-Expo-Go native dependency. The real
7.1.0 JS core already installed is exercised with a synthetic RPC transport;
this is NOT native Android proof. The native loader remains explicitly
unavailable and no source switch may be flipped to present it as working.
There is no production native driver, signing/config change or device build.
Package manifests/lockfile, Expo config, iOS behavior and AD_ID permissions were
not changed. Login, purchasing and recording never await optional measurement.

The one-shot quarantine intentionally refuses SDK restart after consent
withdrawal, account switch, offline interruption, failure or process restart
following startup. This sacrifices coverage/late payments rather than resuming
an unproven native cache. It is a documented intentional limitation, NOT
reliable multi-session conversion tracking. No native queue purge, consent
race after native acceptance or provider erasure guarantee can be established
from JS mocks. All partner sharing remains blocked with partners:["all"].

Authenticated endpoints still require installed-device/app attestation if the
threat model requires rejecting arbitrary authenticated clients; Clerk and
RevenueCat verify owner/business facts, not that this is an untampered native
app. Server does not claim the supplied UID/source is independently attested.

Retention compacts optional AppsFlyer state after 90days, preserving minimal
ordering/dedup tombstones until account erasure. Existing account deletion
removes the shared row/claims under its erasure fence. Those mechanisms were
tested in the earlier preparation; this turn did not access any database.
Actual AppsFlyer erasure and stopping SDK automatic collection remain external
activation gates, never represented as solved by local tombstones.

## Tests and activation dependencies

Fresh commands/exit codes/source revision/log hashes are in archive receipts.
Real Express HTTP tests use loopback servers with synthetic auth and memory
state. Real SDK core tests use synthetic RPC; no provider/customer events.
Existing directly changed service/controller/privacy regressions are included.
TypeScript and contract generation are checked; no native/cloud build.

Still required before a separately authorized activation:
1. Native dependency/plugin linking in an allowed native build environment;
   inspect merged Android manifest with AD_ID excluded. Preserve Expo Go,
   installed iOS startup and secure-store/backup behavior.
2. Verify actual native init-before-consent, queues/stop/withdrawal/restart,
   account-switch/delete and SDK data/identifier collection on a device.
   Decide explicitly whether limited one-shot coverage is acceptable; do not
   silently enable repeated sessions to improve counts.
3. Provider privacy/erasure and attributed-only postback configuration; verified
   provider-generated OpenAI link. Keep campaign/link/budget unchanged until
   approved. No direct Play oppref macro is assumed.
4. Verify free feature/allowance and quota-stop/fallback behavior, especially
   after premium expiry. No account upgrade, purchase or live sharing approved.
5. Securely configure independent RevenueCat webhook authentication when
   separately authorized; existing CAPI key is unrelated and is not requested.
6. Apply supported existing measurement schema/release operations only with
   separate permission; verify running backend and build identity. This source
   change deploys neither server nor client.
7. Only after the above, review activation source locks and tester/device
   validation. There is no claimed working install-to-paid attribution today.
