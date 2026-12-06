# Shared mountain integration — development review

## Source and boundaries

Base: `bdd3d78d5474b7ffbfda0fe805cd53a72bef989e` on `feature/legacy-independent-readiness`.
Preserved reference: `preserve/legacy-unified-mountain-base-bdd3d78d`.
The review ZIP records the exact final candidate commit, tree, changed paths and unified diff.

This pass changes the native app's presentation, navigation and owner-scoped use of the existing Legacy service. No API/schema, catalogue, auth settings, native dependencies, subscriptions, advertising settings, budgets or transmission gates change. No build, migration, publish or store submission was performed.

## Implemented

- Legacy gallery and personal list open `/mountain` with the exact canonical catalogue identity. Map rows and native/web pin messages use that same destination; external Maps remains separate.
- History opens that mountain with an exact outing intent, expanding the existing private visit renderer inline. Noncanonical older entries retain an outing-only fallback, not an invented mountain identity or a second canonical mountain page.
- Collection-filtered Quick Add retains multiple selection. A separate accessible details button opens the same mountain page without selecting, saving or discarding the pending selection.
- The existing Explore Featured card is now shared with Legacy. Existing route facts/navigation stay intact. Shared artwork/placeholder and a dark label plane retain readable titles over bright images.
- Green collected indicators use the owner's canonical summit ID index. Route-card wording explicitly does **not** mean that particular route was completed. No per-card API requests or title-to-identity guesses.
- The existing canonical mountain page has a private history panel. First save is two taps: **I've climbed this mountain → Save summit**. Date and gain default unknown; summit height is metadata, not ascent.
- **Summited**, visit count, **Add another ascent** and expandable visits replace any destructive toggle. Optional detailed logging and edits reuse AscentForm; deletion and merge keep existing explicit confirmations.
- Retry payload/time/operation identity remains stable per open; deliberate new visits get new IDs. Busy and account fences protect stale actions and late save completion. Pending/sync failures remain visible.
- Multi-peak history labels whole-outing ascent and distance, shows all outing peaks, and keeps GPS-recorded activity distinct from self-reported summit claims. No new GPS qualification or automatic summit verification.
- Original mountain facts, weather, safety, route intelligence/actions, tracker/planner, Elevation Bank, Profile entry, private sample separation and opt-in leaderboards remain in their existing flows.

## Identity limitations, deliberately not fabricated

Only verified catalogue/lookup identities link or receive collected checks. The existing curated trail catalogue has only one explicitly populated `catalogueMountainId` (Tryfan). Other curated route cards remain unbadged until their identities can be reliably supplied; names and route aliases are not used to guess a summit match. Verified catalogue discovery results can show checks.

New offline saves from a cached canonical mountain may lack collection membership until the existing server sync authoritatively hydrates it. No collection flags or route estimates are invented.

## Verification

- Full native suite: **2,592 passed**, 229 files, no failed/skipped tests, 2026-12-06 23:04:29 UTC start.
- Workspace typecheck and separate native typecheck: passed.
- Isolated static render suite: **3 passed**. Synthetic state and platform adapters, not signed-in/native acceptance.
- Full server regression on a fresh disposable PostgreSQL Unix socket: **2,079 passed / 3 failed / 51 opt-in skipped**, 2026-12-06 22:59:54 UTC start. TCP disabled, clean allowlisted process environment, provider network blocked; cluster disposed.
- The final focused receipt includes canonical aliases/IDs, gallery/list/map pin/outing/search navigation, selection preservation, repeated visits, retry/double-tap safety, unknown gain, multi-peak accounting, offline remount/indexing, account isolation, unsaved-cancel protection and existing navigation contracts.

### Three unchanged expedition-admin baseline failures

Same suite and assertions as the previous UX isolated-server run (`ux-server-full-final.log`):

1. `previews without writing, imports only drafts, and never exposes drafts publicly`: catalogue request 503 versus expected 200; isolated fixture has no separate canonical engine catalogue.
2. `rejects an invalid batch as a whole and does not overwrite an existing expedition`: import 201 versus expected 400.
3. `deletes only an unchanged draft`: prerequisite draft import 400 versus expected 201. This run does not establish a new deletion defect.

No server source changed in this pass. These failures are not a green server release result, were not skipped/weakened and remain outside this integration's scope. The 51 opt-in skips are unchanged; earlier separately enabled disposable-fixture receipts are not represented as fresh runs here.

### Reproducible commands

