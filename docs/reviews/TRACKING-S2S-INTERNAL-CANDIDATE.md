# Disabled S2S Android internal-test preparation

## Original source and scope

Baseline: `377cc333e877717eec47a8d1d335e409ca098ebd`, clean
`claude/route-map-server`, direct child of `6ab42c03d68c271536e615f213310c3ad3302e91`.
Only asset metadata was added after that reviewed candidate. No concurrent
implementation/test/build process was found. No historical tip, editor work,
onboarding screen, concept, app entitlement, purchase flow or GPS code was removed.
The final original commit and tree, full inventory and exact bytes are in the
private package's source receipt; the ZIP does not pretend to contain Git history.

## Applied behavior

- The existing authenticated AppsFlyer route and mounted Reddit route now prepare
  the same server-to-server path, in separate owner/purpose storage namespaces.
  Reddit requires `appsflyer-reddit-android-v1`; old Reddit grants do not migrate.
  Legacy Reddit **denials only** can still narrow a grant.
- With a purpose's own explicit grant, the installed Android adapter can bind the
  SDK-generated ID, install time and actual Android OS version to authenticated
  server identity. These client values are **not independently verified install,
  media-source, campaign or new-customer facts**. AppsFlyer decides attribution.
  No raw-data export or premium attribution-proof lookup is required.
- Each purpose is reconciled independently. Reddit alone can initialize the
  prepared controller; it cannot grant ChatGPT. Server relaunch confirmation uses
  only an existing exact owner/generation/time binding, without loading the SDK
  or resuming its old queue. One bounded 65-second app-server refresh allows initial
  install processing; it is not a persisted queue, timer loop or new scheduler.
- Authenticated RevenueCat first-paid receipts commit a pending fact. The receipt
  route then flushes it from the server, without another phone confirmation.
  Service/process recreation, day-eight payment and day-thirty charged trial
  conversion are exercised against the actual store with synthetic PostgreSQL
  wire behavior. A database failure between receipt commit and flush can leave
  a pending fact; a later authenticated relaunch can flush it, time window permitting.
- Reservation and privacy-check transactions must acknowledge COMMIT before
  dispatch. Failed/uncertain commits never authorize a provider call. Attempted
  events are never automatically resent after uncertain provider acceptance.
  This is at-most-once **attempt**, not exactly-once or guaranteed delivery.
- New registration is derived from Clerk's account creation time, not the screen
  or client label. No pre-consent registration is replayed. A recent new account
  can still have an eligible later **post-consent** genuine first payment.
  Returning login, restore, ordinary renewal, trial start, complimentary/offer,
  sandbox, wrong app/product, alias collisions and non-positive charges do not
  create acquired first payers. Unknown source stays MMP-decided, never locally
  labelled a verified ad acquisition. No manual install/first-open event is sent.
- Initial SDK processing has a 60-second buffer. Events outside AppsFlyer's
  documented original-time preservation window are cancelled, not re-dated:
  same UTC date, or previous date before 02:00 UTC arrival. The seven-day eligibility
  ceiling remains; provider's stricter delivery window is enforced as well.
- Withdrawal, erasure, retention and refund suppression are rechecked after
  reservation. Rejected/uncertain delivery can lose events. Refund suppression
  is conservative and does not claim historical postback correction or net revenue.

## Exact privacy / routing limits

The server can use only its last received explicit consent. A withdrawal saved
offline fences app work immediately, but a server receipt can arrive before that
withdrawal is uploaded. No implementation can infer that unsent local decision
or recall an already received provider request. The Account copy now says this.
Account changes abort pending client work and never transfer a grant, bound
identifier or authenticated receipt to the next account. Logout/account switch
does not itself represent a new person's permission or erase the original
account's last server-known choice. Account erasure fences and deletes that
account's server state through the existing deletion workflow.

