# Phase 2 — downloadable 2D navigation maps

## Implementation and source identity

Original editor baseline: `ccad1e7b2ec30ae2a902f2c8681c1b4fdd5e7ccc`.
Changes are in this project's working tree; no historical tip was reset,
remote pushed, provider configured or backend published.

The installed tracker now has **Ready for Offline**, reached below its header.
Open a personal saved route, canonical hike/expedition stage or accessible
community reference in Track while online, then download its geometry and
map corridor. A route without available geometry cannot be marked downloaded.
No route is invented from summit/start coordinates.

Download each expedition stage separately. Readiness is for the selected
route, never an unsupported promise that the whole expedition is prepared.

- Native Android/iOS draw local PNG files directly with React Native Image,
  plus SVG planned-route and measured-GPS overlays. There is no WebView,
  CDN library, remote style, terrain source, map SDK base layer or network
  fallback in the downloaded renderer.
- Pan, zoom 11–17, GPS recenter and route recenter are provided. The original
  online map remains the default; **Downloaded 2D** switches explicitly.
  Offline entry uses the local renderer automatically, including Phase 1's
  restricted local-owner recorder. Web retains its existing behavior.
- Select a previously downloaded private route even after a cold offline
  restart; no saved-route API response is needed to draw that navigation line.
  This selection does not grant membership, change the hike's expedition
  authority or fabricate completion evidence.
- The download panel reports measured bytes, every required corridor tile,
  earliest expiry, transfer progress and explicit failures. Cancel and resume
  retain reusable valid tiles. A filesystem revalidation failure cannot keep
  an old complete-coverage claim.
- A lost connection never launches automatic tile downloads. Map choice,
  expiry and file errors do not gate recording, checkpointing or saving.

## Bounds, privacy and licence

Reuses the existing OS Outdoor proxy and immutable cache authority. No
production service, key, entitlement, schema or privacy default was changed.
Tests made no real provider, account or production requests.

- **Great Britain OS coverage only.** Unsupported/missing/oversized geometry
  gets a refusal, not an unapproved OSM bulk-download fallback.
- **22 hours maximum from original tile fetch**, not from opening the screen
  or finishing a retry. Expired/future-clock tiles are unavailable offline.
  A map that expires during a hike becomes route/GPS-only; do not rely on this
  licence for a multi-day disconnected expedition.
- Visible Crown copyright/Ordnance Survey attribution follows the existing
  app's OS presentation. Existing account-specific API licence/allowances
  were not independently verified or modified.
- At most 4,000 / 256 MiB of authoritative raster tiles. Oldest tiles are
  evicted, and other route coverage is rechecked rather than assumed ready.
  All temporary display copies together are capped at another 256 MiB.
  Native transfers/display copies check free disk space first, leaving a
  64 MiB recording reserve plus room for a maximum-size tile. Unknown/failed
  free-space checks refuse the map write. This cannot reserve space against
  unrelated apps; real low-storage recording remains a phone-test gate.
- Up to ten private geometry files per owner/Clerk instance, at most 20,000
  points and two million serialized characters per route. Very long/sparse
  corridors are refused before unbounded tile enumeration. The renderer
  samples long drawing polylines to about 4,000 points without modifying the
  stored geometry or any measured recording evidence.
- Geometry is in the native app sandbox under the specific local owner and
  Clerk-instance namespace; no token is stored. It is not a public export or
  encrypted cloud backup. Public raster bytes are reusable across accounts.
- Account/screen changes abort transfers and fence delayed UI results.
  Complete pending geometry replacements survive a crash; torn replacements
  fall back to the last complete record. Interrupted maps are not labelled ready.
- Remove one/all of your private geometries or clear device map tiles in the
  panel. Neither deletes a hike, outbox item or recovery checkpoint. Failed
  deletion is reported, not treated as successful storage recovery.

## Actual verification — 2026-11-10 UTC

Final coherent run on the source above plus this implementation delta:

- **280 passed / zero failed, 23 selected test files.** Not the full project
  suite, and not an additional count on top of intermediate map-only runs.
- TypeScript passed.
  One concurrent check exceeded the shell timeout while exports were running;
  the completed standalone final check explicitly returned `TYPECHECK_EXIT=0`.
- Ordinary local Expo Android, iOS and web JavaScript/Hermes exports passed.
  These are not signed native builds, store uploads or device runs.