```sh
pnpm --filter @workspace/summit-ready exec vitest run utils components --maxWorkers=2
pnpm --filter @workspace/summit-ready exec vitest run --config vitest.legacy-render.config.ts
pnpm --filter @workspace/summit-ready run typecheck
pnpm run typecheck
node artifacts/api-server/src/qa/runIsolatedBaseline.mjs --full
```

The ZIP includes the exact final focused command and its receipt. The isolated server runner creates an empty disposable schema; it never pushes a shared/deployed database.

## Screenshots and honest evidence limits

`unified-*.png/html` are actual presentation components rendered with **labelled synthetic fixtures**. Gallery artwork is a deliberate bright contrast target, not a summit photograph. Quick-save content is rendered outside the native Modal for static review; native sheet/keyboard/touch behavior is not established by that image.

The previous `ux-legacy-gallery-390.png` is the isolated before reference. The self-contained review HTML embeds before/after gallery and the new empty/collected/private save states.

The development screenshot tool loaded the application but remained on the startup spinner with Clerk development initialization. It did not demonstrate signed-in acceptance. No repeated failed handoff, authentication bypass or account credential request was attempted.

## Minimum owner acceptance — iOS and Android

Use a dedicated authorized **development** account and development API/catalogue. Confirm the target is not the production website/API before saving fixtures. Do not change production Clerk settings, advertising choices, subscriptions or source locks.

1. Open the current development candidate via the existing Expo workflow/preview. Sign in normally, without putting credentials in chat. Confirm the development source identity from this review.
2. Empty history: Explore → a verified canonical mountain → green action → Save summit. Confirm one private visit, unknown date/gain, zero credited gain and no route-completed/verified-GPS claim.
3. Reopen through Profile → Mountain Legacy gallery, personal Summit list, map row and pin, collection-filtered search details. Each must reach the same original mountain page; original info/weather/safety/routes must still work.
4. Add another visit, then optional date/ascent/details; cancel dirty work and keep/discard deliberately. Edit and delete one saved outing only after reading the explicit confirmation.
5. Log a two-peak outing with a known manual gain. Both mountains show the outing; lifetime gain is added once and each view labels it whole-outing ascent. GPS-recorded outings with manual summit memories remain GPS-recorded, with unverified summit claims labelled separately.
6. In Quick Add select two summits, open one details page and return. Selection/save bar must remain; do not save unexpectedly.
7. Offline: save/edit, force-close and relaunch, reconnect; confirm one stable outing and honest sync status. Two clients: conflicting edits must preserve pending work and offer the existing comparison/resolution, not overwrite silently.
8. Sign out/switch development accounts while a sheet is open or sync is pending. No old history, photo or stale save action may appear under the other account. Use only non-sensitive test photos; confirm existing private upload/relaunch/delete behavior.
9. Confirm personal manual history never changes active virtual/training progress or GPS-only rankings. Keep leaderboard opt-in independent; no field-recording qualification is established by synthetic tests.
10. VoiceOver/TalkBack, larger text, narrow/notched devices, scrolling, keyboard, Android back, iOS dismissal, image failure and both theme settings. Check You → Saved hikes versus Track → Your saved routes, tracker safety, login and existing subscription display without purchasing.

### Native client prerequisite — no new build authorized

Current declarations: Expo `~54.0.37`, React Native `0.81.5`, Firebase native app `25.1.0`, RevenueCat `^10.1.0`. `expo-dev-client` is **not** declared, although EAS has a `development` profile requesting a development client.

An already-installed compatible custom/debug development client may load the new JavaScript only if its native modules/runtime and development connectivity match. None was proven available in this session. The standalone internal build105 is not this candidate and cannot simply load the editor's new JavaScript.

A matching SDK54 Expo Go can provide limited UI smoke checks only if it connects; it is not Firebase/native SDK/auth/provider/payment acceptance. The app's existing Expo Go guards stay unchanged. If no compatible native development client exists, adding `expo-dev-client` and producing/installing appropriate development builds may be required **after explicit approval**. No dependency/configuration change or build was performed here.

## Release decision

Ready for independent code/isolated visual review and supervised development acceptance, **not a claim of signed-in iOS/Android completion or production-release approval**. Remaining gates: real account/router-stack acceptance, native sheet/keyboard/accessibility, actual offline/relaunch/two-device/photo behavior, representative authorized field GPS validation, and the existing three server baseline failures. Original device/storage/privacy checklists remain applicable; no production data backfill or migration is introduced.
