# Combined SummitReady review candidate — NOT DEPLOYED

## Source identity and baseline choice

- Audited baseline: `8aaf0367f757bac87e26436b8ad6d81e543cba4d`.
- Owner-supplied audited deployment: `97b89fc5-fcbd-48dc-bc76-70edbfad7930`.
  No new assertion about the currently active backend revision is made.
- Combined branch: `review/combined-release-8aaf`.
- Worktree: `.local/review-worktrees/combined-release`.
- The branch independently cherry-picks the original administrator and session
  commits, then adds the critical-review corrections described below.
- Preserved originals:
  - `review/admin-authorization-8aaf` at
    `b417f2e2ce47d27efc724575e3c3851550dce0c1`.
  - `review/session-retention-8aaf` at
    `958e42b5002a753d2c872398ba761f707fbcfcef`.
- Editor remains `claude/route-map-server` at
  `0482e3a5830d335fd7235ebc87550c7c49f7546a`, clean.
  Backup ref: `backup/editor-before-admin-session-review-20261102`.

The editor is six commits and 32 changed files beyond the audited baseline.
Those changes include hero generation/provider updates, stage artwork and track
handoff, manual stage handling, training approaches/form recovery, and related
Basecamp/progress/celebration changes. They are deliberately NOT pulled into
this production-baseline candidate. They remain intact in the editor.

There was no file-level overlap between the editor's 32 changed paths and the
administrator/session implementation paths reviewed here. This does not prove
semantic compatibility or authorise an automatic merge. Owner choices:

1. Review a narrow production-baseline security/session release from this
   candidate, recognising that it omits later editor product changes.
2. Later apply the reviewed patches to the newer intended editor-based release,
   preserving that work and rerunning integration/device checks.

Do not publish the old baseline branch wholesale while assuming it contains
all current editor work. No production branch was merged or reset.

## Administrator authorization and critical review

The existing server administrator-key mechanism remains the authority:
`ADMIN_API_KEY`, with its established `VIRTUAL_ENGINE_ADMIN_KEY` fallback.
No values were read, printed or changed. A Clerk user/session alone is not an
administrator. Raw and UTF-8/base64 admin headers remain supported.

The eight protected operations are:

| Method | Path after /api |
|---|---|
| GET | /admin/hill-verification/sessions |
| GET | /admin/hill-verification/stats |
| GET | /admin/hill-verification/hills |
| POST | /admin/hill-verification/approve/:id |
| POST | /admin/hill-verification/reject/:id |
| GET | /mountain-verification-results |
| POST | /mountain-verification-test |
| POST | /mountain-verification-test/batch |

The `/admin/access` challenge is also guarded. A common guard runs before Clerk
and deletion-ledger middleware, and route-local guards provide defense in depth.
Case, decoded and repeated-slash namespace variants cannot bypass early
authorization. This does not create navigable aliases for nonexistent routes.
Missing/blank configuration denies with 503; absent/invalid credentials deny
with 401. The shared key comparison uses constant-time equal-length digests.

Critical-review additions beyond the original admin commit:

- Credential rejection OR removed configuration clears browser credential
  storage and relocks the interface, unmounting sensitive table state.
- Generation fencing prevents an outstanding verification result from
  unlocking the interface after an invalidation event.
- The admin request helper refuses external URLs and non-verification paths;
  it cannot be used as a generic credential-forwarding fetch helper.
- Legitimate administrators enter the existing key, receive explicit server
  verification, and the interface sends the established encoded header.
  No administrator secret/fallback is compiled into that interface.

Other reviewed privileged route families already had server guards: VX,
expedition authoring, route/activity review, artwork mutations/promotion, and
Atlas mutations/GitHub operations. Atlas public catalogue/status/image reads
are unchanged. No new visibility requirement was invented.

## Session retention and deterministic ordering correction

The original session patch corrected unread native memory fallback, destructive
read failure handling and the 30-second credential-clearing startup timer.

Critical review identified that a timeout does NOT cancel native storage IO.
The combined candidate serializes native writes/deletions per storage key using
their actual completion promises, not their timed-out public waits. Consequently:

