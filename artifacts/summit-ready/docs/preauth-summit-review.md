# Summit selection before signup — development review

## Signup refresh recovery

Signup's own Back now uses a fresh read of its summit-selection intent and
the valid anonymous unsaved nonempty local draft, not browser history alone.
It replaces signup with `/add-summits?review=1`, with accessible name “Back to
selected summit review”. Other signup routes, missing/cleared/expired/saved
drafts, private owner-bound drafts and storage errors retain ordinary Back
or the existing root fallback. Navigation never writes or saves the draft.

Actual browser: normal landing at 360px and intro entrance at 390px, real
Helvellyn selection → review → signup → refresh → own Back, both returned to
Helvellyn review without searching again. An isolated expired-draft browser
fixture used normal Back without resurrection; ordinary training signup with
a valid draft was not hijacked. Cleared/saved/private-owner/error cases were
checked by the mounted hook tests, not claimed as separate browser runs.
Fifteen new mounted recovery checks passed; focused regression 51/51; full
native-code regression 2,697 passed, zero failures/skips/loading errors;
native typecheck passed. No authentication submission, real history save,
new build, release or additional review package.

## Beginner shortcut: free/paid clarity

The actual membership resolver grants structured training to Pro (including
grandfathered premium access) and full expeditions to Expeditions or Pro.
The purpose cards now display these brief labels:

- **Free · Explore, record & personal history**
- **Expeditions or Pro · Paid full expeditions**
- **Pro · Paid structured training**

The bounded startingPoint value travels to signup and between signup/sign-in
links; it is copy context, never an entitlement or a new destination. Existing
pending-purpose restoration remains unchanged. Explicit purchase returns and
summit-selection returns retain priority. The latter explicitly says the
private summit log is free. No price, compulsory trial or paywall was added.

Actual anonymous 360px browser checks followed the empty-picker beginner path
through training to signup, then checked the expedition/explore subtitles and
the real Scafell Pike search → review → free-log signup boundary. The training
subtitle wrapped without clipping, and the training context survived signup →
sign-in → signup. Scrolling exposed Create account and Sign in fully above the
privacy card; no permanently blocked form controls were found. No form was
submitted, account created, consent changed or real history written.

Full native-code regression: **2,682 passed, 0 failed, 0 skipped, 0 suite-loading
errors**. Native typecheck passed. The signup Back accessibility label was
also made truthful (“Back”), matching its existing actual history-back action;
no authentication implementation or provider configuration changed.

## Focused owner-walkthrough polish

The owner confirmed real selection and Back retention for Helvellyn/Scafell Pike.
The follow-up keeps that flow and the same owner-bound save:

- Welcome/purpose shortcuts are labelled Welcome / Choose where to start,
  never Step 5 of 6. Only the three optional explanations have numbered guide
  progress. Shortcut Back uses the actual navigation entry; optional-guide
  Back returns to the purpose choices.
- The normal landing describes the three uses in plain non-interactive text,
  not decorative button-like feature rows.
- The compact picker and review show readable catalogue-supplied place names
  (Lake District, England), retaining official sections and identifiers in the
  underlying data and mountain details. Long catalogue coverage text is
  behind About this catalogue. Results and global selection are separate:
  “1 summit found” versus the named selection footer.
- Web checkbox `aria-checked` is explicit, alongside native accessibility state.
  Remove a selected summit directly on review; removing the last returns to
  empty search. Once selected, use Choose a different starting point, not a
  misleading No previous climbs prompt. Review/save/signup controls are in
  the bottom action area. Search text is retained when returning from review.
- Catalogue requests may retry once after 600ms for network/408/429/5xx only.
  Abort, authentication and validation failures are not retried. A retry is
  labelled, then a real outage gives manual Try again, never an empty-success
  result. Changed/debouncing queries hide old result rows immediately.

Final focused-polish full native-code regression: **2,678 passed, 0 failed,
0 skipped, 0 suite-loading failures**. Workspace types passed; final changed
native sources were checked again successfully. The synthetic test adapter
for an existing Legacy mounted suite was updated for the new presentation
helper import; no security assertions were removed or skipped.

