# AppsFlyer Android measurement — default-off source preparation

Original clean baseline: `e093268f50fdad56937b77744b60b76ef64256ea`,
branch `claude/route-map-server`. Reviewed OpenAI candidate
`ac6e26328ce521b96cc9fc3a1ba9bb0df7c54ae2` is an ancestor. The private manifest
records the exact result/tested revision, original tree, patch and entry hashes.

## Status: preparation, NOT a working/activated provider connection

No AppsFlyer account or provider configuration was created/changed. No native
SDK is linked, no advertising permission is added, and no live conversion or
provider-validation request is made. Public documentation/npm research and
synthetic RPC/PostgreSQL tests are not account, hosted or device validation.

**Installed:** JS-only `@appsflyer-sdk/js-core-plugin` **7.1.0**, exact version,
no transitive dependencies, no native module/config plugin. The lockfile delta
is only that dependency. Install scripts were disabled.

**Selected native counterpart, NOT installed:** `react-native-appsflyer`
**7.0.4**, published peer RN >=0.76 and dependency core 7.1.0. Project RN is
0.81.5 and New Architecture is enabled. This establishes static compatibility,
not a successful native build. No Expo, React Native, Clerk, RevenueCat, Firebase,
EAS identity/profile, existing ad destination or budget is changed.

### Implemented source

- New AppsFlyer-specific, owner-bound/versioned consent in the existing privacy
  screen. Earlier OpenAI/Reddit/Firebase grants do NOT authorize it. Saving the
  new purpose withdraws legacy direct reporting permission, rather than granting
  both routes. Direct sender source locks remain false and byte-identical.
- Persisted withdrawal ordering and fail-closed write handling; changing unrelated
  privacy choices does not re-date an unchanged AppsFlyer choice.
- An app-tree observer returns before storage/native/network observation under
  its false source lock. Essential children are never gated or awaited.
- A separately testable controller against the **actual 7.1.0 JS core** delays
  even SDK loading until explicit consent, owner, online installed-Android scope,
  approved native/privacy/erasure/partner checks and unexpired free-usage evidence.
- Uses SDK **7.x** object APIs and manual session-ready startup, not obsolete
  `initSdk`, `manualStart`, positional callbacks or 6.x stop semantics.
- No SDK logEvent, purchase connector, customer/contact attributes, location,
  additional data or advertising IDs. No client payment-success analytics.
- Synchronous invalidation/abort and stop on withdrawal, logout/account switch,
  offline transition, deletion/unmount or failure; late journal/import/UID/session
  work cannot resume. A persistent one-shot/quarantine journal prevents automatic
  restart/regrant of a previously touched native queue.
- Prepared server factory: server-authenticated owner, independently verified
  OpenAI first-install binding (not a trusted client GCD flag), actual Clerk
  creation time, RevenueCat receipt eligibility and stable once-only milestone
  IDs. Missing app/product configuration fails before data/provider work.
- Only registration and FIRST positive production Play subscription are prepared.
  Normal renewals, trials, free/promo/family/sandbox/other apps/products/ambiguous
  aliases/re-engagement/organic/unknown installs are not new paid acquisitions.
  A verified positive first trial conversion is eligible, not the free trial.
- Receipt handling only queues; a current authenticated consent confirmation is
  required to attempt delivery. Day-eight first payment works without re-dating
  day-zero consent. Newer delayed withdrawals win; stale grants cannot revive
  retired acquisition. Event freshness remains seven days.
- Minimal S2S DTO with stable `af_customer_event_id`, original UTC event time,
  exact currency precision, no raw transaction/contact/health/activity values.
  Preparation blocks ALL partner sharing (`sharing_filter: all`).
- A storage adapter reuses the reviewed owner row/advisory locks, erasure ledger
  and global claims in existing JSON storage. No table/DDL change. Cleanup now
  also recognizes the optional AppsFlyer namespace, strips UID/value payloads
  after 90 days and retains ordering/deduplication tombstones.

### Intentionally UNCONNECTED / activation-blocking code work

The new server factory is **not mounted** into an HTTP route or RevenueCat
webhook, and has no HTTP sender. Existing receipt authentication/acknowledgements
remain unchanged. Its authenticated-webhook argument is a trusted-caller contract,
not new verification of a real provider signature. Tests cover that contract;
they do not prove a new HTTP/webhook integration.

