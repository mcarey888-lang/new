# Consent-safe tracking journey update

## Original source and scope

Baseline: `10e8d2137ba12a4cd455b85db38ad4f131bbf71a`, a generated
mockup-registry-only successor to `58d31ee6f835286572476f23e1fa08b1bf90a93c`.
Both onboarding concepts, the existing six tour pages, original history, and
reviewed tracking ancestors `16beb763` and `d8b95d74` are preserved.
The package identity receipt supplies the full result commit/tree/parents.

This is default-off source preparation, NOT a running attribution connection.
No provider/advertising setting, budget, secret, database, backend deployment,
store binary or Play destination was changed. Existing pauses were not queried.
The existing Android98 remains unchanged and cannot test these new screens.

## Applied source

- Welcome offers optional usage analytics with equally styled Allow/No thanks
  actions. Neither action is required to continue the existing tour/signup.
  A saved preference is respected; Account settings remains the change/withdraw
  location. No new tour page, redesigned concept or compulsory consent gate.
- Usage-only saving preserves independent partner choice owner, generation and
  original timestamps. It never grants or renews advertising consent. Failure
  removes the persisted grant and remains denied; essential app use continues.
- Accepting while welcome remains visible records that *current* visible step,
  not earlier activity. If the user already advanced, welcome is not replayed.
  Unknown/declined/unsettled consent drops events. No pre-consent backlog.
- Client commerce payloads contain only enumerated tier, period and auth method.
  No free-form trigger, product ID, monetary value, provider error or content.
- Options viewed, paid option selection, free continuation, period selection,
  confirmation opened/cancelled, actual checkout start, store cancellation/
  failure and resulting access confirmation are distinct client actions.
- A synchronous fence prevents concurrent checkout taps. A pending checkout's
  outcome analytics is invalidated by withdrawal/regrant or switching accounts,
  including switching away and back. The purchase itself is not cancelled.
- Deferred membership action deduplication cannot replay a pre-consent action
  or emit after its captured usage-permission generation was invalidated.
- The ChatGPT-purpose authorization gate now parses exact owner/version/time
  evidence; Reddit-only permission cannot enter that endpoint. The independent
  partner selector retains explicit withdrawals and does not age out consent.

There is no Basic tier: actual categories are Explore (free), Expeditions, Pro.
No price, trial duration or entitlement changed.

## Funnel definitions and honest limits

| Stage | Evidence and limit |
| --- | --- |
| Ad click | Partner dashboard/link evidence, not inferred from an app action. Current direct store links do not establish install attribution. |
| Store download/install | Store aggregate reporting. Not equal to an open or a registration. |
| First open | Firebase SDK `first_open` in a supported consent-enabled installed app. A first measurable SDK open is not proof of download date or ad origin; pre-consent activity is unavailable. Custom `app_ready` is root startup, not unique install/foreground count. |
| Onboarding | `onboarding_step_viewed`, `onboarding_completed`, `onboarding_skipped`; bounded six step categories. Revisiting can count again. No historical replay. |
| New versus existing account | Existing outcome-based `sign_up` / `login`, method enum; failed auth finalization emits neither. Client usage, not independent advertising proof. |
| Plans | `membership_options_viewed`, `membership_option_selected`, `membership_billing_period_selected`; actual three-tier comparison. |
| Paywall | `paywall_viewed`, `paywall_dismissed`; confirmation opened/cancelled is separate from store checkout. |
| Checkout | `paywall_purchase_started`, `paywall_purchase_cancelled`, `paywall_purchase_failed`, `paywall_purchase_unverified`, `paywall_access_confirmed`. A failure is a client outcome, not proof of a store charge/refund. |
| Client completion | Existing `subscription_purchase_completed`, `purchase_completed`, `trial_started`; `subscription_access_confirmed` replaces misleading client “verified” terminology. Never sum these as unique payers. |
| Genuine first paid subscriber | Existing authenticated RevenueCat receipt eligibility and committed at-most-once reservation path for `sr_first_paid`. Production app/product, positive genuine first payment, identity and consent checks remain separate from client actions; sandbox/trial/renewal/free access are not first-paid acquisitions. No fresh provider or database verification in this change. |

Firebase usage choices and Reddit/ChatGPT advertising choices are independent.
Firebase remains skipped in web/Expo Go. Native automatic collection defaults
remain false in firebase.json; Google ad signals/identifiers remain disabled.
The source locks are still literal false in client AND server. A cloud
environment value must not activate them.

## Partner routing and later-session payment

This update completes stricter local purpose selection, not live routing.
Current native preparation sets sharing filter `partners: ["all"]` and cannot
claim independent live Reddit/ChatGPT partner delivery. Reddit's new purpose is
not wired to a live SDK delivery endpoint. Provider partner mappings reported
by the owner stay unchanged; source code does not assert their runtime state.

