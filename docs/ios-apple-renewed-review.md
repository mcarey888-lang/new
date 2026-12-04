# Renewed iOS Apple sign-in: source review

## Identity and scope

Original editor/parent: `53460c8af4059d11cc827cc94ad2a0357a982c10`.
The review package identity records the resulting candidate and tree.
The earlier controlled-trial correction `780730169a13342a5337a1e4b9b1e05c74a9b057`
is an ancestor and remains unchanged.

No native dependency, version, permission, build profile, Android auth component,
shared auth screen, app navigation, backend, tracking, consent or provider setting
was changed. `@clerk/expo` stays pinned to 3.3.0.
There is no new iOS build containing this correction. Nothing was published,
built, uploaded, pushed or submitted. Budgets were not changed.

## Confirmed local defects versus the reported failure

The tester's exact build/version, failure time and error are still pending.
We do not have a sanitized native/provider failure for this renewed report.
These source defects are NOT a proven explanation of that report.

Executed reproduction against the real iOS component found:

1. The button used `useAuth().isLoaded`, while the installed native Apple hook
   requires both legacy sign-in AND sign-up resources to be loaded. With only
   useAuth ready, the button was offered although the hook could return a null
   session without opening Apple. The button now uses all three readiness flags.
2. The component silently returned on null sessions with needs_identifier,
   needs_first_factor, needs_new_password or no explanatory resource. The new
   tests failed on those paths before the correction. All incomplete outcomes
   now have bounded recovery text; new-password, extra verification, unsupported
   profile and ambiguous session evidence are distinguished.

The pinned hook's actual JavaScript was executed with substituted native/Clerk
boundaries. Its declarations include needs_identifier, needs_first_factor,
needs_second_factor, needs_client_trust, needs_new_password and complete.
Those are possible resource states, NOT evidence the tester encountered one.
Missing sign-up requirements, including unsupported/unverified fields, were
also exercised. No invented `needs_transfer` status is used.

## Pinned SDK and cancellation limitation

The installed hook opens native Apple with a nonce, passes the identity token
to legacy `signIn.create({strategy: "oauth_token_apple", token})`, and transfers
to sign-up only on `firstFactorVerification.status === "transferable"`.
It does not require Apple to return a name or email on a returning login.
Hide My Email is left opaque in the token, never replaced or guessed.

The hook catches ERR_REQUEST_CANCELED and returns a null session plus existing
resources. The same shape is possible for resource-not-ready/incomplete states.
We cannot infer a cancellation from every null result. Ambiguous null results
now say the sign-in was not completed and explain cancellation versus retry.
Explicit thrown cancellation is still quiet. We do not change or patch the SDK.
Existing stale resource fields after a swallowed cancellation cannot establish
the cause of that attempt; status-specific guidance is recovery, not telemetry
or proof of what Apple returned.

## Authentication and navigation safety

Only a complete sign-in OR complete sign-up whose session ID matches the result
can activate a session and complete the existing success callback. Ambiguous or
stale IDs do not activate. setActive rejection produces no success usage event.
Session tasks are not bypassed or fabricated as complete. A task returned via
setActive's navigate callback now has AP-SESSION-TASK guidance, instead of losing
that explanation to a generic catch. This screen does not implement task/MFA
completion: if that state occurs on device, it remains an explicit limitation
requiring the actual task and a separately reviewed secure continuation.

The existing post-auth callback still handles root/paywall return. Successful
activation usage handoff still survives auth-screen unmount; UI callbacks are
not made after unmount. Navigation failure after activation is labelled
AP-NAVIGATION, not misreported as rejected Apple credentials.
No speculative resets, account deletions, alternate identities or auth fallback
bypasses were introduced.

Bounded references: AP-INCOMPLETE, AP-PASSWORD, AP-VERIFICATION, AP-PROFILE,
AP-PROFILE-SAVE, AP-SESSION, AP-SESSION-TASK, AP-ACTIVATE, AP-NETWORK,
AP-NAVIGATION and AP-APPLE. No token, email, name, provider message, session ID
or raw provider error is logged/rendered in these messages. Nothing new is
transmitted or persisted for diagnostics. Raw errors are not appended to text.

