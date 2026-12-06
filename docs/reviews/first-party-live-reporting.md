# Private first-party reporting — independent live-source follow-up

## Identity and preservation

Base: `3de3cc1b218b59a1a8d997f54dadfaf5dd2c82f3` (the reviewed c45d328f
implementation plus Library metadata). Candidate commit/tree and every changed
file are recorded in the accompanying review manifest and unified diff.

Working branch: `review/first-party-live-reporting-3de3cc1b`.
The original `review/first-party-funnel-d6e66fda` branch and
`preserved/editor-before-build105-server-stage-d6e66fda` are retained.
This follow-up changes no mobile, native, subscription-processing, advertising
gate, deployment or database schema files. It does not replace preserved newer
app work with the isolated published server branch.

## What is now implemented

* Real GA4 Analytics Data API reporting, fixed to property **539385512**, using
  Analytics **readonly** OAuth scope and the reporting RPC, not an event-send API.
  Property-wide users are queried independently, never obtained by adding
  event-specific or daily users. Event counts and totalUsers are separate.
* Property timezone, date window, thresholding/sampling/truncation, missing rows,
  optional onboarding step-dimension access and exclusion coverage are explicit.
  Suppressed/missing rows in limited reports are unknown, not invented zero.
* Read-only production Clerk access must first verify the exact instance
  `ins_3G4ypb1BIuuevfmFaWYAhrX2pZU`. A development/wrong instance cannot supply a
  substitute account population. Explicit unfiltered account observations are
  distinct from counts after evidenced exclusions.
* RevenueCat now works **without Clerk**. It reads production transaction-backed
  Charts/Metrics APIs rather than requiring enumeration of all anonymous/free
  customer inventory. Paid transactions, provider revenue and an end-of-window
  active-subscription snapshot are three different measures.
* Date-echoed authoritative RevenueCat revenue is not inferred from entitlements
  or a subscription price. A transaction count includes renewals/repeat purchases;
  it does not become a count of first-paying people. Revenue may include ad
  revenue/refund adjustments and is not proceeds. Negative adjustments are not
  clamped to zero.
* Production charts exclude sandbox; active subscription definitions exclude
  family-shared/free granted entitlements. **Owner/family/reviewer/test identity
  exclusions are not applied to these aggregate charts**. They are labelled
  UNFILTERED even when Clerk is available. No identities are guessed.
* First-paying subscribers remain unavailable pending first-charge/alias/identity
  reconciliation. Daily subscription stocks are never summed as acquisition.
* Bounded inventory fallback remains explicit if chart access fails. It does not
  fabricate selected-window payments, and a slow Clerk read cannot exhaust the
  independent RevenueCat read budget. Malformed exclusion configuration withholds
  filtered figures without suppressing independent unfiltered observations.
* Same existing admin authorization, no-store response and manual refresh only.
  No public diagnostics, new auto-polling, collection endpoints or warehouse.

## Real provider evidence, 6 December 2026

`receipts/provider-final.txt` records the authenticated read, refreshed at
**13:30:57 UTC**, for inclusive **29 November–5 December 2026**:

| Source / measure | Actual result |
| --- | --- |
| RevenueCat production paid transactions | 0, unfiltered |
| RevenueCat production revenue | USD 0, unfiltered |
| RevenueCat active paid subscription records, end of 5 December UTC | 2, unfiltered; not unique people/new subscribers |
| Genuinely first-paying subscribers | Unknown, not 0 |
| Firebase authenticated report | Unavailable: reporting credential missing |
| Required production Clerk report | Unavailable |

All three RevenueCat aggregate requests returned HTTP 200. The provider did not
supply a chart computation timestamp; the displayed refresh/check time is the
time the authenticated read occurred, not a claimed provider processing time.

`receipts/clerk-instance-check.txt`: existing credential present, GET instance
metadata HTTP 200, **expected production instance match false** at 13:30:53 UTC.
No users were read in that check and no instance details/credentials were exported.
The existing Clerk connection catalogue entry is not connected. This does not
mean production app sign-in is broken.

`receipts/http-report.json` proves the actual running development API, not just
the standalone SDK: unauthenticated **401**, authorized **200**, `no-store`,
same independent RevenueCat figures while both other sources are unavailable.
No production deployment was performed.

An early bounded customer inventory read encountered more than 500 records and
could not return a complete inventory. Those records were NOT called customers
or paid subscribers. This is why the verified production aggregate route is used.

## Exact minimal access actions still needed

### Firebase / GA4

No authorized GA4 reporting connection or service-account reporting credential is
configured in this project; the integration search supplied no GA4 connector.
A signed-in Analytics browser is not a server API credential.

