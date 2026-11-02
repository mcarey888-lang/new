# Undeployed session-retention review

## Source

- Baseline: `8aaf0367f757bac87e26436b8ad6d81e543cba4d`.
- Owner-reported production deployment: `97b89fc5-fcbd-48dc-bc76-70edbfad7930`.
- Branch: `review/session-retention-8aaf`.
- Worktree: `.local/review-worktrees/session-retention`.
- Independent of the administrator patch; no merge/cherry-pick into the editor
  or a production branch was performed.
- Editor `0482e3a5830d335fd7235ebc87550c7c49f7546a` was preserved.

## Before / after

Before: native failed writes saved a memory fallback, but native reads did not
use it. Failed/timed-out reads deleted durable credentials. A 30-second Clerk
startup delay cleared tracked credentials irrespective of their validity.

After:

- Native writes make their same-process token available in memory immediately.
  Native reads use that fallback as well as web reads.
- Read failures/timeouts return the available fallback/null without deleting
  persisted credentials. Existing two-second IO bounds remain.
- Revision fencing prevents an already-started read from reviving a token
  after explicit clear or overwriting a newer in-memory save.
- Explicit clear/sign-out still clears memory and attempts native deletion;
  instance namespaces remain unchanged.
- The loading UI still has eight-second/30-second fallbacks, but neither
  deletes credentials. Clerk still owns identity/session verification.
- No sign-in bypass, provider setting, key change, new storage migration,
  GPS/history/plan transformation, price or product change.

## Checks completed

- 69 tests / seven files: token cache (including iOS/Android fallback,
  temporary failure/retry, stalls and explicit sign-out), startup scheduling,
  password sign-in, auth availability, active-hike ownership, sync outbox and
  expedition progress.
- 17 tests / four files: Basecamp mountain layout, trial eligibility,
  expired-membership recording and paywall auth return.
- 27 tests / four files: expedition summit/celebration transition,
  stage contributions, freely chosen stage order and training setup drafts.
- Mobile TypeScript check and whitespace check passed.
- Existing read-only release-profile checker passed: preview and production
  deliberately use the live API/live Clerk frontend. That is not environment
  isolation; development also targets the production API with test auth.
- Existing privacy validator passed canonical Expo declaration/policy checks.
  It explicitly SKIPPED generated native plist comparison because that file is
  absent in this baseline. No compiled binary privacy claim follows.
- No new iOS/Android binary, upload or deployment was started.

## Remaining gates and limitations

- Memory fallback is same-process only. If native secure storage cannot write,
  cross-restart retention cannot be promised.
- Native IO timeouts do not cancel an underlying OS storage operation. Late
  native-write/delete ordering and storage failures still need physical-device
  testing; read fencing is not an erasure guarantee for stalled native writes.
- Test cold start, offline/slow startup beyond 30 seconds, explicit sign-out,
  account switching, process termination and secure-store recovery on devices.
- Google/Apple callback settings and server/client Clerk alignment remain
  separate, unverified runtime gates; no provider configuration was changed.
- Combining these patches into a future intended release must preserve newer
  editor product work, then get appropriate native builds and compiled
  inspection/device testing. This isolated baseline is not a replacement for
  the newer editor or proof of production readiness.
- No backend commit was inferred from the mobile build receipt.
