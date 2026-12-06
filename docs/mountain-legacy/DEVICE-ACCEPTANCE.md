# Dedicated-account device acceptance

**Do not use the production app/account or change live settings to do this.**
Record candidate hash, OS/device, client build, Metro origin and API origin.
Never send a password/token in chat or screenshots.

## View the current development source safely

### Native client prerequisite (verified configuration, not an installed-client claim)

The source declares Expo `~54.0.37`, React Native `0.81.5` and New Architecture.
It includes native Firebase/RevenueCat integrations and platform-specific native
configuration. An acceptable existing client must have that compatible native
runtime/modules, support loading Metro development JavaScript, and, on physical
iOS, be signed/provisioned for that device. No such owner-installed client has
been established. An ordinary standalone internal/store build105 does not load
the current development source. Expo Go does not contain the full native
integration set and cannot establish complete acceptance.

The existing `development` profile has `developmentClient: true`, but
`expo-dev-client` is not declared. If no compatible Metro-capable native debug
client already exists, the standard custom development-client path requires a
separately approved addition of a compatible `expo-dev-client` dependency and
generation/installation of development binaries for each platform. Neither the
dependency/configuration change nor any build is authorized or performed here.
Do not overwrite the installed owner app or erase its data; signing, app identity,
development Clerk environment and development API routing need review first.

Browser review can use the existing development preview with ordinary private
sign-in, but does not replace native photo/GPS/share/accessibility acceptance.

1. Open this original workspace's **SummitReady development preview**. Its managed
   Expo and API workflows must be running. Open externally if required and sign
   in privately with an authorized **dedicated development Clerk account**,
   using normal app sign-up/sign-in. No handoff or auth bypass is required.
2. The development script binds EXPO_PUBLIC_DOMAIN to REPLIT_DEV_DOMAIN; check
   that requests really use this project's development API, not summitready.uk.
   Stop before writes if an override points at production. Do not change Clerk,
   provider or secret configuration just to get through this test.
3. On iOS and Android use an **already installed compatible development client**
   and the development URL/QR shown by the current Expo workflow. A standalone
   store/internal build105 does not load these changes. Do not run EAS Build,
   Submit, Update/OTA, Publish or a production deployment.
4. If no compatible development client exists, stop: browser/isolated images can
   review presentation, but native acceptance needs later explicit build
   authorization. Do not silently substitute Expo Go for unavailable native
   modules or claim its results verify SDK/native flows.
5. Keep Firebase/Reddit/ChatGPT choices OFF; all advertising source locks and
   tester enrollment remain unchanged. No purchase, subscription changes,
   public post or new integration is needed.

## Checks (pass/fail + screenshot/notes per platform)

| Area | Verify |
|---|---|
| Empty/loading/error | Fresh QA history; no invented totals/highest; unknown differs from confirmed zero; Bank unavailable differs from zero |
| Primary entry | You → Profile hero opens Legacy; Bank icon/link opens Bank only; private sample never replaces real metrics |
| Calculation | One outing/two selected peaks counts gain once; another visit adds an outing not a unique; GPS/manual/estimate labels; unknown date/gain; year-only not assigned a chart month |
| Edits/deletion | Actual fixture stats/achievements recalculate; inspect totals rather than adding Bank/sample numbers; no training/virtual credit |
| Layout/accessibility | Notched safe areas, scroll then Quick add/Log/detail/back, keyboard and bottom buttons, 320-ish/narrow width, largest text, VoiceOver/TalkBack, both system schemes (current palette is dark in both) |
| Gallery/collections | Bright/dark images and offline fallback, full names via accessible label/detail, gallery/map/timeline/Table, filters; unavailable collection/route facts remain unavailable |
| Navigation | Saved hikes opens completed-hike detail, not discovery/planned data; Track options → Your saved routes → select → Start/clear; retry/empty and rapid reopen; never replace an active hike |
| Offline/relaunch | Create/edit a QA outing offline, fully terminate/reopen, reconnect: same ID once, pending work retained, no duplicate gain or lost photo reference |
| Two clients | Same dev account/environment: A offline edit, B online edit same outing, reconnect A → explicit conflict; test keep mine/server/both and deletion, preserving versions; repeat with relaunch while pending |
| Photos/privacy | Use non-sensitive QA images; upload/restart/download/delete; referenced-delete safeguard; offline retry; second dev account cannot see first account's history/photos/samples; sign-out clears visible caches |
| Rankings | Manual/estimated/virtual history never ranks. Opt-in and optional coarse region are separate; following is not mutual friendship; opt-out hides rank. No precise location/public post |
| Actual recording | Only a genuine safe outdoor walk after opt-in may test prospective GPS eligibility. Record uncertainty/rejection honestly. Physical summit verification requires an actual visit; never spoof or drive a trace |
| Existing flows | Sign-in/out/retry, normal free onboarding (legacy step skippable), existing training/expedition/readiness, GPS pause/resume/save, Bank access and existing subscription access (no buying/cancelling) |
| Share | Branded card has correct actual QA stats, no private notes/photos by default; native share/cancel; no automatic public posting |

For duplicate merge, use two QA representations of the **same** outing and
confirm one gain plus preserved memories/photos; do not merge different walks.
For account erasure, use only the disposable development account after checking
there are no real records/subscriptions; acknowledge irreversibility and pending
external-provider wording. Never erase the owner's/family/customer account.

Return redacted screenshots and failures with candidate/time/platform. These
manual results are still outstanding; isolated images and synthetic GPS/Clerk
adapters are not substitutes.