1. Reuse an existing service account in the existing Google/Firebase project, if
   available. Grant its address **Viewer** on property **539385512** in Analytics
   Property Access Management. Enable Analytics Data API in its Google project
   only if not already enabled. These owner permission actions were NOT performed.
2. Save that account's service-account JSON through **Replit Secrets**, named
   `FIRST_PARTY_GA4_SERVICE_ACCOUNT_JSON`. Never paste it into chat, a source file
   or the dashboard. No BigQuery, paid service or new analytics provider is needed.
3. Restart the development API after configuration and manually refresh the
   private report. Check actual returned timezone/coverage/counts. Until this
   succeeds, Firebase counts stay unknown.

Only if per-step breakdown is wanted and `customEvent:step` is unavailable:
independently approve registering the event-scoped custom dimension `step`.
Core event/user totals work without it. Registration is prospective, not
historical backfill. No provider configuration was changed here.

### Production Clerk

Connect the existing **Clerk** integration to the specified production instance.
The adapter uses GET only and verifies the instance before any `/users` reads.
Alternatively, save an existing dedicated reporting credential securely as
`FIRST_PARTY_CLERK_SECRET_KEY`; this does not replace the app's sign-in keys.
Use one route, not both. Do not change live sign-in settings.

No Clerk customer count is reported until the exact production identity check
and complete bounded account read succeed. A missing identity connection never
hides the independent UNFILTERED RevenueCat charts.

### RevenueCat

No new credential is needed for the verified Charts/Metrics reads. Identity-based
exclusions remain unavailable for aggregate charts; do not subtract unrelated
Clerk account counts from them. First-payer reconciliation is a separate evidence
gap, not a request for a new subscription provider or test purchase.

## Focused verification

* **66 server tests passed:** GA4 orchestration/auth scope/fixed property,
  per-event users versus global users, missing/limited rows, wrong schemas/dates,
  instance authentication/identity, independent RevenueCat, transactions versus
  stocks, sandbox/ownership exclusions, alias deduplication, malformed exclusions,
  partial reads, unknown/zero, admin authorization and non-disclosure.
* **32 unchanged dashboard regression tests passed** in AdsDashboard/adsReporting.
* **7 panel tests passed** in the final focused rerun: manual requests, auth
  clearing, stale-response prevention, dates, partial known zero versus null,
  independent source coverage/connection actions and separate units.
* API, dashboard and scripts typechecks passed. OpenAPI code generation and
  shared declaration checks passed.
* Initial test-only syntax/renderer serialization/helper-name errors were fixed;
  receipts retain those failed attempts. A frozen-lockfile install restored a
  missing local test runner symlink. No mobile dependency versions changed.
* Development workflows restarted; the existing owner-unlock gate was
  screenshot-checked. The signed-in browser dashboard was NOT exercised by a
  browser tester. Its data path was checked by authenticated real HTTP plus
  synthetic component tests, not a browser auth bypass.

Commands:

```sh
pnpm --filter @workspace/api-server exec vitest run \
  src/__tests__/firstPartyReport.test.ts src/__tests__/ga4Report.test.ts \
  src/__tests__/revenueCatReport.test.ts --maxWorkers=2
pnpm --filter @workspace/artwork-admin exec vitest run \
  src/lib/adsReporting.test.ts src/pages/AdsDashboard.test.tsx --maxWorkers=2
pnpm --filter @workspace/artwork-admin exec vitest run \
  src/components/FirstPartyReportPanel.test.tsx --maxWorkers=2
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/artwork-admin run typecheck
pnpm --filter @workspace/scripts run typecheck
```

## Private preview and remaining phone/provider checks

Open the existing Artwork Admin preview at **`/artwork-admin/ads`**, unlock using
the existing admin access method, choose the date window, manually refresh the
first-party report. Do not paste the admin key into chat.

After access is connected, verify GA4 counts against the same property, dates and
timezone and verify Clerk against the exact production instance. Do not compare
separate aggregate populations as an ordered funnel or claim historical backfill.

This follow-up changes no mobile source. Build105 source already contains some
onboarding/checkout milestones, but does **not** contain the later
`registration_attempt` instrumentation in sign-up. This task did not build
the c45d app changes. Later-approved internal source plus a consenting phone
test is required to verify those added events; no synthetic test proves their
native receipt.

Safe phone check after approval: use an evidenced tester account and a clear
start/end time; exercise onboarding, registration attempt/success, free choice,
pricing, checkout start/cancel/failure/restore as appropriate. Keep Firebase
optional, all advertising choices and public/controlled sending OFF. No purchase
is required for reporting access verification. No sandbox receipt, free access,
restore or returning login may be called a first paying customer.

No production publication, native/store build, OTA, schema migration, provider
setting/budget change, advertising event send or trial enrollment occurred.
The normal local API development command performs a local server compilation;
that was used for preview verification, not a release/native build.
