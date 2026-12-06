# Verification scope

All automated data is synthetic. Route integration uses real DEVELOPMENT PostgreSQL, injected synthetic authentication and a synthetic catalogue; it deletes only its unique test-owner records. No customer records, provider receipts, production writes or paid AI calls are used.

## Passing commands

```sh
pnpm install --frozen-lockfile
pnpm run typecheck:libs
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/summit-ready run typecheck
pnpm --filter @workspace/summit-ready exec vitest run \
  utils/mountainLegacy.test.ts utils/mountainLegacyStore.test.ts \
  utils/mountainLegacyLifecycle.test.tsx components/legacy/legacyModel.test.ts \
  utils/onboardingContinuation.test.ts --maxWorkers=2
pnpm --filter @workspace/api-server exec vitest run \
  src/__tests__/mountainLegacy.test.ts src/__tests__/mountainLegacyRoutes.test.ts --maxWorkers=2
```

Receipts in the private archive include earlier broader regression commands and final focused results. Do not add repeated runs together as distinct tests.
Final focused result: **73 native/domain/onboarding checks + 27 server/domain/HTTP checks passed (100)**.
Earlier broad regression result: **176 native checks and 88 server checks passed**; these overlap the focused suites and are not additive totals.
Shared-library, API and native TypeScript checks passed; frozen dependency installation and diff whitespace checks passed.
The broad native pass covered recording elevation/library/recovery/backup/retry/outcomes, outbox, offline ownership, membership trial/access, onboarding continuation/shell and achievement sharing.
The broad server pass covered membership/auth, account erasure, existing elevation-bank and canonical qualification rules.

## Checked behaviours

- Multi-peak gain once; repeat summits; unknown gain/date; prefix identity; manual/estimate breakdown; no summit-altitude gain.
- Invalid/future/calendar dates and invalid gain rejected.
- Durable owner namespaces, bulk atomicity, offline relaunch/edit/delete/retry, idempotent acknowledged sync and tombstones.
- Actual React hook orchestration with isolated adapters: offline save/remount/foreground retry, no duplicate handoff, account switch/logout hiding history, stale shared AppContext isolation and pending handoff fencing.
- Backup-to-canonical recording alias retains an explicit link without adding gain twice.
- Actual HTTP route + dev database cross-user read/write protection, spoofed owner ignored, canonical fact replacement, stale revision conflict, whole-batch rollback, no tombstone resurrection, independent revocable ranking consent.
- Qualification gates, UTC period boundaries, rankings/ties/own rank, source/metric fingerprints, rates, future/unknown/anomalous evidence excluded.
- Safe map labels, photo folder namespaces, canonical collection counts, owner-keyed leaderboard cache.
- Onboarding pending intent retained/consumed once; optional Legacy navigation does not replace then push competing routes.

## Browser result

The single testing session confirmed the signed-out route on the actual Expo origin:
Mountain Legacy heading; sign-in requirement; no history; Firebase consent off by default; no console errors.
The first attempted shared-host URL had a bundle proxy mismatch; the actual Expo-origin URL rendered normally.
Programmatic Clerk login was attempted once and failed because the helper's required CLERK_SECRET_KEY was unavailable. No key changes, auth bypasses or repeated identity attempts were made.
Signed-in CRUD/visual acceptance therefore remains UNVERIFIED. Browser guards were in-page fetch/XHR/beacon guards, not proof of blocking every native SDK transport.

## Remaining real-device acceptance (development only)

1. Use separate synthetic owner A/B accounts on iOS and Android; analytics/ad choices remain off.
2. You → Legacy; search real canonical summits; quick add two with unknown dates/gain; confirm two summits and zero gain.
3. Log a two-peak outing with 600m actual gain; confirm +600m, not +1200m or summit heights. Revisit one peak on another date; unique count unchanged.
4. Edit/delete, unknown/month/year dates, failed network, airplane-mode save/relaunch/reconnect and retries. No duplicate rows/credit.
5. Merge two genuine duplicate claims after checking retained notes/photos; attach a same-day memory to the correct owned GPS recording; gain counted once.
6. Switch/logout while save/sync/picker is pending. B must not see A's history/photos/cache; A's retry remains A-owned.
7. Pick personal photos, restart, share the branded image through the native sheet, cancel sharing, then test account erasure on disposable A only.
8. Verify large text, VoiceOver/TalkBack, dark/daylight, small screens, map tap/failure/offline explanation, artwork fallback and skippable onboarding through new signup.
9. Confirm ordinary recorder, Apple/Google/email sign-in, subscriptions, original awards, Training and Virtual Expeditions unchanged. Historical claims must not advance current goals.
10. Do not present synthetic leaderboard rows as a live competition. Review the missing qualification producer/collection/media/conflict dependencies in REVIEW.md before production readiness.
