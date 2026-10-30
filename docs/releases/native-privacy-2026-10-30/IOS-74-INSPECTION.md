# Compiled iOS 74 inspection and upload request

## Verified archive

- EAS build: `1b0d1523-20d7-430b-9e75-246342abbd2e`
- EAS source: `70ee31cacf863aa127f1d5667d108f5f0441ae76`
- Actual IPA identity: `uk.summitready.app`, version `1.0.8`, build `74`.
- SHA-256: `82a5656f6e918cd26f95c14ff42a5dd28b2055db1ab25a6a0c56c5cc2157b5be`
- Archive downloaded from the artifact returned by EAS build-info, not rebuilt
  or repackaged. Temporary archive remains outside the repository.

## Actual compiled configuration

Read `Payload/SummitReady.app/Info.plist` and its `PrivacyInfo.xcprivacy`
directly from that IPA:

| Setting | Compiled value |
|---|---|
| FIREBASE_ANALYTICS_COLLECTION_ENABLED | false |
| GOOGLE_ANALYTICS_IDFV_COLLECTION_ENABLED | false |
| GOOGLE_ANALYTICS_DEFAULT_ALLOW_ANALYTICS_STORAGE | false |
| GOOGLE_ANALYTICS_DEFAULT_ALLOW_AD_STORAGE | false |
| GOOGLE_ANALYTICS_DEFAULT_ALLOW_AD_USER_DATA | false |
| GOOGLE_ANALYTICS_DEFAULT_ALLOW_AD_PERSONALIZATION_SIGNALS | false |
| NSPrivacyTracking | false |
| NSPrivacyTrackingDomains | empty |
| NSUserTrackingUsageDescription | absent |

All 13 collected-data entries (type, purpose, linked and tracking values)
exactly match the pinned candidate's app-owned declarations. All are marked
linked; none marked tracking. The final app manifest also contains dependency-
merged accessed-API reasons, including SystemBootTime; it is not asserted
byte-identical to the app-only source manifest.

Executable string inspection found no `ASIdentifierManager` or
`AdSupport.framework` marker, but did find `GoogleAppMeasurementIdentitySupport`.
This is supporting evidence only, not proof that every possible advertising
code path is absent. Source selects Firebase without advertising-ID support;
the actual compiled defaults above are verified. Device network testing of
no-choice/opt-in/withdrawal and legacy upgrades remains the owner's check.
No iOS Reddit relay is enabled by the app's platform-gated source.

Offline inspection can be repeated with:

    python scripts/inspectNativeRelease.py /path/to/the/exact/ios-74.ipa

The helper performs no upload, credential access, build or external request.

## Existing-build upload request

- Existing ASC app identity: `6774733078`.
- Exact build above submitted using the existing-build upload tool.
- Receipt: **`77f2e9c2-9a4d-4311-a386-32524d13c315`**.
- Tool response: **IN_QUEUE**.
- This is not confirmation that Apple received the binary, finished processing
  it or made it available to any TestFlight group.
- No agreement-related error was returned by the request. No Apple agreement
  was accepted and no public App Store review/release was requested.

The available Expo MCP exposes submission creation but no authenticated
submission-status reader. Anonymous dashboard/API reads cannot view this private
submission; that access denial is **not an Apple agreement error**. Do not infer
delivery or retry the upload merely because a status reader is unavailable.
Confirm the same receipt in the authenticated EAS dashboard/App Store Connect.

The matching production database/API/policy rollout remains blocked and has not
been performed or described as live. No tester groups or old releases changed.
