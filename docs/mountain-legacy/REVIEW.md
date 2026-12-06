# Mountain Legacy development candidate

## Identity and preservation

Base: `13ff1cca` on preserved branch `preserved/before-mountain-legacy-13ff1cca`.
Implementation branch: `feature/mountain-legacy-13ff1cca`.
The review archive's SOURCE.json records the exact final commit and tree.
No production publication, store build/submission, provider activation, advertising event, budget change or subscription configuration change was made.
The preceding first-party reporting implementation remains in the ancestor history and is not replaced.

## Implemented

- Free, signed-in You → Mountain Legacy, plus existing mountain-detail CTA.
- Canonical summit search, region and collection filters, multi-select quick collection, selected count and already-collected indication.
- Outings with multiple peaks, exact/month/year/unknown dates, actual manually entered gain or unknown, optional distance/route/notes/private device photos.
- Gallery using existing approved artwork/fallbacks; geographic catalogue-coordinate map; timeline, country/range/elevation/year filters and summit history/detail.
- Repeat visits, edits, soft deletion, explicit duplicate merge retaining originals/notes/photos, and explicit attachment to an owned recorded GPS hike.
- One gain per outing; canonical peak identity; unique versus repeat summit counts; known countries/highest summit.
- Recorded outdoor GPS + new personal manual/estimated/unknown breakdown. No summit altitude is converted into gain.
- Derived personal summit/ascent/altitude/height-equivalent/consistency badges in the existing achievement area. Height equivalents explicitly are not actual climbs.
- Branded native share image on save, no automatic public post.
- Optional final onboarding invitation, skippable. Its selected Legacy destination now survives signup once while retaining the chosen Training/Expedition shell.
- Owner-scoped local storage, serialized durable writes, collapsed offline revisions, idempotent batch sync, tombstones, account-transition fences and server-side owner enforcement.
- Additive private database tables; inclusion in existing account erasure.
- Ranking consent/nickname, UTC periods, ties/own rank and strict GPS-only ranking reader with duplicate/rate/anomaly checks; no history credits written to training/virtual/canonical qualification ledgers.
- Accessible feature-specific daylight/dark semantic colours without restyling other screens.

## Explicit limitations — not a claim of full release completion

1. **Live leaderboard qualification is not enabled.** The existing canonical evaluator does not persist competitive qualifications. The new reader requires an explicit eligible leaderboard qualification AND competition-eligible evidence, so existing unverified GPS records do not suddenly become competitive. Ranking mathematics are tested with synthetic qualified evidence; live rankings need a separately reviewed trustworthy evidence producer. No fake people/ranks are seeded.
2. **Unique-summit competition** needs verified summit-visit evidence; **coarse local competition** needs consensual region data. Both return explicit unavailable results. “Following” uses the existing follow graph, not assumed mutual friendships.
3. Canonical engine read-only verification found **214 Wainwrights / 282 Munros**. Welsh 3000s and National Three Peaks membership is not verified in this source; those collections explain the gap instead of inventing membership/percentages.
4. New arbitrary route estimates are rejected: there is no demonstrated trusted route-estimate verifier yet. Actual manual or unknown gain remains usable. The estimate category is represented, but this candidate does not fabricate or accept client-supplied route evidence.
5. Photo files are **private and device-local**, not cross-device media backup. Only the private record metadata synchronizes. Native picking/share and file cleanup need physical-device verification.
6. GPS lifetime coverage is the signed-in account's canonical outdoor activity projection, existing owned recorded-hike backups and this device's owner-keyed GPS hike library. It is not a claim that all historic indoor training, unowned global ticks, or legacy manual entries have been classified/imported. Existing unowned tick storage is retained and not silently assigned to an account.
7. A divergent cross-device revision preserves pending work and reports a conflict; there is no completed interactive conflict-resolution screen.
8. The map needs network access for Leaflet/OpenStreetMap tiles. It requests no device GPS and does not constitute an offline navigational map. Names are escaped and web pin messages are accepted only from its own iframe.
9. Signed-in rendered acceptance, actual iOS/Android native photo/share/layout, and device offline/relaunch journeys are **not yet verified**. The test helper lacks its required Clerk credential. Authentication was not weakened to bypass that limitation.

## Safety / migrations

See schema-additions.sql. The two new tables and index were added to DEVELOPMENT only.
No historical activity rows were rewritten or backfilled. Existing GPS, membership and expedition ledgers remain their own authority.
Production release requires an independently reviewed additive schema preview; stop on unrelated operations.
Rollback application exposure/routes first while preserving new private rows. Dropping tables after people use the feature deletes their history and requires explicit approval/export, not an automatic rollback.

## Preview

Open the existing SummitReady Expo preview, sign in with a development account, then You → Mountain Legacy, or `/mountain-legacy`.
The signed-out route was verified to show a sign-in/privacy gate and no history.
Do not use the shared marketing host's `/mobile` bundle URL as an Expo test origin.
No authentication bypass or public test account is included.