The app observer deliberately has **no native driver** and **no server binding**
fallback. They throw explicit unavailable errors if ever reached; all source
readiness guards remain false. The new consent can be recorded but authorizes
no present collection. These are source-preparation boundaries, not features
claimed ready for real measurement. Native linking, server identity verification,
transport/routing and provider configuration still require a reviewed successor.

## Pricing: approval is NOT permission to incur overages

Official pricing retrieved **2026-11-12 UTC**:

- Zero: free, explicitly **not suitable for paid activities**.
- Welcome Package: **12,000 conversions in the first 12 months** (not monthly).
- Growth: pay-as-you-go; **$0.07/conversion after Welcome Package**.
- Select premium features, including Raw Data API, have a **30-day trial**.
- Organic actions are not billed conversions; installs/re-attributions/
  re-engagements can consume conversion allowance.

No account-specific eligibility, remaining quota, expiry, enforceable billing
cap, automatic paid continuation or partner/S2S/free-plan entitlement is verified.
The S2S reference explicitly lists a 403 for Zero attribution events.
An expiry/flag in this app is NOT a global usage cap: other installations and
SDK-generated sessions also exist. Do NOT enable without provider/account proof
of no paid upgrade/overage, appropriate account-wide monitoring and a hard stop.
No free account/credit/payment method/upgrade has been created or selected here.

## Provider-supported link handoff — do not change current ads yet

The official integration names **ChatGPT Ads (OpenAI)**, integration ID
`openai_int`. Provider-generated single-platform/OneLink destinations are supported.
For the approved Android app, generate the link in that partner's attribution tab.

The partner guide explicitly documents these **Tracking parameters**:

```text
af_partner_account_id={ad_account_id}
af_c_id={campaign_id}
af_adset_id={ad_group_id}
af_ad_id={ad_id}
clickid={oppref}
```

These are documented **partner-link** macros, not invented direct-Play macros.
Put them in Ads Manager's Tracking parameters, not the destination field.
Use the actual provider-generated URL as destination only after authorization.
Do not manufacture a click ID, re-label the SDK UID as oppref, or infer attribution
from a campaign name. An install without verified provenance stays unattributed.

The local helper validates an explicitly approved provider host, `openai_int`
and expected Android path and preserves input bytes. It makes no request and
does not prove the OneLink's remote configuration/account ownership/redirects.
Opaque short links, custom domains or redirect overrides that cannot satisfy
the checks require separate review; they do not silently pass. SDK conversion
data is only a hint; server verification must establish actual attribution.

## Privacy, native manifest and provider limitations

- Native linking is withheld to avoid silently adding the SDK's AD_ID permission
  or changing Expo Go startup. Before linking 7.0.4, explicitly block
  `com.google.android.gms.permission.AD_ID` in Android's merged manifest and
  inspect the full native dependency/permission/backup diff. No prebuild here.
- Even ID-limited attribution uses an AppsFlyer install identifier, device/OS
  information, network IP and install/event times. Do not describe it as anonymous.
  The product already has GPS permissions: verify that the selected native SDK
  cannot collect location/activity through any automatic path. The JS code never
  passes those values, but that alone is NOT native collection proof.
- 6.x `disableAppSetId`/IMEI advice must not be assumed to apply to 7.x. Current
  core has no matching AppSet-ID disable method. Native collection inventory,
  ID exclusions and store Data Safety/privacy disclosures need review.
- SDK stop is not proof of erasing old queued data. No supported general native
  cache-purge guarantee was established. This controller never resumes a touched
  queue after withdrawal/account switch/process restart; that intentionally
  sacrifices repeat-session measurement. Do not enable repeat startup until a
  supported, verified privacy-safe implementation is available.
- A resolved SDK event promise means queue acceptance, not provider delivery.
  No SDK custom event queue is used here.
- General mobile S2S idempotency was NOT established. The guide's shared event-ID
  explanation primarily describes Pixel/CAPI deduplication. Stable IDs are kept
  but not advertised as a provider exactly-once guarantee. The server reserves
  an attempt durably BEFORE sending, never retries ambiguous failures, and can
  therefore LOSE an event. Status `attempted` is NOT delivered/accepted.
- Refunds cancel pending positives; previously attempted events cannot be
  recalled through an invented reversal. Counts are first gross paid acquisition,
  not net revenue after refunds.