Actual anonymous browser at 360×800 and 390×844 verified real canonical search,
readable places, checkbox DOM false/true, direct review removal/empty state,
visible bottom actions, and shortcut Back. At 390, rapid query change hid stale
rows and picker shortcut Back retained selection. Optional guide aria-label
was Optional guide 1 of 3. The browser's two additional findings (review Back
resetting its query, and ambiguous result/selection counts) were subsequently
fixed and covered by the final mounted/unit suite; no new signed-in test is
claimed for those fixes.

The controlled browser outage fixture modified only catalogue GET responses:
one synthetic 503 followed by real 200 recovered automatically; persistent
503 stopped after exactly two attempts and showed manual retry, not No summits.
After removing the fixture, manual retry returned real Snowdon data. This is
simulated outage evidence, **not a reproduced cause of the owner's original
cold-start failure**. No fabricated successful mountain responses were used.

No backend/schema, authentication-provider, consent, entitlement, advertising,
budget, dependency or native-build changes were needed for this polish.
The earlier server receipt below remains prior evidence, not a fresh server
run for a client-only change. Real native auth/save/sync/accessibility acceptance
remains outstanding as listed at the end.

## Scope and preservation

Starting source `fdc3708033e53bb1bd9e21ff977416be20c9f8f1` is preserved as
`preserve/before-preauth-summits-fdc37080`. Existing Mountain Legacy/history,
GPS eligibility, rank rules, memberships, store products, Apple/Google/email
authentication and advertising delivery policy are retained.

This is development source only. No native build, publish, migration, real
customer write, purchase, advertising consent, provider setting or budget
change is part of this work.

## Actual journey

Open the original app's development introduction:

https://c845fd48-4223-49a2-a54f-cbec8cb8f5c3-00-4m3x2bks2bkp.expo.worf.replit.dev/?preview=onboarding

Normal anonymous `/` and the introduction both offer **Add a summit I've
climbed** before a tour or account. It opens `/add-summits`, using the existing
canonical SummitSearch component and API, not a demonstration list. Search
Helvellyn: exact summit and Lower Man have separate canonical identities and
region labels. Multiple selection is supported, limited to 50 per draft.

The sticky footer says **selected · not saved** and offers **Review**. Review
names the summits and offers **Create a free account to save** / **Sign in to
save**. Auth screens retain the bounded `returnTo=summit-selection` intent when
switching between sign-in/signup. Email verification, resend/change email,
normal social finalization and existing auth protection are unchanged.
Normal auth returns to `/add-summits?review=1`, never an automatic save.
An explicit paywall auth return still wins and is not replaced.

After auth the device selection is bound to the first current authenticated
owner and cannot be reassigned to a different account. The user must explicitly
choose **Save … to my history**. Existing owner-scoped `useMountainLegacy`
local persistence and sync are used. Confirmation follows the write; cloud
sync remains separately labelled. Existing actual personal milestones are
shown, never fictional signup ranks or GPS/virtual/competitive credit.

Quick selection creates one separate visit per summit, with unknown date/gain
and no altitude-as-ascent. For multiple peaks on one hike, the existing detailed
**Log selected peaks as one outing** remains available in Mountain Legacy.
History, shared mountain detail, repeat visits, edit/delete and duplicate merge
remain the existing tools.

Returning users have **Add a summit I've climbed** directly on the default You
Feed and Profile, alongside the existing card/history navigation. Their auth is
not labelled as a fresh signup.

## Recovery and privacy boundaries

- Drafts are device-local, expire after 24 hours and are not analytics payloads.
  Anonymous selections are not saved private history.
- Back, switching auth forms, code retry and relaunch retain the bounded draft.
  After binding, logout or another account hides all summit names in that draft.
  An explicit **Start my own selection** clears only the local pending draft,
  not anyone's history.
- Stable per-visit IDs plus existing history IDs prevent repeated taps,
  interrupted acknowledgement and retry from adding duplicate outings.
  Previously deleted outings are never silently resurrected.
