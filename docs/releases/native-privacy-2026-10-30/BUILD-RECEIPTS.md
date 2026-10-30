# Native build and testing-upload receipts — 30 October 2026

## Verified source and preservation

- Candidate commit: `70ee31cacf863aa127f1d5667d108f5f0441ae76`
- Pushed immutable ref: `release/native-privacy-20261030`
- Pushed preceding-work backup: `backup/before-native-privacy-20261030`
- Backup commit: `c413b5735989eabfe6960d18ae9500c24472bb97`
- Existing policy-only ref remains `release/policy-website-20261030` at
  `78b3ba9be33603a58a8c8924d7b18a49d9c23054`.

## Jobs accepted by Expo

Both requests explicitly used `autoSubmit: false`, production profile,
`artifacts/summit-ready` base directory and the candidate's full commit hash.
Both subsequent build-info records confirmed that exact source, STORE
distribution and production profile.

| Platform | Build ID | Creation time (UTC) | First observed state |
|---|---|---|---|
| iOS | `1b0d1523-20d7-430b-9e75-246342abbd2e` | 2026-10-30 15:48:01 | IN_QUEUE |
| Android | `062e4e0e-ca7c-4c49-ac6d-d62a8411cd74` | 2026-10-30 15:48:05 | IN_PROGRESS |

At the initial follow-up check, both jobs were **IN_PROGRESS**. Android had allocated
**1.0.8 (95)**; iOS had not yet returned its version/build number.
Do not guess the iOS number, and do not mistake job acceptance for completed native
compilation, final manifest verification, artifact availability, store upload,
TestFlight/Play processing or public rollout.

Track:
- https://expo.dev/accounts/careyappss-organization/projects/summitready/builds/1b0d1523-20d7-430b-9e75-246342abbd2e
- https://expo.dev/accounts/careyappss-organization/projects/summitready/builds/062e4e0e-ca7c-4c49-ac6d-d62a8411cd74

The Expo project UUID is `433cf0ca-b8a7-4472-a5bf-7adadc9c38ef`; the IDs above
are authoritative if a dashboard slug changes.

## Latest compiled verification and testing-upload result

Both existing builds have now **FINISHED** at the exact candidate source:

| Platform | Final version | Compiled inspection | Store handoff |
|---|---|---|---|
| iOS | 1.0.8 (74) | IPA identity, 13-category privacy manifest and analytics/advertising defaults checked | Existing-build upload queued, receipt `77f2e9c2-9a4d-4311-a386-32524d13c315`; Apple delivery/processing/tester availability unverified |
| Android | 1.0.8 (95) | AAB identity, all module manifests, no AD_ID/AdServices permissions and disabled analytics/AAID/SSAID defaults checked | Blocked before upload: adapter credential-selection conflict; single existing local credential rejected with `invalid_grant: Invalid JWT Signature.` |

Detailed archive hashes, actual compiled flags, inspection method and boundaries:

- [iOS 74 inspection and upload request](IOS-74-INSPECTION.md)
- [Android 95 inspection and upload blocker](ANDROID-95-INSPECTION.md)

No duplicate builds, product changes, new credentials, IAM changes, public store
review/release, tester-list changes, production deployment, production migration,
customer-data cleanup or real provider erasure occurred. The matching production
backend/schema rollout remains blocked by web sign-in; it is not claimed live.
Real-device testing and provider operational decisions remain outstanding.

## Local-only iOS Coarse Location replacement

The corrected replacement is pinned locally at
`release/ios-coarse-privacy-local-20261030`,
`5c902a39bde6d3944b00e375ad44a1b0f6c8e879`.
Declaration checks passed. No new job, actual build number, compiled artifact or
upload receipt exists: the available build interface requires GitHub-backed
source, while this request forbids GitHub writes. The corrected local candidate
must not be confused with the already compiled build 74.

See `IOS-COARSE-LOCATION-REPLACEMENT.md` for scope, verification and the precise
missing local-source build capability. No new Android build was requested;
the owner reports manually uploading build 95.
