# First-party funnel and private provider reporting

## Preservation and release boundary

Work started on the clean isolated publication branch at
`6cac0fcb` (published b1b06597 tree). The newer original app is preserved at
`d6e66fda88c6b3b930b99fae466b2b3ece401bf9` on both
`claude/route-map-server` and
`preserved/editor-before-build105-server-stage-d6e66fda`.

Review branch: `review/first-party-funnel-d6e66fda`.
It starts from that newer app and carries the reviewed e588d6cd and b1b06597
server changes forward as `8f127b29` and `91e554e3`.
Only generated shared-client conflicts occurred; OpenAPI codegen reconciled
them instead of replacing newer app source with the isolated publication tree.
The focused feature diff is based on `91e554e3`; the export also includes the
comparison to d6e66fda, so the carried-forward server work is visible separately.
Exact full candidate/base/tree identities are in the export.

The newer optional Apple investigation source remains as inherited work.
This request changes only its consent-gated attempt instrumentation, not Apple
authentication, missing-profile handling, activation, navigation or permissions.
No native overlay, app version, dependency, signing, entitlement, subscription
processing, database schema or environment configuration is changed.
No publication, native build, upload, enrollment, partner call, advertising
event, campaign/budget/settings mutation or production customer write occurred.

## Consented Firebase events

All events use the existing independent usage choice and native setup queue.
Advertising consent remains denied by the existing implementation.
Local SDK handoff is not Firebase/provider receipt.

| Action | Event / fields | Meaning |
| --- | --- | --- |
| Visible tour step | `onboarding_step_viewed`, `step` in welcome/paths/bank/coach/intent/ready | Focused foreground visit, including a genuine revisit; not a unique person |
| Finish six-screen tour | `onboarding_completed`, `step` | Successful continuation; permission captured before async storage/navigation |
| Skip tour | `onboarding_skipped`, `step` | Successful skip, not six-screen completion |
| Legacy mode choice | `mode_selection_completed`, bounded tier | No longer confused with six-screen tour completion |
| Email/Google/Apple sign-up action | `registration_attempt`, bounded method | Attempt, not account creation; social action may resolve to a returning login |
| Activated new account | existing `sign_up`, method | Existing session-bound successful-auth handoff, not replayed after later consent |
| Activated returning login | existing `login`, method | Never a new registration |
| Focused pricing visit | `paywall_viewed`, tier | Every focused foreground interval, not just first mount |
| Paid/free choice | `membership_option_selected`, tier/optional plan | Choice, not checkout or payment |
| Monthly/annual choice | existing `membership_billing_period_selected`, tier/plan | Button action; default selection is not invented as a click |
| Checkout confirmation | existing `paywall_purchase_started`, tier/plan | Store request started |
| Checkout result | existing `paywall_purchase_cancelled`, `paywall_purchase_failed`, `paywall_purchase_unverified`, `paywall_access_confirmed` | Action result/access only, NEVER new-payment authority |
| Dismiss preliminary confirmation | existing `purchase_confirmation_cancelled` | Not a store checkout cancellation |
| Restore | existing `paywall_restore` | Not new subscription revenue |

Step/pricing hooks do not count background or unfocused mounted screens, ordinary
redraws or duplicate navigator focus notifications. Native setup rechecks focus
and consent before handoff. Grant alone does not replay an earlier visit.
The explicit initial welcome opt-in can observe the currently visible welcome
after consent, never previous steps; saving an already-granted choice no longer
adds that special observation.

Counts are events unless the provider separately deduplicates them. Never divide
unrelated Clerk accounts, RevenueCat records and Firebase event counts to produce
a drop-off percentage. Onboarding may precede sign-in. Old ambiguous
`onboarding_completed` events without six-screen step evidence cannot be
reclassified or backfilled.

## Existing private dashboard

Existing address: `https://summitready.uk/artwork-admin/ads`.
Same trusted-admin unlock and session storage; no secret is embedded or exported.
The new panel is available in the workspace preview, not yet published.
The existing ad snapshot import, comparison windows, attribution definitions,
lowest-cost-first-paid ranking and unavailable/zero distinction are preserved.

New read-only admin operation:
`GET /api/admin/openai-measurement/first-party?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD`.
Same admin guard, before request/customer logging and Clerk/erasure middleware.
Unauthorized requests cause no provider reads. Responses are validated aggregate
DTOs with `Cache-Control: no-store`, never customer IDs, emails, metadata, receipts,
provider errors, secrets or request headers. No database is written.

Provider refresh is manual, never automatic. Existing minute-by-minute lightweight
admin authorization diagnostic is preserved; it does not query provider accounts
or payments. Key/date changes, lock/unmount and late responses are fenced. A
401/403 from the new read also locks the dashboard and clears imported evidence.

Dates are inclusive UTC, at most 31 days, no future dates. Every source exposes
its refresh/check time and exact scope:

- Clerk: bounded complete account inventory, count by exact `createdAt`.
  Production/non-production/unknown instance mode is explicit. Accounts are not
  installs, active Firebase users or confirmed customers. Inventory change,
  access failure or >1,000 accounts returns unavailable rather than partial zero.
- RevenueCat: existing authenticated server connection, read-only customer and
  subscription inventory in both store environments. Bounded to 500 customer
  records, 100 subscriptions per record and a 45-second read budget. Pagination
  is restricted to the same project/provider; partial/error/unknown revenue
  yields unavailable. Duplicate subscription IDs across aliases are counted once;
  an evidenced exclusion seen under any observed alias wins before counting.
