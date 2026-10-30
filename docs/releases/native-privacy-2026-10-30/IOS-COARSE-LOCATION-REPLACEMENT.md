# Local-only iOS replacement candidate

## Pinned source

- Local ref: `release/ios-coarse-privacy-local-20261030`.
- Immutable source: `5c902a39bde6d3944b00e375ad44a1b0f6c8e879`.
- Previously compiled and validated privacy candidate:
  `70ee31cacf863aa127f1d5667d108f5f0441ae76`.
- This local ref has not been pushed. Read-only inspection of GitHub branch tips
  found no remote branch containing the corrected candidate.

The only mobile-source file differing from the prior candidate is `app.json`.
A structural comparison, restoring the former Coarse Location purpose array in
memory, confirmed that the resulting JSON equals the prior candidate exactly.
The native source therefore retains the previously intended training, expeditions,
mountain progress/celebration, consent and UK pricing configuration.

## Declaration correction and checks

Coarse Location now has:

- App Functionality **and Analytics** purposes.
- Linked to identity: **true**.
- Used for tracking: **false**.

The canonical Expo declaration and generated local native plist match.
The existing privacy validator passed: 13 unique account-linked categories,
purposes/nontracking declaration, exact generated-plist alignment and the
existing policy coverage checks. `git diff --check` passed.
No further product-source change was made for this replacement preparation.

## Build-source blocker — no cloud job started

The exposed Expo `buildRun` interface requires an existing GitHub-backed `gitRef`
and provides no local workspace/source-archive input. The corrected snapshot is
local only, and GitHub writes are expressly disallowed for this request. The
original pushed candidate lacks the correction, so starting from it would be
incorrect even if the job succeeded.

Replit Launch is documented as creating, signing and uploading the build. No
supported build-only/pause-before-upload control was established in the available
interface. It is not used as a workaround for the required compiled inspection
before TestFlight delivery. No EAS CLI workaround or new access was attempted.

To continue without a GitHub write requires a supported build-only interface
that accepts this exact local source snapshot/archive and returns an artifact
for inspection before any upload. That capability is not exposed by the current
build tool. The alternative GitHub-backed path requires making the corrected
source available remotely, which was not authorised and was not done.

## Actual results

- New iOS build job/ID: **none; not started**.
- New actual build number: **not allocated/verified**. Do not label it 75 by
  assumption. The existing profile uses remote versioning and automatic increment.
- Replacement compiled declaration inspection: **pending a new artifact**.
- Replacement upload receipt: **none**.
- Apple processing/TestFlight availability: **not started**.
- The earlier build 74/queued receipt remains a separate historical artifact;
  it is not a binary containing this correction.
- Android: owner reports build 95 manually uploaded to Play; no new Android build
  or upload was attempted or independently re-audited here.
- Matching backend/schema deployment: **still pending**, not deployed here.

No GitHub write, artifact-link publication, store submission, public review,
production release, credential creation/change, agreement acceptance or new
native build charge was initiated. This report is retained locally.
