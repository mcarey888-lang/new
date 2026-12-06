# Independent release-readiness verification

The subsequent opt-in baseline audit is documented in
`ISOLATED-BASELINE-VERIFICATION.md`. Its executed results supersede the earlier
statement that all 51 opt-in checks remain unexecuted; the original receipts
below remain historical evidence.

Development only. Starting UI candidate `39f75c3f3135f845d0e63e17f5237fdec627af7f`;
starting clean editor `867edb44f4d7f4400f1c41f2d78ee26f9f44b9a1`
(Library metadata only). Preserved at `preserved/pre-legacy-readiness-867edb44`.
Exact final revision/tree and hashes are in the private export's SOURCE-IDENTITY.

## Verified defects corrected

1. **Saved-route request ordering:** the actual mounted SharedTrackScreen let an
   older overlapping response replace a newer inventory. The reproducer passed
   three navigation cases and failed this fourth case before the fix. A
   monotonic request guard, invalidated on unmount, now ignores stale results.
   No recording, target, GPS, payment or navigation semantics changed.
2. **Photo label contrast:** gradient-only labels had **3.0938:1** contrast over
   the synthetic white target at the middle stop. Wrapping/large labels cannot
   rely on a particular gradient position. A uniform navy label backing now
   guarantees >=4.5:1 in the sRGB compositing checks for both opaque and
   translucent text colours, even without crediting the extra gradient/shadow.
   Existing artwork/fallback and the palette remain.
3. **Web metric clipping:** the isolated web render clipped `1,234 m`. RN web
   does not implement native auto-fit. A web-only smaller style for long metric
   values fixes the observed clipping. Native automatic sizing is unchanged.

The earlier Saved hikes failure was a contradictory **source guard**, not this
new request race. Current placement remains: **You → Saved hikes = completed
hikes; Track → Your saved routes = private planned routes**.

## Evidence and baseline

| Check | Result / limits |
|---|---|
| Full server, before and after client fixes | 2,082 passed, 51 skipped, 149 files; same retained baseline |
| Full native utils/components | 2,535 passed, 224 files; baseline 2,526/222, nine added cases |
| Final navigation DTO-fixture refinement | 4/4 passed again; overlaps full native, do not add totals |
| Private PostgreSQL + actual private storage HTTP | 9/9 passed; prior harness had eight cases |
| Isolated static rendering | 2 passed, exporting seven scenarios; not signed-in/browser interaction tests |
| Complete workspace typecheck | passed after correcting the QA config's Node-vs-native URL type |
| Development database catalog | four Legacy tables/columns present; metadata only |
| Real signed-in app, actual sensors, physical devices | NOT VERIFIED |

The 51 server skips are unchanged opt-in checks, not failures or newly skipped
Legacy tests. Six files are wholly skipped; two more contain partial skips:

| File | Skips |
|---|---:|
| accountDeletionDisposableDatabase | 6 |
| canonicalActivityIntegration | 8 |
| communityEngagement.integration | 7 |
| controlledTrialLifecycle | 14 |
| openaiMeasurementRetentionDatabase | 8 |
| openaiMeasurementSchema | 6 |
| privacyDeletionDatabase | 1 |
| reviewAdminBrowserHarness | 1 |

Their existing disposable/privacy/community/integration/browser opt-in flags
were deliberately not enabled globally. Some use shared data or unrelated
controlled-advertising state. The dedicated Legacy integration was explicitly
enabled in its own process. Machine-readable pre/final server reports and skip
comparison are included; no tests were removed/skipped/weakened to hide errors.

### Navigation behaviour, not just source matching

Actual SharedTrackScreen handlers were mounted with isolated auth, storage, map
and subscription adapters. Checks open the options sheet and saved-route picker,
select a planned route without navigation, then Start hands it off and opens
`/hike-tracking`; failure differs from empty, retry and Plan a route work; the
actual keyed owner boundary rejects old-account late completion; latest request
wins when two loads resolve backwards. Existing mounted CompletedHikesSection
tests exercise private completed cards opening `/hike-detail` without a
discovery/backup fetch. Parent tab placement is still source-checked; this does
not claim a complete signed-in You-tab journey.

### Offline/conflicts/photos/rankings

