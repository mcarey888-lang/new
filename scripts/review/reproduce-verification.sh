#!/usr/bin/env bash
# Only selected isolated checks. No provider, production, native build or upload.
set -euo pipefail
cd "$(dirname "$0")/../.."
run() { python scripts/review/run-stamped-check.py "$@"; }
run 03-isolation node scripts/review/check-lifecycle-isolation.mjs
run 04-library-types pnpm exec tsc --build lib/membership lib/db lib/api-zod lib/api-client-react lib/integrations-openai-ai-server --pretty false
run 05-selected-regressions pnpm --dir artifacts/summit-ready exec vitest run --config ../../scripts/review/verification.vitest.ts \
  artifacts/summit-ready/utils/subscriptionListenerMounted.test.ts \
  artifacts/summit-ready/utils/recordingWarningMounted.test.ts \
  artifacts/api-server/src/__tests__/recordingHandlerLostAck.test.ts \
  artifacts/summit-ready/utils/subscriptionCompletion.test.ts \
  artifacts/summit-ready/utils/subscriptionIdentity.test.ts \
  artifacts/summit-ready/utils/backgroundGpsDiagnostics.test.ts \
  artifacts/summit-ready/utils/recordingLostAck.test.ts \
  artifacts/summit-ready/utils/clerkTokenCache.test.ts \
  artifacts/summit-ready/utils/clerkStartupFallback.test.ts \
  artifacts/summit-ready/utils/clerkPasswordSignIn.test.ts \
  artifacts/summit-ready/utils/authAvailability.test.ts \
  artifacts/summit-ready/utils/activeHikeSession.test.ts \
  artifacts/summit-ready/utils/syncOutbox.test.ts \
  artifacts/summit-ready/utils/expeditionProgress.test.ts \
  artifacts/summit-ready/utils/basecampMountainLayout.test.ts \
  artifacts/summit-ready/utils/membershipTrial.test.ts \
  artifacts/summit-ready/utils/membershipExpiryRecording.test.ts \
  artifacts/summit-ready/utils/paywallAuthReturn.test.ts \
  artifacts/summit-ready/utils/expeditionSummitTransition.test.ts \
  artifacts/summit-ready/utils/expeditionContribution.test.ts \
  artifacts/summit-ready/utils/expeditionStageOrder.test.ts \
  artifacts/summit-ready/utils/trainingSetupDraft.test.ts \
  artifacts/summit-ready/utils/expeditionTrackHandoff.test.ts \
  artifacts/summit-ready/utils/mountainArtworkSlots.test.ts \
  artifacts/summit-ready/utils/expeditionStageArtwork.test.ts \
  artifacts/summit-ready/utils/manualExpeditionStage.test.ts \
  artifacts/summit-ready/utils/manualStageReturn.test.ts \
  artifacts/summit-ready/utils/trainingApproaches.test.ts \
  artifacts/summit-ready/utils/trainingFormRecovery.test.ts \
  artifacts/summit-ready/utils/recordedHikeRecovery.test.ts \
  artifacts/summit-ready/utils/recordingOutcome.test.ts
run 06-mobile-types pnpm --dir artifacts/summit-ready run typecheck
run 07-api-types pnpm --dir artifacts/api-server run typecheck
# Prior API/admin/landing/browser runs are preserved, not needlessly rerun:
# their application sources are unchanged by this successor.
