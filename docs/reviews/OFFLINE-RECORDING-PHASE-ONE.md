# Offline recording phase one

Baseline: original editor `7879f55b262c1686e6636a18cbb1fa0aecd06983`.
No production/backend or store activation is included.

## Boundary

An installed Android/iOS app remembers the last Clerk-loaded account in
instance-scoped SecureStore. This record is only a local recording owner, NOT
a valid server session, login bypass or membership receipt. This version must
have opened successfully under that account at least once before its first
offline cold start. Fresh sign-in still requires internet. Web is unchanged.

While Clerk is unavailable, returning owners can explicitly open a restricted
mapless recorder. Cold startup with confirmed offline connectivity also offers
it when Clerk restored locally. The normal app is not replaced if connectivity
is lost after ordinary startup: an existing recording stays mounted.

The restricted tree omits subscriptions, native analytics startup, challenges,
remote map lifecycle, sharing-default prompts, normal navigation and server sync
bridges. Only the existing AppProvider and real hike recorder are used, with
the selected owner's local identity and a token getter that always returns null.
Membership is forced to free even if a subscription context were present.
Route parameters cannot request a saved/remote route in this entry path.
GPS permissions, background task, point ingestion, checkpoints, recording IDs,
local hike save and the ordinary owner-scoped outbox are reused.

Leaving after Save/Discard leads to a limited local landing. It does not log
the user into the full app. Reconnection alone never changes recording owner
or unmounts a local recording. A different Clerk identity revokes the old UI;
its recoverable checkpoint remains in its original owner's storage.

Logout/account deletion clears this local authority before signing out.
A non-secret durable denial marker prevents a failed SecureStore deletion
reviving access after process restart. Failure of both revocation writes is
reported instead of falsely completing logout. Read failures deny local entry.
The old native credential cache and its write ordering are unchanged.

Existing recorded-hike sharing defaults/explicit audience choices are retained.
A local save does not itself constitute publication. Authentication and
acknowledgment are still required for later owner-scoped sync. No new permission
is given to another account or to a server by this local identity.

## Remaining map/route dependencies

No offline map package was added. The main online map remains a server page
with MapLibre CDN resources, provider tiles and terrain. In the local recorder,
no map page mounts, elevation-bank query is disabled and no health probe runs.
The screen states that the session is unverified, maps/routes are unavailable
and GPS still records. Local data/outbox may persist without network; actual
upload needs the original account's authenticated token.

## Focused verification

Run from the workspace root:

    pnpm --dir artifacts/summit-ready exec vitest run utils/offlineRecordingOwner.test.ts utils/offlineOwnerRuntime.test.ts utils/offlineRecordingGate.test.tsx utils/offlineRecordingHandlers.test.ts utils/clerkTokenCache.test.ts utils/clerkStartupFallback.test.ts utils/activeHikeSession.test.ts utils/syncOutbox.test.ts utils/recordingLostAck.test.ts utils/recordingWarningMounted.test.ts utils/recordedHikeLibrary.test.ts --maxWorkers=2
    pnpm --dir artifacts/summit-ready run typecheck

Synthetic tests mount the actual gate with Clerk/network/storage boundaries,
execute the real recorder start callbacks and real AppProvider save callback,
and use the real queue/deduplication code. They do not prove OS background
behavior, installed Clerk offline initialization or real device persistence.

Retained execution, 2026-11-09, baseline HEAD above plus this working-tree delta:

- Final selected regression run: 13 files, 122 passed, zero failed. This includes
  the five new selections (35 tests) and existing token/recovery/outbox/recording
  protections; do not add overlapping earlier run counts.
- Mobile TypeScript: exit 0.
- Ordinary local Expo export for Android, iOS and web: exit 0. This is JavaScript/
  Hermes export, not a native build, installation or store submission.
- Raw receipts: generated-artifacts/offline-phase-one-tests.log,
  offline-phase-one-types.log and offline-phase-one-export.log.
- SHA256 respectively:
  2768e3845afe29cedf0433496053fc1f40ff273c051d176eee0fc0c8f21cdab9,
  ebc0e1db96e17b25989b9876fba946018099fd81427f9d0182ec9dd0290c6e3f,
  7641635b2c7e4761bf7edf929d1baaeb9e7aeb603d84dc785cf5e690ac604953.
- Initial development browser screenshot reached the existing unauthenticated
  loading screen without a JavaScript exception; it does not validate native
  offline behavior or the restricted recorder.

## Physical Android/iOS airplane-mode acceptance

1. Install a newly authorized build containing this change (96/75 do not).
   Open online and sign in as test account A once. Grant foreground/background
   location through the existing disclosure flow.
2. Force-close the app, enable airplane mode, reopen. Without waiting for a
   Clerk response, open the mapless recorder. Confirm no paid access is offered.
3. Start without naming/loading a route. Walk outdoors, lock the device, reopen,
   pause/resume and finish. Verify time/points/distance follow the real GPS.
   Save using an explicit audience; confirm the local landing, then restart
   offline and ensure the saved hike is retained in A's local library on return
   online. No automatic claim of upload success is acceptable.
4. Interrupt an active hike, reopen offline and resume the same activity.
   Check original points/time and no duplicate recording after Save retry.
   Existing recovery rules (including checkpoint-age handling) remain in force.
5. Start normally online, then lose signal mid-recording. The recorder must not
   disappear or restart. Its offline map notice must not block Finish/Save.
6. Reconnect during a local recording: it must stay mounted. Finish, return to
   normal app and authenticate as A. Confirm one synced hike after reconnect/
   retry; repeating sync must not duplicate it.
7. Sign out explicitly. Restart offline: A must not be offered. Sign in as B
   online, restart offline: only B may record/recover. A's recording must never
   appear in B's local recorder or upload with B's token.
8. Test denied background permission, low/disk-full storage and GPS unavailable.
   No checkpoint write must mean no start; no library write must mean no false
   Save success. Preserve the existing foreground-only warning and retry UI.

Actual airplane-mode/device/store validation is pending. No publication,
provider configuration change, live database write or native cloud build is
part of this implementation.