Native SDK restart/queue-purge remains quarantined. This patch does NOT resume an
unproven native queue. An already established server binding can measure later
eligible receipts without restarting it. A new partner grant on a quarantined
installation without that partner's binding remains unbound/unattributed; it
does not borrow the other purpose's identifier or assume a fresh SDK install.
This intentionally limits coverage and is not presented as full native tracking.

S2S `sharing_filter` is a **block list**, not an allow list. The injectable sender
requires an explicitly reviewed, unexpired full active-integration inventory and
allowance boundary. It blocks every integration other than the requested partner.
Missing/expired inventory, missing key, wrong app or expired allowance refuses
dispatch. Production adapter remains separately hard-OFF and deliberately
unconfigured; no credential is read by this preparation.

OpenAI event names remain `sr_registration` / `sr_first_paid`.
Reddit's separately routed S2S names are `sr_reddit_registration` /
`sr_reddit_first_paid`. Existing provider mappings are NOT changed. Before any
activation, review/update Reddit mappings separately; all postbacks stay OFF.
These purpose-specific reports must not be summed as unique worldwide customers
or revenue. Canonical first-paid facts, not client clicks/MMP event totals, are
the basis for unique paying-subscriber metrics. A provider HTTP 200 acknowledges
receipt only; it does not prove processing, attribution or partner delivery.

## Authoritative public documentation inspected

- https://support.appsflyer.com/hc/en-us/articles/360009122638-About-advertiser-APIs
  explicitly lists mobile S2S as **not premium**.
- https://support.appsflyer.com/hc/en-us/articles/207034486-Server-to-server-events-API-for-mobile-S2S-mobile
  supports obtaining the AppsFlyer ID from SDK and mapping it internally; explains
  event-time rewriting and initial install-processing delay.
- https://dev.appsflyer.com/hc/reference/s2s-events-api3-post
  documents the app-specific endpoint, OS field, event values, block-list filter,
  and warns that 200 can still fail to record fully. It also explicitly lists
  `403: Zero Package does not accept attribution events`. Non-premium does not
  mean all accounts can attribute forever at no cost. The owner-observed Welcome
  allowance is retained as evidence; its eventual Zero fallback is not a future
  attribution entitlement or an account-wide no-overage guarantee.

Only public documentation was fetched. No measurement/provider account, event,
credential, customer or billing API was contacted.

## Native / build preparation, not a native build

The private package retains the already reviewed complete-workspace native patch
byte-for-byte, plus package/workspace/EAS before/after files and its original
preservation receipt. Patch applicability was checked against this source.
No dependency was installed, native project generated, or Gradle/native build run
here. The local Expo-library rule still forbids applying a non-Expo-Go native
dependency in this environment. Use the established separate owner-local build
workflow, not a partial replacement lockfile. Preserve all 15 importers, existing
Clerk patch, AppsFlyer patch and original packages.

Prepared dependency: RN AppsFlyer 7.0.4 / JS core 7.1.0. Existing Android-only
plugin, advertising-ID removal, iOS exclusion and backup rules remain unchanged.
The reviewed patch pins only the measurement-internal worker to Node 24.16.0 /
pnpm 11.4.0 and preserves unrelated ordinary production profiles. This task did
not independently reproduce a generated Gradle build. Owner-reported local
frozen install/preflight evidence is distinct from native/device evidence.

Non-secret source configuration:

| Setting | Value |
|---|---|
| App root | artifacts/summit-ready |
| EAS owner | careyappss-organization |
| EAS project | 433cf0ca-b8a7-4472-a5bf-7adadc9c38ef |
| Android package / preserved iOS bundle | uk.summitready.app |
| Version / iOS supportsTablet | 1.0.8 / false |
| Build profile | measurement-internal, extends production |
| Distribution / Android format | store / app-bundle (AAB) |
| Environment / version source | production / remote, autoIncrement true |
| Source API / Clerk / RevenueCat | summitready.uk / live / native production-store configuration |
| Prepared submission destination | Google Play internal; no submission requested |