- Logout deletion follows an already-running older write.
- New-account writes follow logout deletion.
- Obsolete queued saves are skipped.
- A late rejected write does not stall subsequent queued cleanup.
- Same-process cleared-key tombstones prevent storage re-reads while cleanup
  remains queued, and revision fencing rejects delayed stale read results.
- Memory state is cleared before awaiting cleanup; a newer concurrent save is
  not cleared when an older logout finishes.

Deterministic tests include timed-out late writes then logout on iOS/Android,
account switching behind a timed-out old write, delayed old logout deletion,
obsolete queued saves, delayed reads, and rejected late writes. They check both
same-process state and a fresh module reload after queued IO completes.

The namespace and durable token format are unchanged. This introduces no
customer migration or forced reauthentication.

Limits remain real: permanently failed native deletion, process termination
before queued cleanup can execute, or a permanently stalled OS operation cannot
be promised safe across restart by an in-memory queue. These require device
evidence and correct Clerk sign-out/revocation behavior, not blanket guarantees.

## Actual automated evidence

- **120 API/admin tests in 9 files passed** on the combined candidate after
  final path normalization. They cover real routers, real app.ts middleware
  ordering with mocked downstream services, valid/invalid/ordinary-user cases,
  missing configuration, key replacement and variants of every operation,
  alongside membership/expedition/artwork regressions.
- **120 mobile tests in 15 files passed**, including the deterministic races,
  auth startup, recording recovery/ownership, sync, stage order/contributions,
  mountain layout, summit transition, training drafts and membership behavior.
- API, landing website and mobile TypeScript checks passed.
- Final checks resolve workspace libraries to this worktree, not the editor.
  Reusing the editor's installed package links initially allowed newer workspace
  library sources/generated declarations to be selected. Local dependency links
  were corrected without an install or tracked dependency change. Missing local
  declaration outputs then caused TS6305/cascading errors; building this
  worktree's referenced libraries resolved them. The final 120/120 test runs,
  type checks and API/website compilation passed with isolated source resolution.
  No application changes were made to suppress those setup errors.
- Local API and website production compilation passed. The website reported
  its existing large-chunk warning; there was no cloud/native/store build.
- Canonical Expo privacy declaration/policy checker passed, but generated
  native plist comparison was SKIPPED because the file is absent.
- Release-profile checker passed the documented intentional live API/live
  Clerk alignment for preview/production; it is not proof of isolation.
- Public build scan: all **22** compiled public files contained neither
  synthetic server/public administrator canaries nor the old frontend fallback.
  File sizes/hashes and the reproducible canary command are committed in
  `public-build-evidence.json`. No real administrator credential was accessed.
- The final local API bundle was also checked to exclude the synthetic harness
  credential and `/__review/control` route.

Denied-request tests assert zero data select/update/insert calls, no provider
calls and no downstream authentication execution. In-memory rate accounting
and ordinary request logging are not claimed to disappear.

The opt-in local browser harness uses the actual compiled landing UI, actual
verification routers/guard and synthetic database/provider boundaries. It
binds loopback only. It is not imported by production entrypoints.
Initial browser results and any follow-up are retained in
`browser-evidence/hill-verification-admin-isolated-browser.md`.

The first browser pass found a fixture inconsistency: `false` means rejected,
not pending; the real schema uses `null` for pending. The fixture was corrected
to provide two pending sessions. Application decision semantics were not
changed to accommodate an invalid fixture. The initial report also records
guessed-header attempts; only the corrected-header follow-up can substantiate
those particular API cases. Read that evidence rather than treating every
initial observation as a pass.

**Final browser verdict: success.** The focused follow-up exercised both real
decision buttons: session 7 approved/used for verification and session 8 rejected.
The synthetic state confirmed both outcomes. With the actual encoded admin
header, wrong/revoked keys denied all eight operations with 401; both supplied
keys denied all eight with 503 when configuration was missing. Every operation
was checked in four path forms (uppercase namespace, trailing slash, repeated
slash and encoded namespace letter) with absent and wrong credentials:
32/32 denials per group, with zero read/write/provider/upstream counters.
The initial pass verified valid-key access, same-tab mountain tools, key
rotation/relocking, ordinary-user denial, and the authorized synthetic batch.

