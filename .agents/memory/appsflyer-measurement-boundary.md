---
name: AppsFlyer cost and privacy boundary
description: Owner-authorized free-only preparation and single-delivery-route policy
---

Controlled owner-test preparation is separately authorized, but public sharing
and all actual outbound traffic remain disabled until destination/procedure review.
Do not block independent enrollment-safety preparation on provider routing.

Shared tester enrollment is not owner-keyed. Account erasure must explicitly
remove its matching bound-account payload, and the first account bind must check
the durable erasure ledger before commit. Expiry denies delivery immediately;
physical cleanup needs an explicitly enabled/scheduled successful sweep.

**Why:** Generic per-owner deletion and ordinary attribution compaction cannot
identify the separate shared tester record. Removing its payload without a
random-run replay tombstone would allow an old trial to be approved again.

**How to apply:** Serialize cleanup/erasure with reservations; preserve active
trials and compact replay markers, never restore stale trial state to retry a
send. Keep a rollback's service disabled rather than discarding dedupe history.

Sandbox event names or a test-device label do not by themselves exclude
partner standard-conversion totals. Do not map a sandbox receipt to a live
first-paid/subscription conversion without a supported excluded test destination.

**Why:** The owner requires real first-payment results to remain distinguishable
from the controlled phone trial. Direct CAPI test flags are not documented as
being forwarded by the chosen AppsFlyer partner integrations.

**How to apply:** Review actual partner mappings and install/report exclusions;
keep test receipts outside the genuine-subscriber ledger. Treat a missing
isolated destination or eligible ad click as an explicit external prerequisite,
never as permission to fabricate attribution. Campaign status is unverified;
do not repeat a historical paused-status assumption or change campaigns.

AppsFlyer SDK startup/UID binding and HTTP 200 are not processed-install proof.
Keep early trial events pending behind a server settling hold plus an explicit
trusted operator attestation to the matching install and actual media source.

**Why:** AppsFlyer documents 20–30 seconds or more for install processing;
premature S2S events may become unattributed organic. Fixed elapsed time alone
does not establish attribution.

**How to apply:** Preserve original event times, recheck consent/expiry at send,
and distinguish operator-observed MMP evidence from partner receipt. An operator
must not confirm a missing or organic install as an ad-attributed one.

**Why:** The owner explicitly requested reviewable tester-only safeguards while
test routing remained unresolved, with every other user and all budgets unchanged.

**How to apply:** Start with empty reviewed enrollment; require both account and
device proof, short expiry, separate partner choices and explicit re-enrollment
after relaunch. No hidden UI or environment switch may grant eligibility. Keep
local simulation, SDK acknowledgment, provider receipt and attributed conversion
as separate claims. OpenAI direct `validate_only` is a non-recording schema check,
not proof of the selected AppsFlyer route or a reason to add a second sender.

AppsFlyer is the owner's selected eventual Android ChatGPT delivery route, not
an additional route alongside direct OpenAI CAPI.

**Why:** On 2026-11-12 the owner authorized preparing AppsFlyer within the free
allowance after Ads Support clarified that direct Google Play click-reference
handoff is not documented/guaranteed.

**How to apply:** Never invent a direct-Play macro or silently run both delivery
routes. Partner-generated links and current official partner guidance must
establish the handoff; missing provenance remains unattributed.

The approval excludes paid upgrade, overage and live sharing. A public Welcome
allowance is not an account-specific no-overage guarantee.

The owner subsequently verified the actual account's active Welcome Plan:
12,000 units remaining, 2026-11-12 through 2027-11-11; registered Android package
uk.summitready.app with GBP and Europe/London. Premium API access expires
2026-12-11. The owner supplied official guidance that an untouched Welcome Plan
falls back to free Zero rather than an automatic paid upgrade.

**Why:** These are owner-observed account facts; repeating account registration
or allowance existence as unknown would discard verified evidence.

**How to apply:** Do not require a premium trial-only attribution API to implement
ordinary SDK event delivery. Let the MMP attribute its own SDK events; an
authenticated business fact or mobile callback is not independent server proof
of ChatGPT acquisition. Plan facts do not prove native privacy, feature access
after fallback, or quota-exhaustion behavior during the Welcome period.

**Why:** Public pricing distinguishes a limited Welcome Package from paid
measurement and says Zero is unsuitable for paid activities. A per-device guard
cannot enforce account-wide billing.

**How to apply:** Require actual allowance eligibility, expiry, partner feature
entitlements and enforceable global cost protection before activation. Never
substitute a premium trial for an indefinitely free capability.

Verify the installed version's SDK types/migration/wire contracts, not generic
older React Native examples. Separate queue acceptance from delivery and
application reservations from provider idempotency.

Dispatch must happen after the reservation transaction resolves a successful
commit, never merely after its UPDATE/save callback.

**Why:** Provider acceptance before COMMIT allows a later database failure to
roll back the attempted marker and resend the same event. In-memory state
fixtures that do not model rollback cannot prove this boundary.

**How to apply:** Keep external sends/SDK authorizations outside transaction
callbacks; treat uncertain commits as no-send, recheck erasure/consent before
dispatch, and document loss/in-flight revocation limits instead of exactly-once.

**Why:** Current official dev-hub examples can describe an older major API;
the newer JS core also transforms public arguments for Android RPC.

**How to apply:** Keep synthetic transport checks against the selected real JS
package. Native cache erasure, collection and stop/restart safety require native
evidence; unknown guarantees must block activation, not become privacy claims.

Treat native dependency linkage, module evaluation, and SDK start as separate
privacy/compatibility boundaries.

Mobile S2S events are listed as non-premium and may use an SDK-generated ID
mapped internally; independent premium raw-data proof is not a prerequisite.
The documented Zero-package 403 is a separate account-entitlement boundary.

**Why:** The owner supplied, and public documentation confirmed, the advertiser
API matrix and mobile S2S guide. Treating lack of premium exports as a universal
S2S blocker conflates attribution reporting with event delivery.

**How to apply:** Let AppsFlyer attribute its actual install ID; never turn a
client hint into independent server acquisition proof. Preserve original event
times within the provider's UTC cutoff, and remember sharing_filter is a block
list requiring a reviewed full integration inventory for partner isolation.

**Why:** The selected vendor JS entry point eagerly constructs optional native
PurchaseConnector objects. Importing it in a preview can fail even when event
reporting is disabled; a JavaScript platform check does not prevent iOS
autolinking or an Expo plugin from changing native startup.

**How to apply:** Guard native lookup before evaluation, use the pinned native
RPC contract without the eager vendor entry, and review Android-only native
configuration separately from runtime consent. Preserve existing backup rules;
missing backup evidence must block installation, not silently replace them.

On 2026-11-12 the owner reported both partner connections saved with
partner-only install scope and sr_registration / sr_first_paid mappings.
In-app postbacks and advanced matching must stay OFF during internal preparation.

**Why:** Provider mapping preparation is already done; repeating it as missing
or enabling sharing just to obtain visible test events would contradict the
owner's test-only authorization.

**How to apply:** Preserve those settings and all source transmission locks.
Treat the account report separately from native SDK collection, queue, erasure,
toolchain and physical-device evidence, none of which is established by a saved
partner mapping or a local JavaScript diagnostic PASS.