Read-only Expo evidence: latest returned Android is completed 1.0.8(98),
`ba163654-588f-49c2-8d4d-27e55fbd704b`, measurement-internal, SDK54, store.
The API returns null Git source for it. Its previous reviewed local-source
handoff remains owner evidence, not a fresh provenance assertion. It is NOT
proof for this new candidate. No active job appeared among the three latest
returned builds; no job was started. This connector does not expose the remote
counter or signing keystore inspection, so a next unused version/signing validity
cannot be freshly certified from this response. 99 is NOT reserved or promised.
Existing 98 signing success is historical availability evidence only. No signing
key or credential was requested/read. Cloud environment overrides and backend
runtime revision are likewise not newly established by source configuration.

## Phone checklist for the next OFF-state Internal binary

1. First review this original source and apply only the included exact native
   workspace patch in the allowed local build copy. Recheck remote version and
   existing signing read-only immediately before the single authorized build.
   Do not build or upload until separately requested.
2. On the NEW installed AAB, check You → Account → Measurement test status:
   actual version/build, Ad events OFF/source locked; run local checks.
   A PASS is JavaScript guard evidence, not a network capture or attribution test.
3. Refuse usage analytics and both advertising purposes. Walk through the
   unchanged six-page onboarding, free entry, sign-in, route/workout and mapless
   hike recording; the app must remain usable.
4. In a separate pass opt into **usage analytics only** from onboarding/Account.
   Inspect only bounded funnel categories on an approved test device. Events
   before consent must not replay. Firebase usage is independent of AppsFlyer/
   partner sharing. Decline/withdraw again and confirm usage stops.
5. Toggle Reddit alone, ChatGPT alone, both, neither; all ad collection and
   reporting must stay OFF even if environment variables request enablement.
   No real purchase or partner event is needed or authorized for this checklist.
6. Airplane mode, relaunch, save/recover a free hike, change choices offline,
   reconnect; logout/account-switch and restart again. Check no account's choice
   is inherited. Core auth/GPS/purchase availability must not depend on ad reporting.
7. Native permission/backup/merged-manifest/network capture remains required:
   no advertising-ID permission, no SDK initialization/network before consent
   or under this source lock, original secure-storage/backup behavior preserved.
8. Synthetic day-8/day-30 receipts are executable local tests in the delta.
   They are NOT permission to send a real purchase/event on the phone or enable
   provider postbacks. Future activation needs approved cost protection, real
   SDK-ID/install mapping, full integration inventory, supported partner link,
   provider-erasure review and controlled native/provider evidence.

## Retained local test receipts

- Server: 120 passed / 0 failed, five relevant suites (S2S service, actual
  Express S2S routes, commit ordering, prior SDK HTTP route, later-payment
  lifecycle). Synthetic transaction wire, identities, receipts and provider.
- Mobile: 84 passed / 0 failed, six relevant controller, mounted gate, delivery,
  independent binding and withdrawal suites. No native/provider execution.
- Privacy choices and tester-status mounted components: 5 passed / 0 failed.
- OpenAPI generation plus shared-library declaration compilation: passed.
- API TypeScript and mobile TypeScript: passed.
- `git diff --check` and applicability check for the retained complete-workspace
  native patch: passed. Native dependency remains unapplied/uninstalled here.
- Earlier development runs caught two overly weak expected statuses in new
  tests (actual service correctly denied a changed generation) and two obsolete
  mounted-gate expectations (new separate grant synchronization is intentional).
  Expectations were corrected; no consent/commit safeguard was relaxed.
- A 393px web screenshot reached only the existing startup spinner, with
  React/RevenueCat browser-mode/Clerk Development warnings and no captured
  tracking exception. It is NOT an onboarding pass, native test or backend
  runtime identity check. No claim that the spinner was fixed in this task.

No deployment/restart, existing DB migration/write, provider/secret change,
cloud/native build, upload, push, campaign or budget change occurred. No live
backend identity, purchase, device or advertising success is claimed.
