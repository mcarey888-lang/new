---
name: Expo dev domain preview routing quirk (SummitReady workspace)
description: The external Expo preview domain can route browser and Android manifest requests to sibling artifacts even while local Metro is healthy.
---

This workspace has previously misrouted requests by type: web bundle URLs received
sibling landing-page HTML (`Unexpected token '<'`), while native manifest requests
reached the API and returned 404 despite valid local Metro JSON. That was an
observed historical failure, not proof that the current proxy remains broken.

**Why:** Public routing, the addresses advertised inside a native manifest, and
native runtime compatibility are separate failure boundaries. HTTP 200 alone can
be sibling HTML; valid JSON can still advertise an unreachable internal port.
Neither establishes that the native app rendered.

**How to apply:** Compare iOS and Android manifests at local Metro and the public
Expo domain; check MIME, advertised public HTTPS launch URLs and resource
responses. If correctly addressed requests still reach sibling services, treat
that as preview routing rather than rewriting application screens or repeatedly
clearing caches.

For deterministic web screenshots, bypass the preview proxy and drive Chromium
against the local Metro port through CDP. Set an explicit device-metrics
viewport before capture. React Native Web `ScrollView` uses an internal
`overflow-y: auto` element, so scroll that element rather than `window` when
capturing content below the fold.

The managed browser tester can reach local Metro and expose inspectable screenshot
IDs, but it may not provide the image bytes for committing into the workspace.
Do not treat those IDs as substitutes when a contract explicitly requires PNG
files at repository paths.

For the editor's web simulation, keep the mobile artifact preview wrapper at `/mobile-preview.html`; using `/mobile/` makes Expo Router interpret `mobile` as an app route and show its not-found screen. The wrapper is served by the root landing artifact, not Metro, so regenerate its pnpm-resolved Expo Router entry whenever the mobile workflow starts. Use `lazy=false`: Metro lazy chunks resolve against the normal web domain and can receive landing-page HTML.

Share `/mobile-preview.html?preview=onboarding` for direct development onboarding
review, including users with a saved signed-in session. The wrapper must still
initialize at `/`; render the actual onboarding component for the preview flag.
Do not share the resulting `/onboarding` address as a working hard-load URL,
or infer a working route from HTTP 200 alone.

**Why:** Normal entry can restore a saved session to Basecamp. Direct external
onboarding URLs can render the sibling website's 404 or Expo Router's not-found
screen, so a direct onboarding review needs the working wrapper entry point.
Confirm screen identity against the onboarding step copy: its first screen is
“Higher Every Day” with Get started, and that button advances to “Two Ways to
Go Higher.” Do not mistake this first onboarding screen for the separate landing
screen or require an invented step-count label in browser checks.

**How to apply:** Verify the rendered destination through the wrapper, not only
the address bar. The preview flag is development-web-only and must bypass
session restoration without clearing account or hike storage. Use a private
window to review signed-out behavior. Label screenshots as browser renders of
current code, not evidence of the uploaded native binary.

Do not make the managed workflow depend on an ngrok tunnel.

**Why:** Replit already exposes Metro through its Expo development domain; a
tunnel session closure previously exited the whole workflow. LAN binding alone,
however, does not make a private container address reachable by cloud emulators.

**How to apply:** Preserve the public Expo proxy URL independently of whether
Metro binds locally. The owner requires Android and iOS native previews alongside
the browser preview. Verify each consumer separately; a phone-shaped browser
preview does not satisfy the native requirement.

Expo Go previews must skip RNFirebase module evaluation, not merely catch a
failed dynamic import. Keep Firebase consent, event, screen-view and erasure
identifier paths behind the same runtime availability check.

**Why:** After the public native connection repair, the owner confirmed Android
and web opened, but Android displayed `RNFBAppModule not found`. Metro can show
that error overlay even when the importing promise is caught.

**How to apply:** Detect Expo Go before importing Firebase; retain Firebase in
installed native builds. A passing mocked test is not proof of emulator rendering.