The full native run includes actual-hook tests retaining AsyncStorage bytes
through unmount/remount: stable offline identity replay, pending work on failed
409 refresh, both archived conflict versions and a keep-mine decision through an
offline relaunch, keep-both/tombstones, account changes and stable photo retry.
These are in-process persistence adapters, not OS process eviction or two phones.

The dedicated integration starts a **fresh real PostgreSQL cluster** on a private
Unix socket, never DATABASE_URL/customer rows. Actual reviewed Legacy SQL is
applied twice; minimal existing parent tables are fixtures. Two HTTP clients
exercise stale revision rejection and explicit rebase. The existing App Storage
client really reserves/uploads/sanitizes/reads/deletes bounded private bytes.
It verifies cross-owner read/attach denial, anonymous GCS denial, reference-safe
deletion, quotas, lost-response retry and account-erasure orphan/staging cleanup.
Only random allowlisted synthetic principals can enter this loopback harness.
Real Clerk identity/subscription erasure is mocked, not performed.

The new SQL case exercises the actual verification/ranking routes with explicitly
synthetic recorder fixes and a synthetic prior-consent row. No real consent is
backdated. Raw fixes beat inflated summaries; a plausible canonical summit
fixture can qualify, without sensor attestation. Upserts do not add credit.
Identical trace copies are **all quarantined** by the existing conservative
anti-replay rule, not arbitrarily credited once. Manual/virtual/pre-consent data
does not rank; another owner cannot verify the backup; coarse sharing requires a
separate choice, changing scope advances prospective eligibility, and withdrawal
stops qualification. Canonical lookup is fixture-only, not real summit evidence.

Successful teardown removed the synthetic object prefixes and disposable SQL
cluster. The managed development DATABASE_URL was separately classified current
development and inspected for table/column metadata only. This does not prove
authenticated serving-role writes, production schema or customer backfill.
No shared schema/data migration or backfill was run.

### Calculations and visual evidence

The actual personal-history projection is unchanged: stable GPS identity, manual
links, one gain per multi-peak outing, repeat/unique distinction, source split,
unknown/year-only dates, window linkage and no sample/Bank addition. Added checks
cover twelve-month/year/leap-day boundaries while preserving source calendar
dates. The static fixture clock is **20 September 2026**, not today's live data.

Screenshots are **ISOLATED SYNTHETIC RENDERS** from actual Profile card and Legacy
home/gallery source, rendered through RN-web/platform adapters into local
self-contained files. They are not signed-in app, native pixels, photo picker,
map, ranking, screen-reader, or real owner-stat evidence. No app/server auth
provider was mounted or bypassed; no takeover was retried.

Inter fonts, reviewed Profile artwork, custom SVG marks, styles and actual
calculation helpers are retained. Secondary live service views/actions are
stubbed. Native press targets are neutralized in static HTML: nested HTML
buttons cause parser reparenting unlike native/client-rendered views; the first
invalid parser output was discarded, not reported as an app layout defect.
Gradients are static CSS adapters. Badges/live inventory are not acceptance
evidence from these fixture images.

Every HTML file labels the fixture, has no scripts, and denies network via CSP;
images/fonts are inline. Chromium used a rejecting proxy and disabled background
networking. The white gallery image is deliberately a contrast target, **not**
misidentified summit photography. Valid before/after images show the bounded
web-size/contrast corrections; empty/unavailable and branded fallback variants
are also supplied. Source/controller tests separately cover taps/owner boundaries.

## Remaining gates and next action

See `DEVICE-ACCEPTANCE.md`. Code/automated review is ready, but release remains
**NO-GO pending actual signed-in iOS/Android and two-device acceptance**.

No authorized actual outdoor trace was inspected. Real GPS quality, physical
summit dwell, OS eviction/offline behavior, native file/photo/share permissions,
screen readers, dynamic text, true safe areas and real Clerk cross-account
isolation still require hardware. Route-estimate availability gates are
unchanged; no trustworthy route dataset or fabricated estimate was added.

If there is no existing compatible development client on each platform, physical
acceptance is blocked under the current no-new-build instruction. Existing
standalone build105 does not contain this development JS. No production update,
OTA, phone build, deployment, paid service, provider setting, advertising choice,
budget, subscription processing or customer record was changed.

There is no further known independently reproducible defect queued in this
scope. Device/account access, rather than another browser handoff or speculative
code change, is the next release gate.
