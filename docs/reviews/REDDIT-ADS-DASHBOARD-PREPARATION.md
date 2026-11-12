# Reddit safety and private Ads dashboard

Original baseline: bbc8b4b1bdf30d6901ef6726bc546066d25d2863.
The review package records the original result/tree identity, exact before/after
bytes, patches, test inputs and receipts. No original history is rewritten.

## Implemented

The unsafe legacy Reddit conversion endpoint and its test-forwarding endpoint
return 410, with zero forwarding. Client purchase booleans, values, installation
UUIDs and consent flags are not evidence of registration/payment/attribution.
The client relay and legacy sender have independent hard-false source locks.
Ordinary login, purchases, recording and consent-controlled Firebase remain
separate; optional measurement rejection never becomes a core app failure.

Prepared Reddit intake:
* Authenticated Clerk identity, strict versioned Reddit consent input, timestamp
  ordering and no client purchase/event payload accepted.
* A separate server-owned purpose in the reviewed business-fact service. Default
  AppsFlyer IDs and transaction ordering remain unchanged. Reddit state, claims,
  consent version and event IDs are isolated from OpenAI/AppsFlyer.
* Source alone never proves attribution: a trusted provider resolver must return
  the right owner/app/first-install/media source AND original ad reference with
  recent verification. Missing proof remains unattributed. HTTP clients cannot
  submit this proof or replace the server's registration-created timestamp.
* RevenueCat receipt intake requires separate webhook authentication and validates
  app/product/store/environment/identity and genuine initial charge (including a
  validated first charged trial conversion), never normal renewals, zero revenue,
  sandbox, free access, family sharing or promotional claims.
* Stable first-payment identifiers and committed reservations precede external
  dispatch. Failed/uncertain delivery is not replayed: at-most-once can lose an
  event; no exactly-once or recall-after-dispatch claim.
* Withdrawal, erasure fencing, refunds/pending-event suppression and bounded
  retention extend to the Reddit purpose. Compact ordering/milestone tombstones
  remain to prevent stale grants and duplicates; raw reference/UID/value is removed.

All production bindings remain disabled. The new Reddit provider-proof resolver
returns null and the new delivery binding refuses to send. No live provider
adapter, original-Play attribution handoff or real device result is invented.
The existing advertising preference is not silently transformed into this new
server purpose. A reviewed versioned client consent/identity handoff and actual
provider proof/sender connection remain activation prerequisites.
No webhook, scheduler, database schema or account configuration was activated.

## Dashboard

The existing Artwork Admin now has an Ads navigation item and /ads route.
It requires a successful existing trusted-admin diagnostic response before
accepting reports. Each credential attempt uses a fresh non-secret query scope;
Lock/auth failure removes visible private reports, and a delayed file read
cannot revive them. Owner access uses the existing admin credential mechanism,
not a new public analytics API or hardcoded key.

Reports are reviewed aggregate JSON snapshots, held only in browser memory.
Keep the original reviewed file to reopen after refresh; no hidden server or
localStorage persistence is implied. The page offers a null-valued template.
Strict schema, 1 MB/500-row limits and allowlisted fields reject customer records,
keys, non-GBP values, invalid/future periods and duplicate/overlapping reports.
Import replaces, rather than adds to, the prior report.

Reddit/ChatGPT/Google campaigns and ads can be compared for periods, GBP spend,
clicks, reported installs, first opens, reviewed verified first-payment aggregate
counts, CPC, CPI and cost per first paid subscriber. Null means Unavailable.
Paid ranking requires stated first-payment evidence/reference, complete coverage
and a settled known reporting delay. Compare only the same hierarchy level,
period, attribution window and definition. Never sum campaigns and their ads.
Zero paid is valid evidence but has no finite cost-per-paid value.

An imported evidence label is an OWNER-REVIEWED CLAIM, not independent validation
by this app. The UI explicitly says this. First gross paid subscriptions are not
net revenue after later refunds; historical provider events are not silently
corrected. Source/update/review times, coverage and reporting delay stay visible.
No Google/Reddit/ChatGPT live feed, spend, clicks or conversions were fabricated.
No campaign mutation, budget, targeting, link or billing controls were added.

## Verification

Targeted checks cover real Express boundaries, actual committed store/service
over synthetic pg wire, missing provenance, genuine/ineligible receipts,
duplicates/concurrency, commit/dispatch uncertainty, withdrawal/deletion, and
other-owner preservation. Disposable PostgreSQL uses a newly initialized private
Unix-socket cluster, no TCP and no existing DATABASE_URL; the reviewed SQL is
applied only there. The cluster is stopped/deleted afterwards.

Dashboard tests cover aggregate validation/ranking, missing values, privacy and
actual mounted component lock/auth-failure/delayed-import behavior using synthetic
diagnostic results. Native/controller/privacy tests use the installed real JS
core with synthetic modules, not devices or provider SDK traffic.

The first checks exposed outdated tests expecting the now-retired relay to send;
these were updated to require zero forwarding. An inline OpenAPI webhook schema
initially caused Orval duplicate exports; a named envelope fixed generation.
Dashboard test setup initially hid the header Lock action; the header fixture
now renders that action and tests the actual callback.

## Native work: explicit incomplete boundary

No native package was installed, Android project generated, native dependency
lock resolved, manifest merged or Android compilation performed. This
environment's Expo library/generation rules prohibit those operations, including
using a temporary directory as a workaround. The owner-authorized native request
is therefore NOT complete here, and no compatibility/readiness claim is made.

The earlier unapplied native patch is retained and checked against unchanged
mobile configuration. Upstream AppsFlyer7.0.4 declares AGP9.2.1; the effective host
Gradle/classloader resolution and compatibility remain unknown. The generic
SDK54 template is not treated as actual app evidence.
An allowed native workflow must resolve/review its lockfile, generated settings,
buildscript dependencies, wrapper version and plugin-resolution evidence.
Preserve app-owned backup/SecureStore rules, remove AD_ID/AdServices permissions
and verify iOS exclusion without adopting the vendor's iOS startup plugin.

One-shot native quarantine is unchanged. It intentionally prevents reuse after
restart/offline/withdrawal/account change; later-session purchases are NOT covered.
No verified SDK queue-purge/restart guarantee exists in the retained evidence.
Do not enable stop(false), resume a cached native queue, or pretend that this
limitation was solved. Review a supported delivery/lifecycle policy with native
evidence before activation. Free-plan existence alone is not that evidence.

## Remaining concrete handoff

1. Review this source/diff. Production API publication/schema application,
   webhook configuration and native builds are separate, unauthorized here.
2. Use an allowed original-app native workflow to obtain the actual generated
   toolchain/lockfile, manifest/backup and iOS-exclusion evidence above.
3. Complete/version the Reddit client consent/identity handoff, connect supported
   original acquisition proof and a reviewed provider sender, and verify partner
   mapping within the existing free allowance. Keep both direct OpenAI and
   unintended partner paths off; no ad link/campaign/budget changes here.
4. Resolve and physically test later-session, offline withdrawal, queue,
   logout/account switch/deletion and first-paid attribution before activation.
5. Separately verify deployed API identity/schema/permissions and store binary
   identity. Editor metadata does not prove any running production release.
6. Owner can use the private dashboard now in Development with existing admin
   access and reviewed aggregate files. No native/provider activation is needed
   to compare those clearly labelled snapshots.
