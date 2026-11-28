# iOS Apple rejection preparation

Original parent: `df3dd0b0ff5f10052446996487be47de3f3ace14`.
Original tree: `bc26b207321323104973e21ef0579ea47d008d56`.
The exported identity receipt records the resulting commit and tree.

## Scope

Only the iOS-rendered Apple sign-in control and iOS photo-library purpose
description change at runtime. Existing Android/email/Google callback bodies
are retained byte-for-byte. The new component's non-iOS module returns null
and imports no native SDK. Android configuration, version, permissions,
dependencies, signing configuration and existing binaries are not changed.
The separately preserved Android native reference remains
`de508f6a051494dacb7a55cf89426bbb2c285bce`.

No backend, OTA, tracking/consent, event-sharing, provider settings, database,
remote branch or store submission changes are included.

## Demonstrated source defect versus unknown device cause

The old Apple callback tests `signIn.status === "needs_transfer"`. The pinned
SDK's actual sign-in status union does not include that value. Its v3
resource exposes transferability separately; its dedicated native Apple
hook uses the underlying verification's `transferable` status. A synthetic
execution of the exact old callback with a transferable first-time result
reaches its generic error instead of transferring to signup.

The replacement uses the public `@clerk/expo/apple` entry point from the
existing 3.3.0 dependency. Its installed iOS implementation supplies a nonce,
uses token-capable resources, transfers new Apple accounts and returns
the created session. The app activates that session before successful
continuation/usage-event classification. Apple email/name may be absent
on subsequent authorization; private-relay email is never replaced or
passed separately by the app.

The generic v3 create method's declared parameters do not include the native
token. However, inspecting the installed runtime showed it spreads incoming
parameters into its request. **The declaration mismatch is not proof that
the old implementation dropped the token.** Nonce absence also has not been
independently proven to explain Apple's exact rejection.

No sanitized error code from Apple's iPad run is available, and the existing
external Clerk provider configuration cannot be verified through managed
Clerk administration. The demonstrated source defect is not an asserted
diagnosis of every first-time or returning-account failure. Provider
configuration remains an unverified possible blocker; nothing live changed.

## Missing-profile and failure recovery

An incomplete Apple signup can request first name, last name or username.
The iOS-only control asks for just those provider-required fields, then
rechecks session completion. It never invents an email, profile, phone
verification or acceptance of legal terms. Other missing/unverified
requirements retain an error and the existing email alternative.

Cancellation does not generate success events. Busy/duplicate taps are
guarded. Unmounted controls do not activate a newly returned attempt or
emit success. Activation errors and pending session tasks do not report a
completed login. An already received provider request cannot be recalled.
The existing SDK owns native-sheet/network lifetime; the app does not race
the sheet with a timeout that would allow a second native attempt.

Only existing consent-gated usage event helpers are invoked after success.
No new events or advertising transmission settings were introduced.

## Photo permission

The iOS-only `NSPhotoLibraryUsageDescription` is:

> SummitReady accesses photos you choose to set your profile or cover photo,
> attach a photo to a community post, or add a photo to your expedition journal.
> For example, choose a summit photo to add to your hike journal.

Existing picker uses were inspected in edit-profile, CommunityHub and the
expedition Basecamp journal. Expo SDK54 **configuration introspection**
retained this exact value in the effective iOS Info.plist mod result.
This is not verification of an IPA: no new binary has been produced here.
No Android permission/plugin changes or new photo-write permission were added.

## Executed checks

- 40 focused synthetic tests passed: 16 new iOS flow/configuration/component
  checks plus 24 existing social-auth classification/activation guards.
- The new checks execute the installed Apple hook with only its native and
  Clerk boundaries replaced, and mount the actual iOS component against
  synthetic boundaries.
- First-time/returning results, null/relay email, nonce/token forwarding,
  transfer, required profile completion, cancellation, activation rejection,
  ambiguous/stale session IDs, pending tasks and Android source/configuration
  invariance were covered.
- Mobile TypeScript passed after shared membership/client declaration builds.
- `git diff --check` passed.
- Development Expo web boot screenshot showed the startup/Clerk loading
  spinner without a JavaScript exception. It did not demonstrate completed
  web sign-in or native Apple sign-in and is not a physical-device test.

No provider authentication, real account, purchase or device test was run.

## Build status and exact limitation

Existing project: `433cf0ca-b8a7-4472-a5bf-7adadc9c38ef`.
Bundle identifier: `uk.summitready.app`.
Existing iOS production profile: store distribution, remote versioning,
automatic increment; app version remains 1.0.8, iPhone-only setting retained.
No signing material or credentials were read or changed.

Latest retrieved iOS result is build76, FINISHED:
`80bd41db-8b40-4043-ace0-dd169cc1802f`.
At the bounded check, IN_PROGRESS, IN_QUEUE and NEW iOS lists were empty.

**No new iOS cloud build started.** The available native build connector
accepts a GitHub `gitRef`, not this local workspace/archive. Pushing is
prohibited, and this environment prohibits using EAS CLI. Consequently an
exact-source build cannot be launched from here without violating the
constraints. A stale/unpatched GitHub ref must not be substituted.

The actual remote iOS counter, next unused number and current signing
credentials cannot be inspected with the connector's exposed read tools.
Do not assert that77 is reserved or available solely because76 is the latest
listed build. Use the existing authorized owner-local source-upload workflow,
production iOS store profile, one verified remote increment, and no auto-submit.
There is no Android build or submission instruction in this candidate.

## Physical-device gates before resubmission

1. Confirm no duplicate iOS job; verify current remote counter and existing
   signing identity. Build exactly the reviewed iOS source once.
2. Inspect the resulting IPA's app/version/build, Apple entitlement, bundle ID
   and exact `NSPhotoLibraryUsageDescription`.
3. On the reviewer-class iPad (where available) and an iPhone, exercise both
   auth screens: first-time Apple signup, returning Apple sign-in, Hide My
   Email, cancel/retry, missing name/profile fields, failed/offline recovery,
   and session activation. Record only non-sensitive failure descriptions.
4. Exercise the existing email and Google alternatives without altering
   provider settings. Check that cancellation leaves alternatives usable.
5. Trigger photo selection in profile/cover, community and expedition journal;
   inspect the actual system prompt, decline, then limited-library selection.
6. Confirm tracking/share controls remain unchanged and OFF as configured.
7. Do not submit to App Review or release until the owner approves the actual
   device evidence and artifact.