An unknown, non-admin API route returned JSON 404 and did execute the upstream
sentinel once; it is not misrepresented as an authorized operation or a
zero-upstream protected-route denial. Synthetic stats/history records are not
evidence about real production aggregate values.

## Read-only storage/capacity findings

Aggregate SQL used PostgreSQL catalog functions/statistics only; no customer
records, object names or secret values were selected.

| Managed database target | Database bytes | Table/index bytes | User tables | Configured max connections | Visible connections |
|---|---:|---:|---:|---:|---:|
| Development | 156488163 | 144801792 | 86 | 112 | 2 |
| Production read-only replica | 115720192 | 104882176 | 87 | 450 | 1 |

These are point-in-time query-target metrics, NOT allocated quotas, free
capacity, production runtime saturation or live connection counts. The managed
callback does not establish capacity of the separate ENGINE_DATABASE_URL
database. No table scans, load tests or schema changes were performed.

Source pool configuration: main pool has no explicit max/connect timeout;
privacy-lock pool max 3 / connect timeout 8s; engine read-only pool max 2 with
read-only transactions and no explicit connect timeout. Replica count and
connection headroom are unknown.

App Storage source uses the Replit sidecar-authenticated GCS client. Community
images have a 5 MiB request limit; that is NOT bucket quota/headroom. No bucket
usage/quota telemetry or restore-point inventory was accessible through the
available read-only inspection. No objects were listed/downloaded to infer it.

Official Replit documentation was consulted for database recovery and storage
usage. It describes platform recovery/usage capabilities, not this project's
configured backup schedule, retained restore points, last successful backup
or recoverability. All of those project-specific settings remain unverified.
No backup/restore operation was attempted.

References:
- https://docs.replit.com/features/data-and-storage/data-recovery
- https://docs.replit.com/features/data-and-storage/development-and-production
- https://docs.replit.com/billing/object-storage-billing

## Release environment and remaining gates

Observed public build profiles, without printing keys:

| Profile | Clerk mode | API host | Test Store |
|---|---|---|---|
| Development | test | summitready.uk | true |
| Preview/internal APK | live | summitready.uk | true |
| Production/store | live | summitready.uk | false |

Thus internal/development testing is not generally isolated from the production
API. The synthetic harness used here bypassed all real provider/database access.
No profile or secret was changed.

Root Expo project ID remains `da8c171c-00e4-42d2-9975-c317db3c1012`, while the
mobile app project ID is `433cf0ca-b8a7-4472-a5bf-7adadc9c38ef` and app identity
is `uk.summitready.app`, version 1.0.8. These are existing public identities.
Any future authorised native build must select the intended mobile project,
not assume running from the repository root is equivalent.

Pending gates:

1. Owner chooses audited-production versus newer-editor release baseline.
2. Owner reviews the successful browser follow-up and full source diff.
3. Real-device offline/locked/slow startup, account switch, sign-out,
   process termination, recording, subscriptions and celebration checks.
4. Future authorised native binaries and compiled privacy/manifest inspection.
5. Independent active backend identity/configuration and approved deployment
   verification; live provider-key/admin UI round trips were NOT tested here.
6. Project-specific backup/restore and actual quota/capacity evidence.

## Deployment and rollback considerations

No publish/deploy, production merge, database migration/write, provider/secret
change, purchase, cloud build, upload or submission occurred.

These changes contain no schema/token-format migration. A future admin release
must coordinate the API and landing interface. Rolling its API back to the
audited baseline would reopen the authorization hole; prefer a reviewed forward
fix or retaining the authorization boundary rather than an unqualified rollback.
Native rollback has store/device constraints and must not be assumed immediate.
Keep exact source and device-test evidence for any eventual release.

The editor and original review branches are the preservation references; no
rollback was performed. This package is not a production-readiness declaration.
