# Android measurement internal-test preparation — partial, not build-ready

Original baseline: f0ec69611433c87ab135ccd4d410d17bbefc0f0b.
Retained measurement/dashboard source: 7edc3db636a121750672ef82f4e723d95698976a.
The private review manifest records the resulting original commit/tree identity.
No original history, signing, app identity or earlier fix is replaced.

## Applied source

* You → Account → Your privacy choices, on Android, now includes
  **Measurement test status**: actual installed version/build, hard source-OFF
  state and **Run local checks**. In Expo Go/web it never mislabels the host's
  version as the installed app. No admin access or provider credential is needed.
* The local checks exercise the actual JS readiness/controller with synthetic
  owners/choices, not the tester's account. No choice, refusal, opt-in while
  locked, withdrawal, offline, fresh controller/relaunch and owner switch must
  remain blocked without SDK, journal or authorization calls.
* Output contains only check names/statuses. It reads no account identifier,
  install/referrer ID, advertising ID, location, fitness, receipt or credential.
  It never contacts a provider or creates a conversion to test connectivity.
* PASS means only that the local JS guard passed. Installed SDK/network behavior
  and restart/later-session paid delivery are explicitly **NOT VERIFIED**.
  This is not a native collection/queue/erasure certificate.
* New EAS profile **measurement-internal** inherits production, uses
  **distribution: store**, **app-bundle**, production environment and remote
  auto-increment. This means an AAB intended for later Play INTERNAL upload,
  not an EAS privately distributed APK and not permission for public release.
* Its Android-only post-install source preflight requires exact hard-false
  const declarations for all three client locks. Enabled, mutable, duplicate,
  commented-out or environment-derived declarations fail.
* It refuses absent/undeclared/wrong-version native dependencies instead of
  creating a misleading measurement test build. A resolvable dependency outside
  the mobile manifest does not count. A synthetic positive manifest is tested,
  but the preflight never certifies autolinking, Gradle or native compilation.
* The hook is a no-op for existing profiles, including iOS production, without
  loading TypeScript or a native SDK. All original EAS build/submit profiles and
  their settings are unchanged. No dependency or lockfile version was changed.

## Native integration remains blocked here

The applicable workspace instructions at .local/skills/expo/SKILL.md say:

> ONLY use libraries from the Expo Go compatible list
> Do not install additional native libraries unless they're JS only
> Diagnostics and dependency alignment are allowed, not prebuild or native builds.

No dependency installation, Android project generation, Gradle resolution/build
or native/cloud build was attempted, including via a temporary-directory bypass.
The reviewed native installation patch remains unapplied. The new test profile
intentionally FAILS on this candidate's absent native dependency.
**Do not launch it yet or use ordinary production to conceal missing native work.**

The retained vendor7.0.4 AGP9.2.1 declaration versus the generic SDK54 wrapper is
not resolved evidence. The actual host override/classloader/toolchain result is
still unknown. The connector's read of original build96 logs exceeded its
1,000,000-byte output cap (1,075,066 bytes); no log contents were retained, and
the buildLogs interface offers no section/page filter. Repeating the same read
would not establish compatibility. Old build96 also lacked the new dependency.

An allowed native workflow must apply/review the dependency and Android-only
configuration, resolve the real lock/Gradle graph, review generated wrapper and
plugin resolution, merged permissions/components, default initialization and
purchase-connector behavior, preserved SecureStore/backup rules, and iOS
exclusion. No new AD_ID/AdServices permissions or purchase collection is approved.
These are real remaining implementation/validation gates, not completed items.

One-shot quarantine is unchanged. Restart, offline/reconnection, withdrawal or
account change cannot silently resume a previous native queue. Later-session
paid delivery remains unavailable, not fixed. With all source locks OFF, the
test expects no delivery even after an opt-in; it cannot prove active-SDK purge,
partner attribution or first-payment delivery.

## Non-secret build and backend evidence