- Local account erasure removes owner state/claims. AppsFlyer/OpenAI historical
  data erasure requires a separately verified provider process, captured matching
  identifiers BEFORE local erasure, permissions/plan eligibility and an honest
  pending-provider follow-up. None is implemented/claimed complete for AppsFlyer.
  `erasureVerified` stays false; no new public deletion promise is published.
- Do not enable automatic RevenueCat-to-AppsFlyer purchase forwarding alongside
  this filtered first-payment path. Do not enable raw subscriber attributes,
  Advanced Matching, all-media-source or organic event postbacks. Only the one
  selected partner may eventually receive approved events. Current `all` filters
  deliberately block everyone; a blocklist is not an allowlist.

## Minimum remaining sequence (no owner question or account change now)

1. Verify account-specific Welcome eligibility and an enforceable no-overage stop;
   confirm Android partner/S2S and a durable server attribution proof method are
   included without paid features. Raw Data API trial availability is not proof
   of a lasting free verification path. If unavailable, remain off.
2. Obtain actual app/dev/S2S configuration through secure settings, never chat or
   an export. The existing OpenAI key is NOT a replacement AppsFlyer SDK/S2S key.
   No key is requested, copied, used or tested during this preparation.
3. Review/install/link native RN 7.0.4 using its current Expo guide/config plugin,
   preserving original app identity and previews. Implement/verify the native
   driver, safe ID/queue/startup boundary and provider erasure capture/workflow.
4. Supply a supported server-verified install binding, mount the consent/receipt
   adapters behind existing authentication, and wire a no-retry allowlisted S2S
   transport. It must respect exact consent generation and request cancellation.
   These are remaining CODE steps, not solved by adding keys.
5. Separately authorize schema/release operations if needed. This change adds no
   DDL; it depends on the earlier reviewed normal measurement schema and cleanup
   schedule that have NOT been applied/activated by this task.
6. Configure the actual Android partner/link and map `sr_registration` to
   `registration_completed`, `sr_first_paid` to `subscription_created`; default
   SDK install attribution handles install (do not log a second install event).
   Keep partner-only postbacks, Advanced Matching off, no automatic all-purchase
   integration, no direct sender. Do not change ads before explicit approval.
7. After separately authorized Android build/device checks and provider dedup/
   privacy/cost verification, review activation source changes. SDK 7 native,
   Play link handoff, provider processing, store disclosures and free cap remain
   unverified; there is no claim of real install/payment/tester success.

### Physical verification plan — NOT performed

After a separately authorized installed test build: decline consent and verify
no AppsFlyer initialization/traffic while sign-in, purchases and recording work.
Use an approved provider-generated OpenAI link on a fresh test installation;
verify actual install attribution rather than relying on a callback alone.
Exercise consent withdrawal while offline, queued/slow initialization, logout,
account switching, deletion and process recreation, then reconnect and inspect
whether native/provider data escapes. The current one-shot policy must remain
blocked after any such barrier; ordinary loading is not itself an error.
Returning logins/organic installs and Play license-test/sandbox receipts must
not appear as new paid acquisitions. Sandbox success is not evidence of genuine
first-payment reporting. No real purchase is authorized by this preparation.

## Official evidence, retrieved 2026-11-12 UTC

- https://support.appsflyer.com/hc/en-us/articles/48439655791249-ChatGPT-Ads-OpenAI-integration-setup
- https://www.appsflyer.com/pricing/
- https://dev.appsflyer.com/hc/docs/rn_installation
- https://github.com/AppsFlyerSDK/appsflyer-react-native-plugin/blob/master/CHANGELOG.md
- https://github.com/AppsFlyerSDK/appsflyer-react-native-plugin/blob/master/MIGRATION.md
- https://github.com/AppsFlyerSDK/appsflyer-react-native-plugin (Expo installation)
- https://github.com/AppsFlyerSDK/appsflyer-react-native-plugin/blob/master/Docs/RN_ExpoInstallation.md
- https://dev.appsflyer.com/hc/reference/s2s-events-api3-overview
- https://dev.appsflyer.com/hc/reference/s2s-events-api3-post

The older dev-hub RN API page still describes 6.x. Source/npm/types establish
7.0.4/7.1.0's different public and Android wire API. Initial synthetic harness
failures (internal AF_EVENT export, wire-param expectations, test alias setup)
and initial TypeScript narrowing corrections are retained, not called native
bugs. Final receipts include exact commands/revision, pass/fail/skips and compiler
results. No restart/deploy/native build, database migration, provider setting,
live account event, ad destination/budget or public privacy page is changed.