- A positive finite production gross-revenue observation on a purchased
  production-store subscription is evidence of historical paid subscription
  revenue. It is **not** a transaction count, unique paying person, selected-date
  first charge, current active subscriber or net revenue. Sandbox, test/promotional
  stores, family-share and explicitly excluded identities do not count.
- **First paying subscribers in the date window remain unavailable** without
  full priced transaction history, first-charge dates and alias reconciliation.
  Cumulative revenue, subscription start dates, access, trials, renewals and
  restores cannot substitute. These totals never enter ad cost rankings.
- Firebase: unavailable because there is no connected GA4 read/reporting adapter.
  The app's native Firebase sending configuration is not a reporting credential.
  Existing reviewed aggregate import remains available.

### Evidenced non-customer exclusions

No identity is guessed from a name, email, shared device, country or model.
Only an explicit Clerk `privateMetadata.measurementExclusion` object
`{reason: owner|family|reviewer|test, evidenceRef: <nonempty reference>}` or a private
server `FIRST_PARTY_REPORT_EXCLUSIONS` JSON map from provider account ID to that
object is recognized. Neither has been created/changed in this work.
Malformed configured exclusions fail closed; values/references are never returned.
No complete established identity exclusion register was found in source.
Unclassified accounts must not be called genuine acquisition.
Production payment reporting requires complete production Clerk exclusion
coverage; development accounts are never joined to production payments.

## Actual read-only capability check

Standalone command:
`pnpm --filter @workspace/scripts exec tsx src/checkFirstPartyReport.ts 2026-11-29 2026-12-06`.
It reuses the existing RevenueCat client and Clerk credential without printing
credentials or provider/customer records. Its output is aggregate-only.
The executed workspace check identified a **non-production Clerk credential**.
Its account count is not a live production signup result. RevenueCat connector
read access/project discovery succeeded separately; full production report
verification has not passed. A first customer page contained 100 records and
more pages, motivating the bounded same-project pagination support.
The final aggregate receipt records exact availability and UTC refresh time.

## Phone verification after review, not performed

Build105 remains installed and unchanged. It does not contain these new visit,
registration-attempt or legacy-event corrections. A later explicitly approved
internal build is needed to verify those changes on a real phone.

1. Do not start the advertising trial. Leave all public/controlled sending off,
   no enrollment and no AppsFlyer SDK start. Firebase usage choice is independent.
2. In a later internal candidate, record exact version/build, UTC times and
   intended Firebase Android stream. Use a designated test account only; don't
   infer identity from IN2025/Samsung model or earlier aggregate events.
3. With usage declined, visit onboarding/pricing: no optional custom events.
   Enable usage on visible welcome: observe that step only, not earlier steps.
4. Traverse all six screens, back/forward and background/foreground. Verify the
   bounded step names and genuine visit intervals. Finish/skip are distinct.
   Legacy mode completion must appear as `mode_selection_completed`.
5. Choose usage before a fresh signup. Check `registration_attempt` then one
   activated `sign_up`; returning login must produce `login`, not `sign_up`.
   Withdrawal/account changes while work waits must not replay it.
6. Open pricing, navigate away and return; background/foreground once. Verify
   one `paywall_viewed` per real interval, none from redraws/background pages.
   Choose monthly/annual and free continuation; verify bounded choice events.
7. No purchase is needed for the basic funnel check. For a separately approved
   checkout check, verify Play license-tester enrollment AND an explicit TEST
   payment method before proceeding. Stop if real money could be charged.
   Cancellation/failure/access-confirmed are not genuine paid subscribers.
8. Record SDK local resolution, GA DebugView/realtime event names and later
   processed report independently. Missing provider events remain unresolved.
   Prior events and old missing history cannot be attributed/backfilled.

## Remaining release/provider checks

- Independently review this candidate and preserved-source comparison first.
  No publication or build is authorized by this preparation.
- A server/dashboard release must use the intended production Clerk instance
  and existing RevenueCat project/connection; verify aggregate endpoint runtime
  access after an approved release. Do not copy non-production counts into it.
- Actual owner/family/reviewer/test exclusions need evidenced private designation,
  not new guessing. No settings or customer metadata were changed here.
- Consented ordered Firebase drop-off needs GA4 Data API read authorization for
  the intended property (or an independently reviewed aggregate cohort export).
  Raw event totals or separate cohorts cannot establish drop-off.
- First-paid dated reporting needs provider first-charge/transaction history and
  identity reconciliation. No historical promise is made from current access.
- The signed-in private panel was checked through synthetic component/HTTP tests,
  not through a real signed-in browser/provider flow. The screenshot checks the
  existing locked page only. Native phone receipt remains outstanding.

## Executed focused verification

Final synthetic suites: **215 passed, 0 failed**:

- Server aggregate/auth/non-disclosure checks plus existing private diagnostic:
  37 tests, 2 files.
- Mobile focus/consent/auth/checkout/restore-classification and preserved Apple
  orchestration regressions: 140 tests, 8 files.
- Existing dashboard import/ranking plus new provider-panel/date/auth/race checks:
  38 tests, 3 files.
- API, mobile, artwork-admin and scripts TypeScript checks passed. OpenAPI
  codegen/shared declaration checking and `git diff --check` passed.

Earlier test receipts are retained, not hidden: adding the new attempt call
required updating extracted-handler/component mock boundaries; a new pagination
fixture also needed a `string | null` type instead of inferring only null.
Those failures are not evidence of native/provider failure. Final receipts
supersede them. No browser purchase/login or native test was executed.

The read-only provider receipt is NOT a synthetic test and NOT successful
production funnel validation. It records the workspace's non-production Clerk
mode and deliberate unavailable production payment/Firebase states. The review
archive includes only aggregate output, never the customer records read internally.
