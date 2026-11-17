# Later-payment and partner privacy repair

## Scope and preserved source

Baseline: `a623fb89dba5438cfd881542a945e5c5230e8347`, clean original
`claude/route-map-server` editor. Its sole change after `e600f290` was agent
asset metadata. No active implementation tasks were listed at inspection.
The preceding consent, reservation-before-commit, native preparation, offline,
onboarding and product changes remain ancestors. No history was replaced.

This is a **partial functional repair with an explicit blocked delivery
boundary**, not a completed advertising connection or activation candidate.

## Applied corrections

1. The mounted ChatGPT preparation observer previously selected a validated
   **copy** of consent, then required reference equality with the persisted
   object. Its `current()` predicate was always false. It now compares exact
   purpose/version, owner, decision, generation and original choice timestamp.
   Withdrawal, different purpose, owner, generation or time invalidates it.
2. Added an independent **denial-only** synchronizer for ChatGPT and Reddit.
   It uses the existing authenticated generated API clients, bearer tokens,
   no redirects, original denial generations/timestamps and no native/device
   IDs. It never sends a grant, install, registration or payment.
3. Pending token/network work is invalidated on account/choice/connectivity
   changes and disposed on observer cleanup. Concurrent reconciliation has one
   in-flight denial per purpose. Only a `withdrawn` response is acknowledged.
   Failed/disabled responses remain unacknowledged; retries require a later
   existing foreground/network/privacy reconciliation, not a timer or loop.
4. Denials may synchronize even when the native controller is quarantined.
   All these observers still sit **behind the unchanged hard false source
   lock**, Android-installed check and existing privacy settlement boundary.
   This change does not itself make a request in the current app.

### Reddit version boundary

The new local Reddit MMP permission is `appsflyer-reddit-android-v1`.
The existing server Reddit endpoint accepts `reddit-android-v1`, requires a
server-verified original click proof for grants and has no production resolver.
The new helper explicitly maps **only false** to that endpoint to revoke any
existing Reddit acquisition state. This is a privacy narrowing, not a consent
migration. It does not falsely assert a grant under the old purpose.
Grants under the new version remain unwired; the helper cannot be reused as a
grant transport. Server source locks still reject all production requests.

## Executed evidence versus limits

New mobile tests execute the real choice fence, denial synchronizer and mounted
observer with synthetic token/HTTP/controller boundaries. No SDK/native or
provider is accessed. Existing locked observer and SDK authorization tests cover
the changed integration boundary.

New server tests execute the actual service and actual PostgreSQL store using
the retained synthetic pg-wire fixture (not a database). Both partner states
are exercised independently across factory recreation, day-eight first payment,
delayed trial conversion, duplicate receipts, returning login, wrong purpose,
account invalidation, reordered refund, withdrawal and deletion. They explicitly
demonstrate that a receipt **does not deliver** until another confirmation.
Factory recreation proves durable-state logic only, not Android process restart.

Trials, zero/complimentary access, restores/transfers, sandbox, checkout actions
and ordinary renewals are not new acquired payers. A genuine first charged
trial conversion is eligible. Registration is derived from server identity;
returning login is not registration. No synthetic manual install or first-open
advertising event is emitted. App usage first-open/login milestones remain
separate from advertising delivery. No historical pre-consent events are replayed.

The first mobile run had 36 passes and one failure: the teardown fixture reused
an already-resolved promise, so it expected completed requests to remain
in-flight. The fixture was corrected to keep the second request pending; no
application control was relaxed. Final commands/counts are in the export receipts.

## Exact remaining delivery dependencies

**Later-session native delivery remains blocked.** The selected RN 7.0.4/core
7.1.0 bridge exposes stop/dispose, not a proven generation-scoped durable queue
purge. The checked-in Android adapter deliberately refuses `stop(false)` and
the controller quarantines an installation after restart, withdrawal, offline
interruption or account change. JavaScript tests cannot establish what a saved
native queue will send on a later start. The reviewed full-workspace dependency
patch's successful independent offline install/preflight is accepted; it proves
neither queue privacy nor later-session delivery. The exact patch is retained
unchanged in this export; no dependency, lockfile or iOS configuration changed.

**Receipt-triggered delivery remains blocked.** The mounted webhook queues only.
An eligible day-eight receipt is preserved with its original time, but still
needs client confirmation. Removing that requirement in favor of a background
sender would bypass an offline withdrawal that has not reached the server.
There is no verified, configured, consent-safe background MMP sender in source.
The retained S2S payload builder is not such a transport.

The smallest paths to unblock this are EITHER:

* Evidence for the pinned native SDK's safe stop/restart, durable queue
  isolation/erasure and partner-only routing across consent generations and
  account changes, followed by a separately reviewed native change; OR
* A supported, plan-eligible MMP server delivery contract plus an explicitly
  reviewed revocation-freshness policy that handles offline withdrawal before
  dispatch, partner-specific routing and erasure. A server row or mobile
  callback is not independent proof of paid acquisition. No expiring premium
  attribution API or unsupported free S2S access is assumed.

Reddit additionally needs an exercised new-purpose grant route/native partner
binding OR its existing endpoint's supported verified-install resolver and
sender. The current resolver returns null and sender throws. Renaming a consent
version, treating a mobile source hint as verification or forwarding one SDK
event to all enabled partners would not resolve that boundary.

No new transport/policy has been invented just to remove a blocker. Current
at-most-once reservations remain intentional: commit uncertainty means no send;
failed/uncertain sends are not replayed, so loss is possible. No local system
can recall a call already handed to a provider. Refund suppression is
conservative and does not claim historical provider reversal.

## Phone checklist for a later separately authorised internal binary

1. Confirm the new source/version and measurement status OFF. Build 98 is not
   this source. Keep ads paused, partner postbacks/sharing off and budgets fixed.
2. Fresh app: decline each optional purpose, tour/sign-in/free recording must
   work. Grant usage only; no ad SDK starts and neither partner gains permission.
3. Independently vary Reddit and ChatGPT; withdraw one and preserve the other.
   With current locks, expect **no measurement requests or SDK collection**,
   even with affirmative choices.
4. Withdraw offline; relaunch and reconnect. Choices must stay denied. Switch
   accounts and back; no inherited permission or old asynchronous action.
   Current OFF testing cannot certify actual server withdrawal delivery.
5. Use synthetic repository tests for purchase eligibility in this preparation.
   Do not make a real purchase or enable events to validate it. A checkout,
   trial/access grant or restored entitlement is not a first-paying subscriber.
6. Day-eight payment/native relaunch/provider attribution are explicitly NOT
   passed by this update. Do not turn sharing on until the dependencies above
   are resolved and separately authorised device/provider checks pass.

## Operational isolation

No deployment/restart, migration/database connection, live event, provider
request, credential access, build, upload, push, campaign change, external
message, new project or native installation occurred. No real-app layout,
six-page tour, preview concept, auth, entitlement, GPS or free behavior changed.
Provider pauses/settings were preserved, not independently queried.
