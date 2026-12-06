# Mountain Legacy UX simplification — development review

Base: `ec803bbc6ebb755944ce13679ab3876b681b6cf2`.
The export's `IDENTITY.json` identifies the exact candidate/tree and payload hashes.
No server implementation, schema, authentication, subscription, advertising gate,
native configuration, deployment or store build was changed by this refinement.

## Implemented

- Existing real-data Profile hero retained. Its information icon now opens the
  relevant lifetime-ascent explanation, not an unrelated Bank destination.
  Explicit Elevation Bank navigation remains on Profile and in Legacy settings.
- Compact Legacy summary: combined ascent, concise GPS/manual/estimated sources,
  unique summits, summit visits and highest real summit. Source/coverage detail
  remains available in expandable help.
- One primary **Add previous summits** action. Gallery, Map and History are the
  primary views; **Summit list** is a separate personal list, never rankings.
  One **Filter** toggle reveals the existing country/region/elevation/year filters.
- Collections, existing Awards and optional Leaderboards remain accessible even
  with no summits. Collections open Quick Add with the matching catalogue filter.
  Awards uses the existing shell-specific You screen and achievements intent.
- Backup/storage and recording checks moved to accessible Legacy settings.
  Sync errors and actionable conflict review remain visible on the dashboard.
- Quick Add has region and collection filtering, repeat-visit guidance and a
  selected-count/save footer outside its scrolling results. Detailed logging is
  optional and explicitly combines selected peaks into **one outing**, rather
  than silently treating bulk history as a single hike.
- Historical logging starts with unknown date. Route/ascent and photos/memories
  are expandable, retaining entered values. Existing edits with such information
  reveal their populated sections. Published-route estimate validation is
  unchanged; unavailable evidence cannot produce an estimate.
- Header, hardware back, route removal and web unload protect unsaved entries.
  Account-keyed forms/selections do not carry over to a different signed-in owner.
- Map pins and rows open the same summit details; external Maps is explicit.
  Multi-peak history opens its specific outing, with every peak listed.
- Leaderboard scope/settings are secondary to period/metric/results.
  Country choice and local participation are independent from main consent;
  toggling local can no longer implicitly join global rankings.
- Conflict comparisons show meaningful changed fields in a stacked layout,
  including the actual differing portion of long notes. Existing keep-server,
  keep-local, keep-both, deletion and archive safeguards remain.
- Upload reservation action says **Clear and retry later**, not permanent cancel.
  Celebration defaults to branded artwork. A personal photo requires explicit
  confirmation and must finish loading before capture; failed-photo fallback is
  explained. Nothing is posted automatically.
- Onboarding's affirmative history choice opens Quick Add directly after the
  existing authenticated continuation; skipping remains available.

## Verification receipts

| Check | Actual result |
| --- | --- |
| `pnpm --filter @workspace/summit-ready exec vitest run utils components --maxWorkers=2` | **226 files, 2,562 passed**, no failed/skipped tests |
| `pnpm run typecheck` | All workspace projects passed |
| Final native typecheck after the last helper/test change | Passed |
| `pnpm --filter @workspace/summit-ready exec vitest run --config vitest.legacy-render.config.ts` | **2 passed**; populated/empty/unavailable Profile and gallery/fallback/empty Legacy exports |
| `node artifacts/api-server/src/qa/runIsolatedBaseline.mjs --full` | **2,079 passed, 3 failed, 51 skipped**; fresh disposable PostgreSQL, TCP disabled, cluster removed |
| Normal development Metro startup/bundle | Restarted successfully; web bundle completed |
| Signed-in screenshot attempt | Auth/loading screen only; **not** signed-in acceptance |

The server's three failures are the previously identified
`expeditionAdmin.integration.test.ts` lifecycle cases: catalogue preview expects
200 but gets 503 without its separate engine fixture; subsequent invalid-batch
and draft-delete assertions cascade. They were not hidden or weakened.
The full suite does not opt into 51 special database/browser cases. Prior
targeted isolated receipts are separate evidence, not a new run in this change.
An initial concurrent full-server attempt hit the shell's 120-second limit; the
completed isolated rerun above used an adequate limit and disposed its cluster.

