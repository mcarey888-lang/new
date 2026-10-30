# Compiled Android 95 inspection and internal-upload blocker

## Verified final archive

- EAS build: `062e4e0e-ca7c-4c49-ac6d-d62a8411cd74`, **FINISHED**.
- EAS source: `70ee31cacf863aa127f1d5667d108f5f0441ae76`.
- Actual AAB identity: `uk.summitready.app`, version `1.0.8`, version code `95`.
- SHA-256: `77765c8ea4bad54b1ca88bb04da22d61de9e134d6ae97769a5098d0bc1434632`.
- Downloaded the exact EAS artifact; no rebuild, repackaging or signing change.

## Actual compiled manifest checks

Read the protobuf Android manifests from the AAB using the AOSP
`tools/aapt2/Resources.proto` field layout, not an Expo source manifest.
The archive contains the `base` manifest and no additional feature manifests.

All are **absent**:

- `com.google.android.gms.permission.AD_ID`
- `android.permission.ACCESS_ADSERVICES_AD_ID`
- `android.permission.ACCESS_ADSERVICES_ATTRIBUTION`
- `android.permission.ACCESS_ADSERVICES_TOPICS`

Actual application metadata:

| Setting | Compiled value |
|---|---|
| firebase_analytics_collection_enabled | false |
| firebase_analytics_collection_deactivated | false |
| google_analytics_adid_collection_enabled | false |
| google_analytics_ssaid_collection_enabled | false |
| google_analytics_default_allow_analytics_storage | false |
| google_analytics_default_allow_ad_storage | false |
| google_analytics_default_allow_ad_user_data | false |
| google_analytics_default_allow_ad_personalization_signals | false |
| google_analytics_automatic_screen_reporting_enabled | true |

`collection_deactivated=false` does not mean collection is initially enabled:
the separate enabled/storage flags above are false, permitting the app's
optional-consent controls to enable analytics only after choice. Automatic screen
reporting remains configured, subject to collection consent. AAID/SSAID remain
disabled, including after analytics opt-in.

This verifies compile-time configuration, not runtime network traffic or Google's
store-form answers for all installed historical versions. Opted-in Android Reddit
measurement in the candidate remains distinct from use of Advertising ID.

Repeat offline:

    python scripts/inspectNativeRelease.py /path/to/the/exact/android-95.aab

Decoder checks passed for a synthetic protobuf AAB including a compiled false
boolean and explicit failure on truncated protobuf. The archive's identity and
all expected privacy flags were independently asserted after decoding.

## Internal-only upload attempts

1. Existing-build upload requested for this exact EAS ID, existing Expo app,
   **track `internal` only**.
2. Adapter rejected it:

       GraphQL error: contains a conflict between exclusive peers
       [googleServiceAccountKeyId, googleServiceAccountKeyJson]

   No Android submission receipt was returned.
3. Tried selecting only the already configured credential file through the
   official GoogleAuth SDK. No key contents/tokens were printed or inspected,
   and no credential/IAM/configuration change was made.
4. Google rejected authentication, **HTTP 400**, OAuth **`invalid_grant`**,
   **`Invalid JWT Signature.`** This happened before an edit ID or bundle upload
   was obtained. No track, tester list, production release or store metadata changed.

**Current result: finished and inspected; NOT uploaded to Google Play.**

The selected local credential is not usable. The available Expo upload tool does
not expose a parameter to select only its existing managed key ID instead of
also passing key JSON. Do not create another build or rotate/create credentials
as an unapproved workaround.

The concrete remaining routes are: correct the connector's selection to use one
existing valid managed credential, or upload this exact AAB through the existing
authorised Play Console account to Internal testing. Neither was performed.

The offline operational helper defaults to inspecting/discarding a temporary edit
and uses `--upload` explicitly; it refuses checksum/version mismatches, changes no
non-internal tracks, never changes testers, and commits only with
`changesNotSentForReview=true`. In these attempts authentication failed before any
edit. It is not a new product feature, a replacement credential, or evidence of a
successful upload.

The matching production API/schema/policy deployment remains blocked and is
**not live** as a result of this work. Device testing remains the owner's step.
