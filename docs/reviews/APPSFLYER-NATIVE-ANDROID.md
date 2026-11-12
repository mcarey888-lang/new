# Disabled Android native adapter and unapplied installation plan

Original baseline: 5abeaa9954b856d7f27fc89692380552673c71e9.
The private review archive identifies the original result/tested commit/tree,
before/after bytes, protected files, commands, test receipts and patch hashes.
The independently reviewed 0044054b committed-dispatch fix remains unchanged.

## Applied versus prepared

Applied, JS-only:
* A guarded adapter for the pinned RNAppsFlyer native RPC interface. It loads
  neither native environment nor SDK core before release/current-consent
  permission. Native lookup is non-enforcing; absent/unsupported modules return
  optional unavailability rather than throwing a preview error.
* Lazy production binding and controller integration, with listener disposal.
  The vendor root entry is never imported: it eagerly constructs optional
  PurchaseConnector emitters. Adapter calls use the installed real core7.1.0.
* Guarded Android-installed-only app observer. Even a future source activation
  does not attach measurement storage/network/native observers in iOS, web or
  Expo Go. Essential children remain rendered independently.
* An inert Android-only config plugin and a patch generator. Neither is
  registered in the original app configuration.
* Synthetic adapter, race, preview, manifest/backup and configuration tests.

Prepared but NOT APPLIED:
* Exact dependency request react-native-appsflyer7.0.4, using the existing
  dependency section alongside the already installed JS core.
* app.json registration of our Android-only plugin, not the vendor plugin that
  also changes iOS AppDelegate.
* react-native.config.js excluding this one dependency from iOS autolinking.
* No activation change. No credential or provider value is supplied.

The generator produces native-installation-UNAPPLIED.patch and a configuration
plan with exact before/after hashes. git apply --check is read-only. Applying it
to a disposable file copy verifies resulting hashes and unchanged iOS/Android
settings, but does not install anything.

This environment's Expo workflow forbids installing non-Expo-Go native packages.
It is not a technical inability of Expo/Replit or the existing Play app.
No native dependency, lockfile, iOS, app.json, EAS or service config is changed.
The installation patch intentionally has NO generated native dependency lock.
An allowed dependency workflow must resolve/review pnpm-lock.yaml before building;
this export is not a complete native build-input archive.

## Pinned official contract and newly identified build risk

AppsFlyer upstream v7.0.4 tag points to commit
9138d3e2afbf16b51647e2f070f935a83f8a7aff (public GitHub ref evidence).
Public source inspected: package.json, index.ts, src/rn-transport.ts,
src/NativeAppsFlyer.ts, expo/withAppsFlyer.js, Android build.gradle and Expo guide.
Relevant contracts: RNAppsFlyer.executeRpc(JSON), success/data response,
RNAppsFlyer_rpcEvent envelopes, and core7.1.0's Android argument transformations.
The adapter allowlists required calls/events, sanitizes native failures and
denies stop(false). It is our integration against a version-pinned bridge
contract, not a claim that its low-level API is stable across SDK versions.

The source declares AGP9.2.1 and native SDK BOM7.0.4. Earlier peer evidence
(RN>=0.76, New Architecture; this app RN0.81.5/Expo54) did NOT establish Gradle/
AGP build compatibility. No native compilation or toolchain upgrade is performed
here. Review the resolved Android toolchain in the allowed native environment;
do not change Expo/RN/AGP versions blindly or claim the patch is build-verified.
The public Android manifest fetch was unavailable; merged permissions and native
startup remain unverified. Source-reference hashes are documentation-response
hashes, not installed tarball or APK attestation.

Official source reference:
https://github.com/AppsFlyerSDK/appsflyer-react-native-plugin/tree/v7.0.4
No account/provider configuration API, private key, conversion endpoint or live
event was accessed. Public documentation/source reads are not provider validation.

## Backup, permissions, iOS

The prepared plugin registers Android manifest/Gradle mods only and sets
PurchaseConnector false. It preserves existing allowBackup, fullBackupContent,
dataExtractionRules, unrelated permissions, XML resources and tools:replace
entries. AD_ID and both existing AdServices permissions remain removed.
No backup XML or existing SecureStore option is rewritten.

To avoid silently changing backup policy, the plugin REFUSES a generated
manifest unless backup is explicitly disabled OR both app-owned backup-rule
references are explicit. Current app.json alone does not establish the final
generated manifest's backup settings. Obtain that non-secret manifest evidence
in the allowed native workflow and retain original secure-storage exclusions.
This can deliberately block installation until evidence exists.

The prepared config preserves the entire Expo iOS object and excludes native
iOS autolinking for this dependency. Tests prove source/config object behavior,
NOT a generated Podfile/AppDelegate/IPA diff. That native output still needs
verification. Android-only JS init cannot substitute for native exclusion.

## Test coverage and privacy limits

Real installed JS core + synthetic native module and event emitter exercise:
disabled/unconsented zero-access; iOS/web/Go scope; missing/malformed module;
RPC JSON; privacy-before-init; all-partner sharing blocked; session-ready start;
authenticated business-event handoff; delayed environment/core/UID/init; stale
callbacks; withdrawal, account change and disposal. One initial test expected
blocked where revoked native response correctly returns unavailable; its
expectation was corrected, not the privacy guard weakened.

Manifest tests preserve app-owned backup references and unrelated permissions,
reject invalid policy/namespaces, disable PurchaseConnector, and prove no iOS
Expo mods. Patch application is tested in disposable files only.

Source flags remain false on client/server/direct OpenAI. One-shot quarantine
still refuses cached-queue restart after revocation, account change, offline
interruption, failure or process restart. No auto-retry or stop(false) is added.
Synthetic JS evidence cannot prove native startup collection, SDK device IDs,
network traffic, provider erasure, queue purge or in-flight recall.

## Concrete remaining steps

Without owner input, in a workflow permitting native packages:
1. Review/apply the prepared patch; resolve and review the dependency lockfile
   and native/Gradle compatibility. Do not enable any tracking.
2. Inspect generated Android manifest/backup references and iOS exclusion.
   Keep existing secure-store/backup behavior; resolve demonstrated conflicts
   without removing app functionality or silently adopting SDK backup rules.
3. Repeat the focused source/config checks against the actually resolved SDK.

Requires separate build/device/provider access or authorization:
* An installed Android binary for native linking, no-preconsent-collection,
  merged AD_ID removal, network/queues, airplane-mode transitions, logout,
  account switching, deletion and one-shot restart tests.
* Native iOS output verification to establish no SDK linkage/startup change.
* Existing free-plan feature/quota and erasure evidence, provider-generated
  attributed-only link/postbacks, and later explicit activation/release review.
No generic permission question or replacement CAPI key is needed. The owner
already approved Android preparation; no key is accessed by this work.