Locally inherited configuration, not a claim about uninspected cloud overrides:
* Expo project 433cf0ca-b8a7-4472-a5bf-7adadc9c38ef, owner careyappss-organization.
* Android package and unchanged iOS bundle: uk.summitready.app.
* App version 1.0.8; appVersionSource remote, autoIncrement true.
* API host summitready.uk; Clerk live, frontend clerk.auth.summitready.uk.
* RevenueCat Test Store false; no purchase/product/submission settings changed.
* All existing submission/signing selection is retained; no credential was
  created, inspected, copied, rotated or printed.

Latest observed Android job: 256def04-5f8b-4ba2-99b0-27a56c660b1a, FINISHED,
1.0.8(96), production STORE. Its cloud commit field is null. The retained source
association is original750c2d88, not independently asserted by that cloud field.
No build was started and no remote counter was consumed. The available read
tools do not expose the current remote counter or Play maximum across tracks:
**the next unused version code is unknown; 97 is not assumed.**

No API/source/schema modification is required for these new local OFF checks.
The disabled app gates return before measurement requests; provider/table
activation is not required or authorized. The exact running public backend
revision/schema and effective cloud Clerk overrides remain unverified, as does
ordinary real-account/device compatibility. A new AAB does not deploy API fixes.
No production request or customer/database/provider write was made to prove it.

Owner-reported partner connections/mappings are retained as context: partner-only
install scope, sr_registration / sr_first_paid, in-app postbacks OFF, advanced
matching OFF. No settings were changed or independently rechecked. All app/server
AppsFlyer, direct OpenAI and Reddit source transmission locks remain false.

## Actual local evidence

* 94 existing measurement/controller/privacy checks passed in the first combined
  run. A new UI test import alias and diagnostic authorization-return type were
  initially incorrect and were fixed; the initial failing receipts are retained.
* Final new diagnostics/preflight suite: 16 passed. Mounted tester UI: 2 passed.
  **112 distinct relevant checks passed across the retained runs**, not a claim
  of a single all-green 112-test command after every edit.
* Mobile type check passed.
* Ordinary Android, iOS and web JavaScript/Hermes exports passed. These do not
  generate/link/compile native Android projects and are not APK/AAB artifacts.
  The subsequent preflight-only edit does not change those app bundle inputs.
* Original profiles compare equal after removing the newly added profile.
* Public preview screenshot captured a startup spinner, not a completed sign-in
  or the settings panel. It is not proof of successful native/web startup. No
  new crash was demonstrated. The actual settings component was checked with
  the synthetic mounted renderer, not a signed-in browser or physical device.

## Physical test checklist — only after the native gate and matching build exist

1. Use a dedicated test device/work profile and test accounts. Do not clear an
   existing user's app data or risk unsynced hikes. Install the exact new build
   from Play INTERNAL and match its version/code against the eventual receipt;
   existing96 does not contain this panel.
2. Open You → Account → Measurement test status. Ad events must say
   **OFF — source locked**. Run local checks: 8 PASS, 2 NOT VERIFIED is the
   expected source-OFF result. Any FAIL stops the test.
3. Before making an advertising choice, verify no measurement SDK start,
   attribution/authorization request or ad event. Native/network inspection is
   still required: an empty partner dashboard alone does not prove no collection.
   Record connection/event presence only, never raw tokens, IDs or customer data.
4. Decline advertising; save and relaunch. Opt in explicitly; save and relaunch.
   All ad transmission must remain OFF in both cases. Firebase's independent
   optional choice is not silently changed to grant advertising.
5. Go offline, withdraw, close/reopen and reconnect. Confirm refusal persists and
   no cached ad events escape. Repeat with account A → logout → account B; A's
   AppsFlyer grant must not grant B. Existing sign-in/offline access remains a
   separate functional check; cached sessions are not server authorization.
6. Native queue, provider acquisition attribution and real first-paid conversion
   delivery cannot be signed off with these source locks OFF. Do not make a real
   purchase, enable sharing or emit a test conversion to manufacture a PASS.
7. Capture only the version/status/checks panel, not surrounding account details.
   Report later-session delivery as NOT VERIFIED/unsupported, not successful.

Before any cloud build: obtain the allowed native configuration/toolchain
evidence, verify the effective cloud environment and unused remote/Play code,
review the candidate, then obtain the separately requested build authorization.
No public rollout, backend deployment, provider activation, budget change,
purchase, new service, database migration or remote push is part of this work.
