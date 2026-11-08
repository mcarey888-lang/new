# Original-project audit integration

## Source and preservation

- Original editor baseline: `407dc51ccc3656506348509e722dd58947bf3b8b`.
- Baseline branch: `claude/route-map-server`; initially clean.
- Preserved baseline ref: `preserve/original-editor-407dc51c`.
- Tested implementation revision: `68b2b7b549afd3084e40592612eb340492de36f8`.
- Implementation is integrated into the original editor, not another isolated proposal.
- All 15 prior review worktrees were clean and remain preserved.
- The tested revision descends from the original editor and native release
  `70ee31cacf863aa127f1d5667d108f5f0441ae76`.
- Original reviewed candidates, including `d99d0a63` and `3e03da14`, remain intact.
- No staging adapters, staging entrypoints, isolated EAS profiles, Firebase
  files, database schema, provider settings or secrets were imported/changed.

## Integrated behavior

1. Verification administration is guarded before Clerk and erasure/database
   middleware. Router-local guards remain defense in depth. The established
   server-configured administrator key remains the authority, not an invented
   user or a normal signed-in session. Missing configuration denies access.
   The existing admin UI verifies the supplied key server-side, attaches it
   only to its own administrative requests and removes rejected credentials.
2. Native credential reads retain restored tokens in process, not only newly
   written ones. Revision fences and serialized secure-storage operations prevent
   delayed reads/writes reviving a logged-out or switched account. Slow startup
   reveals a fallback without deleting credentials.
3. Alpine diagnostics use fixed labels instead of raw AI content, empty-response
   details or exception objects. Assessment logic and successful output remain.
4. Genuine celebration playback rejection/media failure reveals the existing
   achievement/Continue content. Loading is not failure. Separate playthroughs
   fence stale callbacks; successful timing, statistics and text sharing remain.
5. Delayed purchase/restore completions and SDK listener events are fenced to
   the active account. Failed SDK logout does not authorize an old completion.
   Existing bounded offline entitlement policy is unchanged.
6. Background GPS/persistence failures retain private owner-scoped warning
   evidence, surface it to the correct foreground recorder, and preserve
   recoverable points. Lost recording acknowledgments remain idempotent on retry.
7. Previously demonstrated coach/adjustment/expedition exception leakage and
   malformed expedition request handling were also reconciled. Only input Zod
   errors become 400; operational failures remain safe 500 responses.

## Owner work and review queue

The entire original editor is an ancestor; no owner source was replaced with an
older tree. Changes after editor `58708879` through baseline `407dc51c` were
asset metadata/generated preview registration changes and are retained.
The six earlier product changes reconciled into `58708879` remain inherited;
the expedition tracking handoff, artwork, stage confirmation and training-form
recovery regressions are covered in the current-source test run.

The 48 active/ready queue entries were inspected for status; none was implementing
or merging. The ten ready items were reviewed individually, not bulk-applied:

| Ref | Decision |
| --- | --- |
| 64 | Historical altitude-context warning exists in the legacy Virtual view; not a new release protection. |
| 65 | Proposed gradient-score expansion is not imported; it is product work, not this security repair. |
| 66 | Legacy combined Virtual dashboard requirement is superseded by the separate Training/Expedition shells. |
| 67 | Legacy score-refresh behavior is not silently reintroduced into the current shell. |
| 68 | Current expedition Basecamp replaces the old Virtual Home card; no duplicate card imported. |
| 69 | Historical “Simulating” hero restyle is not applied to the current approved shell. |
| 70 | Old Virtual setup CTA is superseded by current expedition setup/navigation. |
| 81 | The legacy Virtual route already switches to the Expedition shell; no obsolete opt-in flow added. |
| 82 | Thin hidden-screen redirects and current route destinations are retained; no screen deletion. |
| 83 | Existing activity-credit deduplication and stage confirmation remain; no automatic optional hike import added. |

The other active queue entries remain separate feature/device/cleanup work; their
queue presence is not proof of a demonstrated release defect. No queued task was
marked complete or merged by this integration.

Achievement image/logo/link sharing was absent from the clean baseline. The
owner's earlier clarification described it as a feature proposal, not completed
source. Existing sharing is preserved; the proposal has not been discarded or
silently implemented during an audit repair.

## Fresh verification

Credentials were excluded from the environment of recorded local test commands.
Storage/provider boundaries in tests are disposable fixtures, not an alternate
production architecture.

At clean revision `68b2b7b549afd3084e40592612eb340492de36f8`:

- Current-source regression run: **1800 passed, 166 files**. This includes
  mounted subscription listeners, recorder warning ownership/visibility,
  actual recording lost-ack handler, token races, startup retention,
  celebration lifecycle, 42 actual paid-handler cases and 8 release-identity
  cases. Do not add the earlier separate 50-case paid run to this count.
- Admin/logging/membership selection: **113 passed, 8 files**.
  It tests real middleware/routers with synthetic edges, denied-request
  read/write/provider counters, trusted-admin success, absent configuration,
  path variants, cache races and privacy-safe logging.
- API, mobile and landing TypeScript checks passed.
- Ordinary API compilation and landing production compilation passed.