- Synchronous action locks and keyed owner components fence late callbacks.
  Failed selection/save reads/writes are errors, never fabricated success.
- Only `GET /api/mountain-legacy/catalogue` is anonymous. This exposes public
  canonical mountain facts from the existing bounded read-only query, not
  owners, visits, photos, preferences, recorded routes or leaderboard data.
  All other private paths/methods still go through existing authentication
  and an independently checked verified owner; failures remain closed.
- Root privacy remains one optional prompt with defaults OFF. The duplicate
  intro prompt was removed; full independent settings and event rules remain.
  The root reserves layout space for the prompt, rather than covering content.
- **Choose where to start** jumps to the existing three purpose choices.
  Lessons remain under **About these features**. Beginner/no prior climbs
  routes never manufacture history. Paid membership copy uses actual
  Expeditions/Pro entitlements, not invented Basic prices or a forced trial.

## Evidence and remaining acceptance

Final verification:

- Full native-code suite: **2,651 passed, 0 failed, 0 skipped**.
- Workspace typechecks: **passed**.
- Full server regression in disposable private PostgreSQL (no shared database):
  **2,094 passed, 3 failed, 51 skipped**. The three failures are the same
  expedition-admin baseline identities and HTTP discrepancies as before:
  preview 503/expected 200; invalid batch 201/expected 400; unchanged draft
  setup 400/expected 201. This work did not change expedition administration.
  The 15 added public/private-boundary checks passed. Opt-in checks were not
  activated in this run and are not claimed as fresh passes.
- Real anonymous browser: real canonical Helvellyn/Lower Man and Scafell Pike
  reads returned 200; no-result query returned empty, not invented peaks.
  Review/signup named the selection; Back/reload retained it. No account was
  created or authenticated, no history was written and no purchase was made.
- At 390×844 and 360×800 the first add action was visible. Final targeted checks
  confirmed landing and lesson scrolling clears both privacy and footer,
  no horizontal page overflow, 44px collection chips and labelled checkboxes.
  Collection chips intentionally scroll horizontally. Screen-reader software,
  native dynamic text and measured full contrast audit remain manual gates.

See exported test receipts and actual anonymous browser screenshots. Mounted
tests use synthetic auth/storage/history adapters and actual route/domain
logic; these are not live signed-in or physical-device acceptance.

Automated browser review covers real catalogue reads at 390×844 and 360×800,
empty and no-result queries, exact Helvellyn selection, Scafell Pike, multi-select,
review/sign-up boundary, back/reload, beginner choices and optional lessons.
It does not submit authentication, create accounts, save real records or grant
analytics. Native SDK/provider hosts can initialize; that is not signup,
payment, analytics receipt or attribution proof.

Dedicated authorized development account checks still required on iOS and Android:

1. Use a compatible existing custom development client for the pinned SDK and
   Firebase/Clerk/RevenueCat native modules. Expo Go cannot prove those native
   integrations; installed store/internal builds do not load changed editor JS.
   No dependency/configuration/build change is included or authorized here.
2. Select exact Helvellyn/Scafell Pike signed out; sign up normally, verify,
   resend/change email, background/relaunch, cancel/retry Google/Apple.
3. Confirm the same named selection returns, still **not saved**. Verify the
   intended account, save once, check real history and personal milestones.
4. Repeat tap, relaunch and offline retry: one visit per selected summit. Cloud
   receipt is separately verified, not inferred from local success.
5. Log out/switch account with pending and in-flight work: no old names,
   history, save confirmation or late navigation is exposed to another owner.
6. Returning account: default You direct add and Profile add; repeat visit;
   existing single-outing multi-peak logging/edit/delete and GPS tracking work.
7. Keyboard, hardware Back, large text, VoiceOver/TalkBack, safe areas and
   landscape: all actions reachable. No mandatory analytics or purchase.

Do not use a real customer account, enable ad sharing or make a purchase for
these checks. Production/store behavior is not claimed to include this work.
