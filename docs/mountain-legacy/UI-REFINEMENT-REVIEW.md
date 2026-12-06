# Mountain Legacy UI refinement — development review

## Identity and boundaries

Starting clean editor: `9dba0bb5877380bfd2a6843eed96443604f73b4b`.
Preserved at `preserved/before-legacy-ui-9dba0bb5`.
Working branch: `feature/mountain-legacy-ui-refinement`.
The private export's `SOURCE-IDENTITY.json` records the exact candidate/tree.

No backend, schema, migration, dependency, native configuration, authentication,
subscription, GPS, analytics, competitive qualification or storage algorithm was
changed. No deployment, native/store build, provider configuration, secret,
campaign/budget change or advertising enrollment/activation occurred.
Existing history and unrelated owner work remain in the preserved ancestry.

## Primary entry and real data

- Reused `ElevationBankHero`, its original fixed mountain/hiker artwork,
  typography, chart composition and custom SVG marks. The new personal mode
  presents combined lifetime ascent rather than pretending it is Bank credit.
  The fourth metric uses the existing summit SVG rather than a clock for height.
- Removed the separate competing Mountain Legacy shortcut card. The whole real
  hero opens `/mountain-legacy` and visibly says **View Mountain Legacy**.
  Feed retains its existing destination as a quiet text link, not another card.
- Four metrics: outdoor outings, unique non-virtual summits, completed app
  expeditions and highest real summit. App expeditions are visibly separate from
  real summit visits. Personal summit history can include self-reported claims;
  no claim is promoted to verified competitive or Bank evidence.
- GPS/manual/estimated gain stays labelled, including an unknown-gain count.
  `legacyProfile` reuses the existing domain authority and stable-identity
  reconciliation. Never add the Bank ledger or a fictional year to those totals.
- Monthly bars cover twelve explicitly labelled months, using dated eligible
  ascent. Unknown/year-only dates remain in lifetime totals but not invented
  months. Multi-peak gain is counted once. All GPS identities remain present
  during bucket calculation so a linked memory outside that month/window cannot
  reappear as manual gain. Indoor/virtual/unclassified data remains separate.
- No claim of complete cross-device history: the card says available personal
  history, with detailed existing coverage behind help. No dated gain in a
  bucket is not proof the person was inactive.
- Completed expeditions are read independently from the current account's
  existing device library, not `saved.length` or sample rows. Missing library is
  empty; malformed/read failure is unknown. Late other-account reads and logout
  cannot expose a previous account's count. The local source is disclosed.
- The Profile identity metrics now use real history, never illustrative avatars
  or sample totals. The optional private saved sample remains, collapsed below
  the real card, labelled fictional and never banked. Its original content and
  remove/open controls remain available.
- Elevation Bank remains separately reachable by its existing icon and a clear
  link, preserving API authority, unavailable/zero distinctions and retry. The
  nested action stops propagation rather than also opening Legacy.

## Styling and usability

`LEGACY_PROFILE` shares the approved navy gradient, existing EXPLORE accent,
BASECAMP text and existing `T.blue` for small text. The rejected isolated sage
override was removed. The current app intentionally has the same dark brand
palette under both system schemes; no unsupported separate light design was
invented.

Shared styling reaches the gallery, map, timeline, Table/rankings, quick add,
ascent form, detail, celebration, collections, honours, conflicts, recording
checks and photo settings. Actual approved summit artwork stays; absent/failed
art uses the branded ridge fallback. Overlay names/heights are white with a
stronger dark scrim/shadow. Body/placeholder text, spacing and targets improved.

The custom header stays outside scrolling content, accounts for native safe area
and at least 67 on web, and does not rely on an absolute overlay. Automatic
content-inset adjustment is disabled because this header owns it. Mode changes
reset the native scroll container so a new form/detail cannot inherit a scrolled
offset that hides its title.

Detailed gain/provenance, collection rules, route/photo limits and ranking
explanations use accessible expandable help. Short source/privacy labels,
warnings, choices and errors remain visible. Photo upload/deletion/backup,
conflict resolution, verification, consent and ranking logic were not rewritten.

Computed solid-colour contrast checks cover text/placeholder/primary-button ink
at >=4.5:1. Small blue text uses existing `T.blue` (~6.28:1 on the panel), rather
than the decorative accent (~4.40:1). Real artwork varies: this is not a claim of
universal accessibility certification or device/screen-reader acceptance.

## Saved hikes contract: why the test changed

The first full run exposed opposing guards, not missing route data:

- Older `trackSavedRoutes` required a planned-route section inside You.
- Newer `completedHikesCards` explicitly forbids it and requires completed hikes
  there. Its change (`3b458c96`) descends from the older guard (`ae2ca008`).

The initial attempted dual-library UI was removed. **Current navigation is
preserved:** You → Saved hikes contains completed hikes; Track → Your saved
routes contains private planned routes. The stale test now strictly checks this
split, actual planned-route loading/row access, and existing owner checks. The
newer guard was unchanged. No failing case was skipped/deleted, nor any private
route access removed. This resolves the prior source-contract contradiction,
not a claim of new live signed-in navigation evidence.

## Executed verification