The selected native SDK's stop/dispose interface does not prove durable queue
purge, deletion or safe resume. No new native evidence establishes those
guarantees. Therefore one-shot quarantine remains unchanged after native-start
restart, withdrawal/logout/offline/failure/deletion. Later-session payments may
be missed. Removing quarantine would not be a safe correction.

A future reviewed server-to-server MMP payment route could avoid restarting
that queue, but needs verified current plan/API entitlement, supported event
contract, purpose-specific UID/consent/deletion binding and provider/device
validation. Existing separately prepared S2S code is not activated or presented
as the solution; client attribution hints are not independent server proof.
No expiring premium API or direct-Play macro is assumed. Reservation-before-
dispatch remains unchanged: at-most-once attempts may lose events, not exactly
once delivery. Offline withdrawal cannot recall a delivery already in flight.

## Native/full-workspace handoff — PREPARED ONLY

Existing reviewed patch:
`generated-artifacts/measurement-funnel/prepared/native-full-workspace-UNAPPLIED.patch`

It still applies with `git apply --check` against this editor's package,
workspace, EAS and complete lock inputs. The exported prepared before/after
inputs preserve all 15 original importers and existing dependency records;
they add the pinned Android AppsFlyer record and reviewed vendor patch.
The iOS app setting remains `supportsTablet: false`; iOS autolinking exclusion,
backup-rule preservation and advertising-ID removal remain preserved.

Native dependency installation/prebuild is restricted in this environment.
The patch is NOT applied here and no frozen install, generated Android config,
native compilation, signing or binary success is claimed. Apply/review it in
the existing permitted owner-local workflow; never replace the full lockfile
with the old mobile-only export. This is a build-preparation gate, not a
limitation of Expo installed apps in general.

## Local evidence

Retained receipts are included without rerunning provider/device checks.
Initial combined run exposed two malformed synthetic owner fixtures and a
Vitest alias-resolution failure in the new import. Corrected to the actual
Clerk-format synthetic owner and a relative local import; no control relaxed.
The passing final focused run covers actual privacy/analytics modules, actual
checkout callback execution with synthetic boundaries, independent-purpose
parsing, source wiring and the locked mounted preparation gate.
Source-wiring assertions are static, not native navigation tests.

Commands and results:

- Initial combined run: 136 checks passed, two fixture checks failed, one suite
  could not load the alias (retained as initial evidence, not a final pass).
- Final focused command: `pnpm --filter @workspace/summit-ready exec vitest run
  utils/trackingJourney.test.ts utils/paywallJourney.test.ts
  utils/privacyRuntime.test.ts utils/appsFlyerMounted.test.ts --maxWorkers=2`
  — **43 checks passed, four files**, zero failures.
- `pnpm --filter @workspace/summit-ready exec tsc --noEmit` — passed.
- `git diff --check` — passed.
- `git apply --check` on the prepared full-workspace native patch — passed.

No native/cloud build, app export, provider call, database access, live event
or physical-device test was used. The Development browser capture reached a
startup spinner, not the welcome UI; it does not establish visual/device
success. No unrelated startup behavior was changed to obtain a screenshot.

## Android phone checklist (new internal binary required, NOT Android98)

1. Use a test installation/account, not customer activity. Confirm package and
   version in Account → privacy → Measurement test status. Ad events must say
   OFF; no AppsFlyer, Reddit or OpenAI requests should occur in network capture.
2. On a fresh install, decline usage. Complete/skip the six-page tour, register
   or sign in, browse, record/save a free hike; no analytics calls should occur.
   Consent is optional and a storage failure must not block normal continuation.
3. Fresh install again: accept usage before advancing. Review step/skip/finish
   and new Google/Apple account versus returning account labels. Use the actual
   auth outcome, including cancel/finalization failure; no success on failure.
   Do not expect install attribution or earlier events to be reconstructed.
4. In Account, vary Reddit and ChatGPT independently. Each must stay independent
   across relaunch/account switch. Neither starts advertising collection with
   source locks OFF. Decline/withdraw all offline, reconnect and relaunch.
5. View Explore/Expeditions/Pro; select period, open/dismiss paywall, open/cancel
   confirmation. Observe separate actions only when usage was already enabled.
6. Only use an owner-approved store test purchase in a later authorised test.
   Check cancel/failure/retry/double tap and withdrawal/account switch during the
   pending sheet. Client access must work normally; actions are NOT first-paid
   subscriber counts. No real purchase is required/authorised by this checklist.
7. Relaunch/offline/regrant checks must keep ad events OFF. Local diagnostic PASS
   is not proof of queue purge, partner delivery or later-session coverage.
8. Genuine attribution/paid delivery needs separate provider/device validation
   after routing, API/schema/webhook, privacy/cost and release approval. Leave
   ads paused, budgets and all provider postbacks/sharing unchanged meanwhile.
