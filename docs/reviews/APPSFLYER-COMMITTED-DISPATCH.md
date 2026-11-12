# AppsFlyer committed-reservation correction

## Original source and preservation

Baseline: d5d45d729b6b5b5ea501f9c67a85aa3b3903e7f6 on
claude/route-map-server. Includes both metadata changes after the
622ab825 SDK-delivery preparation. The private archive PROVENANCE.json records
the exact result, parent/tree, tested bytes and preservation evidence.
No history rewrite, remote push, provider/key access or operational activation.

## Defect and correction

The reusable measurement factory previously marked an event attempted with
save(), then called b.send() inside b.locked(). The actual PostgreSQL store
commits only after that callback returns. Provider acceptance followed by a
commit failure could therefore roll back the marker and permit duplicate
dispatch. save()/UPDATE was not a durability boundary.

The service now:
1. Creates request-local snapshots and marks all selected events attempted
   inside the existing transaction, WITHOUT invoking send.
2. Awaits locked() resolution, whose explicit contract is successful COMMIT.
   Rejection, including uncertain commit acknowledgement, yields no send.
3. Re-reads consent/owner/UID/generation, retirement, paid-event suppression,
   timestamp freshness and the committed event marker under the same store
   and erasure fence. Awaits this check's COMMIT too.
4. Rechecks request-currentness, disable state and abort immediately before
   invoking the external sender OUTSIDE both transactions.
5. Performs no per-event database completion write after provider acceptance,
   never resets attempted after failure, and never automatically replays an
   attempted event.

The SDK authorization route uses this same service, but its send callback only
buffers events for the HTTP response. It now also runs after both commits.
Failed reservation/privacy-check transactions expose no authorizations.
RevenueCat webhook handling, API contract, payment rules, mobile SDK code and
native configuration are unchanged. All release/transmission locks stay false.

## Intentional at-most-once limits

This is at-most-once application dispatch ATTEMPTS given the documented store
contract, not exactly-once provider delivery or proof of SDK/provider dedup.
The guarantee assumes committed state/claim tombstones are retained; restoring
an old database snapshot or external caller bypassing the service can violate it.

An acknowledged reservation followed by crash, failed dispatch, lost response,
uncertain acknowledgement, failed privacy recheck or suppressed request can
lose an event. It stays attempted so retries do not duplicate it. A transaction
that definitely rolled back before dispatch may safely retry reservation.

The erasure/consent recheck catches changes committed before it, and request
currentness/abort are checked again before dispatch. It does not make database
and provider actions atomic: a remote withdrawal/deletion can race after the
final check, and an external call already handed off cannot be recalled.
Other events in a batch can already be consumed if an earlier send/check fails.
No provider erasure, native queue purge or global exactly-once claim is made.

## Fresh evidence and its limits

Regression tests run the actual appsFlyerStore/postgresMeasurementStore against
a fake pg connection with transactional snapshots, real callback ordering,
rollback, fail-before-persistence and lost-acknowledgement commit modes,
advisory-lock exclusion and a deletion ledger. This is SQL-protocol simulation,
not a PostgreSQL-server, process-crash, live-account or provider integration test.

The control test reproduces the historical unsafe ordering with a minimal
transaction-local sender using the real store; it is not a claimed rerun of the
entire historical factory. Current-source regressions cover registration and
first-paid acceptance followed by later commit failure, failed/uncertain
reservation, failed privacy-check commit, concurrent requests, failed/uncertain
sends, withdrawal, deletion, account change, abort and disabled measurement.
Real Express loopback tests prove failed commits expose no SDK authorizations.
Existing service and route regressions are retained in the focused check.
Exact commands, source identities, counts, timestamps and log hashes are in
the private archive receipts; no tests or logs use real credentials/data.

Native AppsFlyer linking and device privacy/queue/withdrawal verification remain
unavailable and unchanged from the previous handoff. No installed-Android,
Expo/Play, backend deployment, real PostgreSQL fault or provider test passed
implicitly because these synthetic tests passed.