Compared with the prior UI receipt (`readiness2-native-full.log`), native checks
increased from **2,535 passing / 224 files** to **2,562 / 226**, without skipping
existing failures. `legacySimplificationMounted.test.tsx` exercises actual screen
handlers and components with synthetic account/API/native adapters: empty-state
navigation, collection search, sticky save, bulk unknown gain/date, detailed
logging, unsaved exits, region search, account change, map targets, local consent
and withdrawal, changed-note comparison, photo permission/loading/capture,
multi-peak history and GPS/self-reported summit distinctions. Existing Saved
hikes/Your saved routes, model integrity, tracking, authentication, subscription
and achievement regression tests are part of the full native-code run; this is
not equivalent to their physical-device acceptance.

The navigation removal guard uses the supported `@react-navigation/native`
package. Its **7.2.2** version was already installed transitively by Expo Router;
it is now declared directly, without changing that version or native modules.
The Apple preservation check explicitly verifies this exact identity and still
compares every other existing dependency and native setting unchanged.

## Screenshot evidence

All screenshots in this export are **isolated synthetic renders of actual
presentation components**, not authenticated accounts or native pixels.
The bright white gallery image deliberately tests worst-case label contrast.
Snapshots use disclosed noninteractive RN-web press/gradient adapters; actual
handlers are tested separately. Function-valued press styles are rendered in the
unpressed state. These adapters are confined to QA, not application code.

- Before: `readiness2-profile-populated-after.png`,
  `readiness2-legacy-gallery-390-after.png` (prior UI, despite their historic names).
- After: `ux-profile-populated.png`, `ux-legacy-gallery-390.png`,
  `ux-legacy-gallery-320.png`, `ux-legacy-empty.png`.
- Static HTML examples are self-contained, script/network-disabled and labelled.

## Remaining acceptance — dedicated owner-approved development test account

No successful signed-in browser handoff or compatible installed native development
client has been established. Do not repeat unavailable handoff or bypass auth.
Use normal sign-in in Replit's development Preview; the actual account screens
must be observed there before calling signed-in web acceptance complete.

For physical devices, load this exact development bundle in a compatible existing
SDK 54 / React Native 0.81.5 development client with the project's native modules,
if one is available. A store/internal build such as build105 does not load this
editor JavaScript. Expo Go is not evidence for Firebase/custom-native integration.
If no matching development client exists, native client/build approval is needed;
none was added, generated or submitted in this work.

On **both iOS and Android**, with normal authentication:

1. You > Profile > tap anywhere on the hero. Check real totals, its information
   icon, explicit Bank access, safe areas, scrolling and large text/VoiceOver or
   TalkBack. Check supported appearance settings without assuming fixture parity.
2. Empty Legacy: open Leaderboards without joining, then return. Add previous
   summits; browse a collection and region, select several peaks, scroll, and
   verify selected count/save stays reachable above system/keyboard areas.
3. Save unknown-date/unknown-gain history; confirm summit count but no invented
   ascent. Repeat a peak as a separate visit. Use detailed logging for two peaks
   on one outing and confirm ascent counts once.
4. Cancel/back/swipe/hardware back with unsaved changes: keep editing, then
   explicitly discard. Edit/collapse/reopen optional sections without losing data.
5. Gallery/list/map/history: verify legible artwork labels, equivalent map pin
   and row destinations, separate external Maps, and one multi-peak outing view.
   Collections must open the matching list; Achievements must open existing Awards.
6. With synthetic private photos only: pick/remove, sync to a second owner-approved
   device, check storage/quota/delete, offline save/relaunch/retry, and conflicting
   edits. Check the new comparison and all guarded resolution choices. Verify
   another account sees no data/photos. This pass has not been performed here.
7. Celebration: confirm artwork by default; decline photo inclusion, then explicitly
   allow it, wait for load and invoke native Share/cancel. Inspect the actual shared
   image. Nothing should be posted automatically.
8. Optional leaderboard participation: country/local consent must remain separate;
   withdrawal stops participation. Manual/estimated/virtual history must not rank.
   Actual outdoor recording/summit qualification still needs an authorized field
   recording, not a fixture. Finally check Saved hikes vs Your saved routes, a normal
   recording, sign-out/relogin, training, expeditions and existing subscription UI.

**Ready for code/UX review, not release acceptance.** No production migration or
backfill is required for this UI delta. Native/signed-in/photo-sync/real-recording
acceptance and the separate server baseline dependencies remain explicit gates.
