---
name: Elevation Bank hero contract
description: Approved navy Profile composition, personal Legacy totals versus separate Bank credit, and fixed reviewed artwork.
---

Keep the approved navy hero composition and icon artwork as Profile's primary Mountain Legacy entrance. Its real figures are owner-scoped personal lifetime history, with GPS/manual/estimated breakdown; Bank credit stays a separate link/balance, never added to that same activity again. Unknown values stay dashes, and no year-on-year figure is invented. The existing Bank mode still uses actual API credit on other surfaces.

**Why:** The user approved the original composition, then explicitly repurposed it for real Mountain Legacy instead of fictional sample figures. A Bank API failure must not replace the approved composition or turn unknown credit into zero. Personal claims and verified credit have different authority.

**How to apply:** Preserve the composition, existing artwork and appropriate reviewed SVG marks. Keep samples in a separate optional private section, not the real identity/hero metrics. Label chart periods; unknown/year-only dates contribute eligible lifetime gain but are never assigned to invented months. Legacy must match the existing dark navy/blue brand, not a standalone sage theme. Protected queries must wait for the Clerk bearer getter; authentication failure is never a zero balance.

The Bank hero's scene is a fixed reviewed composition: a hiker overlooking a sunlit mountain range. It must not change to the current goal mountain's photo. Older generic Bank panoramas are not fallback artwork for this surface.

**Why:** The approved render used that composition, but the live Profile passed a goal-dependent image resolver and displayed a glacier instead. The user explicitly rejected this substitution and asked for the original Claude visual.

**How to apply:** Keep Bank presentation imagery separate from named mountain/route identity imagery. Replace legacy art where an exact approved equivalent exists; do not put the generic Bank scene onto route cards merely to eliminate old images.

In this app's Expo web preview, `react-native`'s `Image.resolveAssetSource` is not callable even though the code typechecks. It crashes the whole Profile at render time.

**Why:** A compile-and-test pass missed this platform-specific failure after the approved Bank scene was wired in.

**How to apply:** Pass bundled image `require(...)` directly as an `expo-image` source; for cross-platform image changes, confirm the web bundle starts and do not infer runtime compatibility from typechecks alone.

Development Bank availability is a two-part condition: a Clerk-authenticated API request and an enabled Stage 2 ledger against an actually present development schema. A local manual subtotal can exist even while either condition fails.

**Why:** A missing bearer returned an authentication redirect in preview; independently, the development ledger gate was off even though its tables existed. A successful login alone would still not have produced an API-backed zero or balance.

**How to apply:** Distinguish an authenticated zero response from an error. Before enabling ledger reads/writes in another environment, verify that environment's schema and release policy; the production gate is intentional and must not be bypassed just to make the hero appear.

An API redirect from the preview despite the frontend being signed in can indicate that the preview's Clerk development publishable key and the API's live Clerk secret belong to different environments. In this project, this mismatch was confirmed by the live-key-only redirect path versus the frontend's development-key warning; with a matching development secret, unauthenticated requests receive a JSON 401 instead. Preserve the live key for production; do not bypass authentication to make ledger data visible.

**Why:** A development request still returned an authentication redirect after token-getter ordering was fixed. The frontend reported development keys, while the route's auth wrapper only redirects with the live secret. Ordering alone cannot make a development token valid to a live Clerk instance.

**How to apply:** Use a separately supplied matching development secret for development API verification, leaving production credentials untouched. Do not assume a local self-reported figure is server credit.