Local Expo web and Android JavaScript export passed at clean revision
`6067bbc1d2ebd78d1fdf6ad1911f1ee5bb5ef7d4`. Mobile implementation is unchanged
from that revision to the final tested source; subsequent mobile changes were
test expectations only. This is not a native/cloud/store build or device test.

Earlier failed receipts are retained rather than erased. Initial broad discovery
included preserved worktrees and was stopped; it is not counted as verification.
Subsequent failures were stale source-shape expectations (retained readiness
null handling, paywall package selection, shared tracking helper and collapsed
map-control spacing), and a loopback fixture blocked by the network guard.
These test defects were corrected without reverting intended owner behavior.

## Phone preview

Development API and Expo services were restarted to load the integrated changes.
No production service was restarted.
Current logs show repeated bundle requests, not repeated server crashes.
One Vite full reload of the wrapper followed our development restart; that does
not explain the owner's earlier or continuing disappearance of the whole phone.

An isolated anonymous browser observation lasted 45.6 seconds. It reached the
landing/privacy screen without a visible spinner or reproduced document reload
loop. Frame URL events cannot distinguish History API changes from reloads.
The browser capture had no Replit parent phone frame; outer-frame remounts
remain inaccessible to this test.

The first exploratory browser context accidentally allowed a RevenueCat Browser
Mode telemetry flush (not a purchase). The stricter subsequent context blocked
app API/AI/payment mutations and non-Clerk dynamic provider requests. It made no
sign-in, customer-record or production request. Do not describe all exploratory
browser traffic as provider-free.

The whole-frame symptom is not claimed fixed. The bounded owner-side distinction
is the exact development Preview URL in a standalone tab alongside the embedded
phone. A stable standalone page with a disappearing embedded phone identifies
an outer-preview-only failure; both failing requires browser network/unload
evidence. Do not reset app data, alter auth settings or publish to diagnose this.

## Operational evidence: separate from implementation

Read-only provider metadata on 2026-11-08:

- Published URLs: `https://summitready.uk` and `https://summit-ready.replit.app`;
  public autoscale, successful build exists.
- Latest listed successful deployment build:
  `1d99d637-975e-4826-a6a8-436fe751674c`, created
  `2026-11-01T14:07:02.529Z`, updated `2026-11-01T14:15:14.325Z`.
  Metadata reports 2 vCPU/4 GiB. It does not expose a Git revision, API digest
  or effective runtime Clerk issuer/mode. A latest listed build is not by itself
  proof of active API source identity.
- Clerk management detection reports **external**. The owner previously supplied
  Publishing evidence of `CLERK_SECRET_KEY` and matching intended live-domain
  configuration. The agent's secret-presence view does not establish effective
  deployment injection; its absence report is NOT confirmed missing production
  configuration. No keys or provider account were changed.
- Preview API startup explicitly uses the development-key alias; the mobile
  development script uses the configured development publishable key. Effective
  published secret/issuer pairing remains a runtime/provider evidence gate.
- Production SQL callback returned **116113408 bytes**, `pg_is_in_recovery=true`,
  max_connections 450 and 6 observed connections. This is a read replica metric,
  not authoritative primary capacity or primary connection headroom.
- Two metadata-only attempts to aggregate the editor-bound storage bucket were
  unavailable (local SDK TypeError); no contents were read. No current storage
  total, quota or production attachment is asserted.
- Account-specific storage/database quota, configured backup retention/latest
  successful backup and an isolated restore-test record were not exposed by
  the available tools. Documentation capability is not operational proof.
- Monitoring metric discovery is available, but does not prove alerts are
  configured or delivered. Earlier owner screenshots showed email/monitoring
  alerts off. Support's older published-server lifecycle investigation remains
  separate from the current development phone-frame problem.

Read-only GitHub metadata still reports 24 branches, default
`virtual-expeditions-mode` at `0271a2db2b3a672b49b306cd4fc1edd46d48163e`,
canonical `claude/route-map-server` at
`f7cdab71d29328dad1c8e08f356e73d8081814f0`, and native release
`70ee31cacf863aa127f1d5667d108f5f0441ae76`. Original editor and canonical GitHub
tip have a local ancestry difference of 78 editor-only / 0 remote-only commits
at the initial baseline. This integration remains local: synchronization is not
claimed resolved by a push we did not perform. Historical branches are preserved.

## Remaining activation and external checks

1. Independently review the actual editor delta and source-linked receipts.
2. Capture outer phone-frame failure evidence if it continues; no data reset.
3. Owner/provider: effective deployed backend source digest and canonical Clerk
   runtime identity, authoritative DB/storage quota and backup/restore records,
   alert configuration and support lifecycle cause.
4. Owner's separately authorized Android build/internal distribution and physical
   sign-in/logout/account switch, offline GPS/recovery and purchase/restore tests.
5. Separately authorize source synchronization and publication if desired.

No remote push, production publication/restart/rollback, database migration,
explicit live data write, provider/secret change, cloud/native build or store
upload was performed. The test SDK/mock modules are test-only; ordinary server
entrypoints and build configuration remain in use.
