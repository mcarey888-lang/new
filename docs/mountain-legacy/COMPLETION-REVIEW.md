# Mountain Legacy development continuation

## Identity and scope

Starting commit: `f2d1f578757aee19d83bf06a7688b0a2633c04eb`.
Preservation branch: `preserved/before-legacy-completion-f2d1f578`.
Working branch: `feature/mountain-legacy-completion-f2d1f578`.
The export's `SOURCE-IDENTITY.json` records the exact candidate commit/tree.
This extends the existing implementation, not a second Legacy system.

No production deployment, store/cloud build, remote push, advertising activation,
subscription changes or auth configuration changes were made. Existing owner
work is retained as ancestors and on the preservation branch. Generated API
changes follow the OpenAPI contract; unrelated app flows were not rewritten.

## Implemented delta

### Historical totals

- Read only the authenticated owner's canonical activities, private hike backups
  and directly owned training sessions. Never assign global/unowned rows.
- Reconcile transitive stable identities: canonical/source/activity/backup IDs and
  explicit training lineage. Never automatically merge independent outings by
  equal names, dates, gain or summit proximity.
- Separate outdoor GPS, manually entered actual gain and historical estimates.
  Indoor, virtual and uncertain-context metres are visible separately and do not
  inflate outdoor lifetime totals. Unknown gain earns no metres.
- Unknown historical completion dates remain unknown, not consistency credit
  manufactured from a database insertion timestamp.
- Explicitly verified summit dwell can populate the owner's real collected peaks.
  It does not silently replace the original recording's elevation calculation.
  A summit check is not blanket validation of an inflated summary gain.

### Interactive conflicts

On 409, fetch the latest server history while retaining pending local work. Show
both versions, including deletion races. Offer keep-server, keep-mine/rebase or
keep-both/new-identity. Tombstones cannot be resurrected under the same ID.
Persist both snapshots in a bounded **device-local, per-owner archive of the
latest 50 resolutions**. That archive itself is not cross-device backed up.
Failed fetch, parsing, disk write or retry must not acknowledge pending changes.

### Private photos

- Existing approved private App Storage, authenticated owner-only read endpoints;
  no public gallery URLs, query-string auth tokens or cross-account cache reuse.
- Stable per-owner upload identities and durable resumable stages. Native raw
  binary upload goes through an authenticated **5 MiB bounded API**, not a
  general-purpose unbounded presigned PUT. Generated clients preserve raw Blob
  bytes across regeneration.
- Metadata reservations enforce **200 photos / 100 MiB per owner**, including
  pending reservations; 20 photos per outing. Temporary staging and finalization
  copies can exceed retained-byte usage transiently. Failed conversions remain
  visible and can be cleaned up; no paid scheduler was provisioned.
- Decode JPEG/PNG/WebP, reject animation/oversized input, limit decoded pixels,
  rotate/resize and re-encode to WebP without EXIF/GPS metadata.
- Validate ownership of current AND archived photo references. Deletion is
  idempotent, refuses photos still referenced by an active outing/merge archive,
  and removes staging plus finalized bytes when unused.
- Account erasure inventories the owner's entire private folder, including
  orphaned objects, and removes the new owner-scoped metadata/verification rows.
- Device originals remain on that owner's device; synchronization does not
  delete the only local copy. Download caches invalidate in-flight work at
  logout/account change. Traversal and mixed/double-encoded file URIs fail closed.
- Sharing waits for the resolved photo or an explicit no-photo fallback.

### Canonical collections and route estimates

Verified the traditional Welsh 3000s **15** (includes Carnedd Gwenllian, excludes
optional Castell y Gwynt) and National Three Peaks **3**, resolving canonical
IDs by location and aliases, not common names alone. Runtime checks fail closed
if those catalogue identities disappear or move.

Sources checked 2026-12-06:
- https://www.threepeakschallenge.uk/challenges/welsh-3000s-challenge/mountains
- https://www.thebmc.co.uk/en/how-to-run-the-welsh-3000ers
- https://www.threepeakschallenge.uk/national-three-peaks-challenge

The BMC discusses optional variants; this app explicitly uses the organizer's
traditional 15. Collections mean any-time personal completion, **not** a verified
24-hour challenge. Existing Wainwright and Munro classification behavior remains.

Route estimates require exact canonical route/version, verified source/start/
ascent and the existing rights/complete-geometry boundary. Existing degraded
routes do not pass. The real read-only Snowdon check returned **zero** qualifying
estimates: the form therefore says unavailable rather than inventing gain.

### Rankings and summit evidence

- Explicit opt-in; server-issued eligibility timestamp. Existing opt-ins without
  a timestamp must opt in again. Leaving/rejoining or changing local consent
  starts a fresh prospective period; no retroactive competitive backfill.
- Only a current owned, nondeleted private recorder backup with complete raw
  accepted GPS fixes, accuracy/altitude uncertainty, recorder provenance and
  start/pause/resume/finish evidence can qualify. Manually supplied totals and
  claimed summits are not evidence.
- Conservative distance, time, speed, gap, altitude and ascent plausibility
  checks. Documented pauses do not earn interpolated travel/ascent.
- Canonical summit dwell requires repeated close, accurate altitude-supported
  fixes, not a selected mountain, planned route or one nearby point.
- Source revisions bind the result; edits/deletes immediately remove stale
  ranking credit. Same trace, including shifted timestamps, is quarantined
  across IDs/accounts. Ranking reads recheck opt-in and current source revision.
- Global, Following, Mutual and independently opted-in country-scale Local
  scopes. No GPS-derived region, precise route or owner ID in public rows.
- UTC periods, competition ties and own rank reuse existing ranking logic.
  Whole outings belong to their actual start date; active days are distinct UTC
  outing start dates, not an inferred day-by-day traversal.

These are **software plausibility checks, not sensor attestation or fraud-proof
proof of a physical ascent**. Unsupported/missing evidence stays ineligible.
Historical personal records remain usable without competitive eligibility.

## Database and rollback

Development-only changes applied from `completion-schema-additions.sql`:
three preference columns, two new tables and two indexes. No production
migration/backfill was run. For a first Legacy release, also review the prior
baseline `schema-additions.sql`; do not assume production already has it.
No existing GPS, contribution, achievement, training or subscription ledger is
rewritten. Revert code before rollback and retain private tables/media; blindly
dropping them would lose inventory/evidence and orphan photos.

## Still not release-verified

See `COMPLETION-TESTING.md` and `COMPLETION-PHONE-CHECKLIST.md`.
Signed-in browser acceptance is blocked by the approved helper's missing
`CLERK_SECRET_KEY` binding (the running API has its separate existing binding).
No auth bypass or credential copying was introduced. Real App Storage transport,
two physical devices, iOS/Android native file/photo sharing and an actual outdoor
recording still require acceptance. Existing full-suite failures reproduced on
the preserved baseline remain unresolved, not hidden or weakened.