## Comparison with preserved iOS source

The latest iOS build input established from local evidence is the preserved
a14848b1 Android/iOS ZIP, associated in owner reports with iOS78. Its receipt
records original app source a14848b1a2d8693b2f9d487312f49462508eddf7
and the reviewed native overlay. This is retained build-input provenance,
not an independent App Store/TestFlight or binary verification.
The exact source in the currently failing tester build is not established.

The new package includes comparison diffs for both Apple runtime files against
that actual ZIP's source files, plus their original ZIP hashes. Before this
repair the helper was unchanged from that input; the component had the later
reviewed consent/session-bound analytics handoff. That work is preserved.
The first Apple repair 31dfb6b85701cd6502a6bb2f1dd81f2a8e8a1fea remains in
history; photo wording and Android source remain untouched by this correction.

## Executed verification

Initial reproduction: 23 checks, 18 passed, 5 failed. Four failures were silent
null-result cases and one was the resource-readiness/button mismatch.
These are retained as before-fix evidence, not outstanding failures.

Final command:

    pnpm --filter @workspace/summit-ready exec vitest run utils/iosAppleFlow.test.ts utils/socialAuthClassification.test.ts utils/paywallAuthReturn.test.ts --maxWorkers=2

Result: 66 passed across three files.

    pnpm --filter @workspace/summit-ready exec tsc --noEmit

Result: passed, no diagnostics.

Tests execute the actual installed Apple hook with synthetic native/Clerk
resources, the actual React iOS component using react-test-renderer, and helper
logic. Coverage includes first-time/returning and relay-token handling, missing
profile update, failed update/cancel, incomplete statuses, cancellation/retry,
loading, stale sessions, pending tasks, activation rejection, unmount during
activation, duplicate taps, successful callback and failed navigation. Existing
social classification and paywall-return tests ran as focused regressions.

This is mocked/local execution, not a native Apple sheet, secure account
verification, iPad rendering, Clerk live response, or device/provider success.
A browser cannot exercise this .ios-only component, so no browser screenshot
or browser authentication test is presented as iOS evidence.

## Physical-device checklist, after review and a separately authorized build

1. Record exact installed app version/build, iOS/iPadOS version, device and
   failure time with timezone. Record only the bounded reference and visible
   non-personal error; do not share tokens, Apple ID, relay address or full logs.
2. Match that build to its source/export before interpreting a result.
   This new candidate is in NO existing binary yet.
3. On a supported iPhone and the reported iPad, use a genuinely first-time
   Apple app account, including Hide My Email. Do not delete an existing account
   or revoke its provider access merely to manufacture a first-time test.
4. If a supported name/username is required, enter it, test validation/retry,
   then complete. Unsupported/verification requirements must not be skipped.
5. Sign out normally, then test a returning Apple account where Apple supplies
   no fresh name/email. Confirm app access and correct account, not just closure
   of the Apple sheet.
6. Cancel the native sheet and retry. An incomplete explanation is permissible
   because the SDK swallows cancellation; no success/navigation should occur.
7. Test connectivity failure and retry; try a double tap; confirm one successful
   continuation. Test the existing paywall return without purchasing anything.
8. If AP-VERIFICATION or AP-SESSION-TASK appears, stop claiming the path passed:
   obtain the actual sanitized state/code at the known time through authorized
   operator/provider review. Do not disable verification or change live settings.
9. Confirm email and Google remain usable and Android behaves as before.
   Keep optional analytics choices unchanged and public ad sharing OFF.

Remaining external evidence: the tester's exact failed build/error/time; native
first-time/returning/relay outcomes on that build and a reviewed new candidate;
and, if an actual provider error occurs, sanitized operator-side confirmation
of Apple/Clerk configuration or task requirements. No provider cause has been
proven by compilation, source tests or the existence of an entitlement.
