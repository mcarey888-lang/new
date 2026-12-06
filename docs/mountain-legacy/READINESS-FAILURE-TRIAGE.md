# Individual baseline failure triage

Baseline evidence: the previous completion full receipts and their independently
reproduced `baseline-*-failures.log` receipts at `f2d1f578`. Severity below is the
risk exposed by the failed contract, not a claim that production was broken.
This phase changes no auth/consent/GPS/subscription/advertising runtime.

Reproduction: full commands in `READINESS-REVIEW.md`; select the named file for
each case. No cases were deleted/skipped and no assertion was replaced with an
unconditional pass.

| ID / exact case | Reproducible cause and scope | Resolution / severity |
|---|---|---|
| S1 `canonicalActivityContract` → removes owner activity records during authenticated account deletion | Source checker required one literal SQL string. Erasure now inventories optional columns and builds direct-owner OR canonical-owner predicates. | Fixed test: assert both exact ownership clauses, OR join and pre-canonical deletion ordering. Full real-storage erasure independently exercised; **high privacy invariant, stale assertion**, no runtime rewrite. |
| S2 `publicDisplayName` → guards both member stories and shared hike authors | Community author serialization moved to `communityAuthors.getAuthor`, passed into the unique-author resolver; old test searched only the route for the helper call. | Fixed test follows the actual shared resolver AND inline hike path, checks sanitizer call, no username/email bypass, and sanitized response binding. **High privacy invariant, stale source location.** |
| N1 `androidScreenPanel` → refreshes counters only on Android / android presentation | Test mounted newly added enrollment child without isolating its native Expo/device imports; Node lacks native globals. | Mock only unrelated child boundary; actual diagnostic panel/counters/gates execute. **Medium test isolation**, no `__DEV__` product workaround. |
| N2 same → ios presentation | Same missing native boundary, not an observed iOS diagnostic leak. | Same fix; iOS absence assertion retained. **Medium test isolation.** |
| N3 same → hides new technical diagnostics in ordinary Android settings | Same import crash prevented the release-off gate assertion from executing. | Same fix; ordinary-release hidden-panel/existing-status assertions retained. **High privacy gate coverage**, no source-lock change. |
| L1 `measurementStatusMounted` suite loading | Enrollment child transitively loaded Expo into Node; its older RN mock also omitted `Platform`. | Isolated child and supplied synthetic Platform. Actual version/source-off/local checks remain. **Medium harness error.** |
| L2 `registrationMeasurementMounted` suite loading | Enrollment/native trial runtime was not isolated in this older choice-only test. | Mock child/native adapter only; actual choice UI and privacy logic execute. Added active-trial revocation assertion. **High consent coverage**, no live grants/events. |
| N4 `appsFlyerNativeConfig` → preserves original iOS, identities, secure-store options, permissions and every existing plugin | Preparation tool correctly refuses a second application because reviewed plugin is already present in current app config. | Assert that refusal explicitly, then test the plan against a clone without that exact plugin. Preserve original objects/iOS/plugins. **Medium preparation safety**, no overlay/build/config changes. |
| N5 same → does not register vendor iOS plugin, alter backup XML, or enable PurchaseConnector | Test expected three removal directives; reviewed plugin now removes four, including Samsung app-info permission. | Assert all four exact permission names, retaining backup/iOS/connector checks. **High identifier/privacy invariant**, no permission weakening. |
| N6 `clerkPasswordSignIn` → finishes ordinary successful password sign-in | VM fixture omitted `prepareAuthenticationUsage`; real handler threw before finalize in the test only. | Inject actual-shaped synthetic dependency; additionally assert pre-finalize capture and one login handoff. **High auth coverage**, no auth runtime change. |
| N7 same → does not continue when finalization fails | Same missing fixture dependency masked the intended finalize error. | Restore dependency and assert no completion/event handoff on failure. **High auth coverage.** |
| N8 same → finalizes only after new-device verification code succeeds | Same missing dependency after successful MFA fixture. | Retain MFA/finalize checks and assert exactly one email-MFA usage handoff. **High verification coverage.** |
| N9 `exploreJourneyShell` → selects route in place instead of navigating to route screen | Explicit reviewed Mark as summited action adds `/mountain-legacy`; old whitelist mistook it for route selection. | Allow only that named new destination and require canonical summit parameter. Inline selection and no route-detail assertions retained. **Low source-contract drift.** |
| N10 `firebaseConsentContract` → executes actual paywall.tsx event only on a new post-consent visit | Paywall moved from a mount effect to `useUsageVisit`; AST searched only `useEffect`. | Execute the actual source hook call with actual analytics consent code and synthetic focus/AppState adapters. Assert no pre-consent/replay, one fresh visit, foreground return and no duplicate active notification. Pinned JS/Java consent checks retained. **High consent coverage**, no Firebase receipt claim. |
| N11 `iosAppleFlow` → preserves photo wording, versions, signing and dependencies | Exact old package comparison rejected approved JS-only `@workspace/mountain-legacy` workspace dependency. | Allow precisely that dependency/value; every other parsed package field, EAS/native config/signing comparison remains exact. **Medium native preservation contract.** |
| N12 `publicDisplayName` → requires actual name change before explicit consent and preserves metadata | Current Edit profile had removed the explicit email-publication warning, although its metadata-change boundary remained. | Restore that one warning sentence using existing styles. Keep original test unchanged. **Medium privacy disclosure**, sole runtime delta. No metadata/consent behavior changed. |
| N13 `trackJourneyShell` → isolates canonical intent from community fetches and picker | Current conditional additionally excludes offline/local recording; old regex required immediate ternary after canonical condition. | Require the actual stricter three-part condition, preserving fetch/modal guards. **High recording isolation contract**, no recorder change. |
| N14 `trackSavedRoutes` → keeps real private route library available in You | Current You → Saved hikes renders `CompletedHikesSection`, not `SavedRoutesSection`. Confirmed already present in `d7f7e19d^`, predating Legacy. Track's target-selection modal still loads the real private planned-route API. `/trails-saved` is a different catalogue-bookmark screen, not proof of this contract. | **UNRESOLVED / medium navigation-contract risk.** Test remains unchanged and failing. Do not silently restore/redefine the owner's pre-existing You layout. Owner must confirm intended completed-hikes versus planned-routes placement before changing behavior/expectation. No demonstrated data deletion/auth breach. |
| N15 `trainingJourneyShell` → calculates full hill reps without inflating ascent target | Calculation was extracted into `hillSessionSelection`; old test searched the screen for obsolete inline arithmetic. | Assert screen consumes both actual helper outputs and execute helper: target 500, climb 180 → 3 reps/540 planned, target stays 500. **Medium training correctness coverage**, no prescription change. |

## Final accounting

All two baseline server failures are resolved. Fourteen native failing assertions
and both native suite-loading errors are resolved. One original native assertion
(N14) remains visible and failing. New regression cases are additional checks,
not replacements for removed cases.

Final full receipts: server **2,082 passed / 51 skipped**; native
**2,497 passed / 1 failed**, no loading errors. The skipped server suites are the
same six opt-in suites as before; this phase did not turn them off.