| Check | Actual outcome |
|---|---|
| Full native `utils components`, final | **2,526 passed / 222 files; no failures/loading errors** |
| Focused Legacy/profile/route/onboarding | **150 passed / 11 files**, overlapping full |
| New checks included in final full | 11 projection, 9 mounted UI/contrast, 4 owner-count, 4 layout/source contracts |
| Complete workspace typecheck | **passed** |
| Final native typecheck after navigation alignment | **passed** |
| `git diff --check` | **passed** |
| Server suite | Not rerun: no server/runtime/data changes |
| Actual signed-in Profile/Legacy screenshots | **BLOCKED**, not substituted with mocks |
| Physical iOS/Android/screen-reader/two-device acceptance | **NOT RUN** |

Commands:

```sh
pnpm --filter @workspace/summit-ready exec vitest run utils components --maxWorkers=2
pnpm --filter @workspace/summit-ready exec vitest run utils/legacyProfile.test.ts utils/legacyProfileMounted.test.tsx utils/legacyProfileOwner.test.tsx utils/profileJourneyShell.test.ts utils/trackSavedRoutes.test.ts mountainLegacy legacyModel onboardingContinuation --maxWorkers=2
pnpm run typecheck
pnpm --filter @workspace/summit-ready exec tsc -p tsconfig.json --noEmit
```

Receipts: `ui-native-full-final.log`, `ui-focused-final.log`,
`ui-typecheck-final.log`, `ui-native-typecheck-final.log`. The focused run
preceded four additional layout contracts; those passed in the final full run.
Initial missing Node platform/alias adapters were harness failures, not app
defects. Initial full `ui-native-full.log` had 2,525 passed/one contradictory
navigation assertion; it is superseded, not hidden.

Mounted checks execute the real hero/card/disclosure and owner-count hook with
synthetic data and isolated native/storage adapters. They verify real card tap,
separate Bank action, known empty versus unavailable, real-source presentation,
expanded help, both system schemes, late owner response and logout. They do not
prove native layout, fonts, SDK/provider receipt or real account aggregates.

## Actual browser evidence and concrete blocker

One testing browser loaded the actual development app's normal sign-in form at
402×874. No account, auth bypass or test ticket was created. The owner explicitly
approved secure handoff. It first timed out; one retry returned
**`browser_view_unavailable`**. The browser remained signed out.
On cleanup, the testing notebook had expired and its browser handles were gone.
Explicit remote closure could not be confirmed; no new browser was opened just
to close one. No signed-in journey ran.

Client-side fetch/XHR/beacon/source interception was installed before that
browser's first load; the tool lacks network routing hooks. Paid AI/advertising
and non-read-only own API calls were denied. RevenueCat retries were blocked.
This is not a guarantee about all native browser network mechanisms. No
authenticated customer/production records were accessed.

The separately saved static preview image shows only an early startup spinner.
It is an access-limitation artifact, **not** a Profile/Legacy screenshot or
visual pass; that screenshot tool has no interception, and incidental SDK
initialization was not audited. The interactive tester had subsequently reached
normal sign-in, so the early spinner is not proof of an indefinite startup hang.

**Before/after source files and exact diffs are supplied; authenticated
before/after app screenshots are not.** None was fabricated or substituted with
a synthetic mockup. Source-level safe-area changes are implemented, but the
reported clipping and photo legibility still need actual signed-in confirmation.

Smallest remaining action: use the owner's existing development preview or a
compatible existing development client, sign in privately to a designated
development account, and supply Profile + Legacy screenshots (top and scrolled,
including a gallery card), or restore supported test-browser takeover. No keys,
customer account, live Clerk changes or new phone build is needed just to unblock
browser review. A standalone older build105 does not automatically load this JS.

## Concise owner acceptance

Use development only, record candidate/build/OS and starting totals. Keep all
measurement choices OFF. Use a disposable authorized fixture account for any
synthetic entries; never erase real history for an empty screenshot.

1. Profile: known empty/loading/offline/populated states; real hero remains when
   sample is enabled. Expand/remove the separate fictional sample, checking real
   totals/identity never change.
2. Tap the whole card → Legacy. Tap Bank icon/link → Bank only. Back works.
3. Compare real card to Legacy: multi-peak gain once, repeats add outings but not
   uniques, manual/estimate split, undated/year-only gain absent from chart,
   virtual/indoor history never real peaks; completed app challenges separate.
4. Scroll and switch Quick add/Log/detail/back: top content below header on a
   notched iPhone and Android; keyboard/dismissal/bottom controls remain usable.
5. Gallery/map/timeline/Table: labels readable on bright/dark images, offline
   branded fallback, filters and real detail still work; no fake rankings.
6. Edit/delete/repeat ascent, unknown gain/date, trusted-route unavailable state,
   collections, honours, photo settings/help, retry/conflict controls remain.
7. Sign out/change account/relaunch: no previous account totals/photos/samples.
   Complete prior two-device/privacy acceptance separately; new UI tests do not
   replace that release requirement.
8. System light/dark (same current palette), largest text, VoiceOver/TalkBack,
   icon targets, expanded state, chart month announcements and native share
   cancel. No public posting or purchase.
9. Existing GPS recording, training, expedition, sign-in and subscription access:
   basic native smoke check without buying/cancelling or changing privacy.

**Code/automated review READY. Signed-in visual/native acceptance NOT COMPLETE.
No deployment/store release is authorized or performed.**