- Existing Phase 1 owner/cache, actual start/save handlers, lost acknowledgment,
  outbox, membership-expiry and recovery tests are included.
- New source tests cover private geometry/account isolation, interrupted
  persistence, per-zoom corridor gaps, byte/expiry accounting, unsupported
  routes, real temporary PNG copies across cache restart and deletion, total
  display-byte bounds, local-only mounted renderer sources, expiry/background/
  clock rollback masking, image/storage failure notices, download completion/
  cancellation, optional-map UI and delayed account-switch results.
  The native IO adapter also verifies storage headroom and cancellation during
  its asynchronous disk check, before any late tile request can start.
- Renderer/UI tests use React test renderer and injected SDK/IO boundaries.
  They prove source behavior, NOT actual Android/iOS file-image decoding,
  native gestures, pixel drawing or OS suspension guarantees.
- Development web screenshot reached existing unauthenticated bootstrap without
  a reported JavaScript exception; it is not offline navigation evidence.

Raw retained receipts (workspace root):

1. `generated-artifacts/offline-phase-two-regressions.log`
   SHA256 `501187b1ecd8339cce5fef74efe3c2aa9848f3ffdc2e496d366b5a14c6e05196`
2. `generated-artifacts/offline-phase-two-types.log`
   SHA256 `ebc0e1db96e17b25989b9876fba946018099fd81427f9d0182ec9dd0290c6e3f`
3. `generated-artifacts/offline-phase-two-export.log`
   SHA256 `37a39e1beeb7684813cb67104521f046f1b405af093ff2d69630201bd1bd755a`

Test invocation is retained in the task's shell receipt; reproduction selection:
`offlineMapPacks`, `OfflineRasterMap`, `OfflineTrackMap`, `offlineMapRuntime`,
`offlineMapStorage`, `osDayCacheStore`, `dayCache`, `offlineRegions`, `tileSource`, `osTileRetry`,
plus the 13 Phase 1 selections documented in its report. Run with
`pnpm --dir artifacts/summit-ready exec vitest run ... --maxWorkers=2`.

## Physical airplane-mode report and acceptance

**Not performed: no physical Android/iPhone or new installed binary was
available in this task.** These checks remain release gates, not passed tests.
Use a separately authorized installed build containing this source.

1. Sign in online once to initialize Phase 1's local owner. Open a short GB
   personal route/canonical expedition stage in Track. Confirm geometry
   loaded; open Ready for Offline and download.
2. Verify the complete coverage, measured size and earliest 22-hour expiry.
   Cancel midway, reopen and resume: unfinished must not say ready; progress
   may restart but already valid files should not be re-downloaded.
3. Force-close the app, enable airplane mode, reopen through the restricted
   free recorder. Choose the saved download. Pan, zoom and recenter outdoors:
   OS raster, orange planned line and measured GPS marker must draw. Confirm
   through device/network diagnostics that no page/CDN/tile request is required.
4. Start, lock, walk, pause/resume, force-close/recover and save a synthetic
   test hike offline. Confirm real points/time and retained checkpoint/library.
   Map selection must not assert expedition completion or paid access.
5. Go beyond the downloaded corridor. Blank areas must warn; zooming out may
   reveal downloaded overview tiles, never an unstated online fallback.
6. Test a separate expired download (wait expiry or use a developer-injected
   clock on disposable data, not clock changes during a real recording).
   Foreground/resume must hide OS images and remove expired files, while the
   route/GPS recorder remains usable. Test rollback as well.
7. Test low storage, corrupt image, missing tile, interrupted app and deletion
   failure. Incomplete/unreadable downloads must fail visibly, never block
   Start/Save or claim successful recovery.
8. Log out A, sign in B and try cold offline entry. No A geometry/list/download
   completion may appear for B. Public raster reuse is expected.
9. Reconnect: no duplicate hike, no surprise tile download, no recording reset.
   Check the original online/3D map still works when explicitly selected.
10. Confirm account-specific OS attribution/licence and API allowance before
    operational enablement. No permanent/global map licence was added.

## Remaining scope

No offline 3D, global offline provider, whole-expedition bulk manifest,
permanent/multi-day OS imagery licence or native cloud/store build was added.
There was no publishing, production restart, provider mutation, migration or
live app-data write.
