# Optional measurement before Android registration

## Scope and original source

Original clean editor: `66955000fa45de027119428cbc84c5c49a66c71c`.
The preserved partner S2S implementation remains `68d2fc00fd253ae8e099cee7789f20e0eb093332`;
Firebase/auth handoff repair `437d5cf5619fa569d90344bee7dbb1199b6048b3` remains included.
The private package records the exact result commit/tree and before/after bytes.

No active/queued/merging project task was returned before editing. No new
project, native dependency install, build, upload, deployment, migration,
provider/secret setting, customer record or live measurement event was used.
This is Android registration preparation, not a claim that build103 contains it.

## Demonstrated gap and chosen correction

Previously the partner choice could only be saved for an authenticated owner.
The server correctly refuses to replay a registration whose Clerk creation time
precedes consent. The usual signup-then-Account-choice journey therefore cannot
report registration. Returning login must not be used to fill this gap.

Android signup and sign-in now display a non-blocking inline optional choice
above the social/email actions, using the existing theme, borders, typography,
scroll container and button language. No onboarding page or prototype is
replaced. Explore remains free; no card, trial or tracking is required.

The panel expands to separate Firebase, ChatGPT-via-AppsFlyer and
Reddit-via-AppsFlyer switches. Advertising switches start off. Save and Decline
all use the same button treatment. Ignoring the panel or failing to save never
blocks account creation or ordinary existing-user sign-in. Firebase remains its
existing independent usage decision; partner choices cannot grant Firebase or
legacy direct-CAPI reporting.

Partner consent is process-local before authentication: no anonymous partner
profile/event is persisted or transmitted. Its actual saved timestamp and
generation are captured before email create()/Google SSO/Android Apple fallback,
not after account creation or immediately before finalize(). The attempt consumes
the draft. Cancellation/failure does not carry it into another attempt. Explicitly
choose again for a retry; email verification retries within the same attempt
retain the original one-use handoff.

Only an actual successful `sign_up` result, its exact activated SDK session, and
at most one anonymous-to-account transition can attach that earlier choice to
the new account. A matching bridge may arrive before or after activation returns;
completion waits at most five seconds, never queues or replays. The draft expires
after 30 minutes or process exit. A new choice, saved privacy decision, mismatched
session, logout/account switch, returning login, missing session or timeout
cannot reauthorize the older action.

The original timestamp is preserved because it is the actual earlier choice,
not manufactured historical permission. Server eligibility remains authoritative:
real Clerk account creation time, consent ordering, matching install binding and
the existing recent-account window (within ten minutes of first binding).
Slow verification/clock disagreement can therefore lose eligibility; no timing
window was weakened. A client handoff is not independent ad-acquisition proof.

Existing consented Firebase authentication usage completes first, then optional
partner choices are persisted. This prevents the privacy-save revision fence
from discarding the successful signup usage event fixed in the earlier repair.
Authentication/navigation never waits for partner reporting.

## Slow-save isolation

Privacy persistence is serialized with revision checks. This prevents a late
signup grant from overwriting a newer saved withdrawal. Pending grants cancelled
by account changes are denied/removed before a later return can reuse them.
Storage failure grants nothing and does not reject authentication. Settings
retain explicit save/error feedback. As with other local choices, a force-kill
before a save finishes is not evidence of durable saving; wait for confirmation.

## Preserved protected behavior

- All client/server AppsFlyer, S2S, Reddit and direct OpenAI source locks remain
  literal false, byte-identical to the baseline. Readiness remains unconfigured.
  No cloud environment flag can activate them. Google ad consent remains denied.
- No install event is invented. Play downloads, Firebase first_open, AppsFlyer
  installs and provider-attributed conversions remain different facts.
- No client checkout action is a verified first payer. The unchanged server
  requires authenticated eligible PRODUCTION Play payment facts and positive
  charges; it rejects sandbox, restores, trial starts, ordinary renewals,
  complimentary offers, wrong owner/app/product and duplicate payments.
- The prepared S2S path for later-session payment and genuine delayed charged
  trial conversion is retained; no native queue is resumed to improve coverage.
- Account deletion/withdrawal routes and partner-specific namespaces are retained.
  Offline local withdrawal cannot be known to the server until uploaded, and
  requests already received by a provider cannot be recalled.
- iOS native Apple component, photo permissions, signing, versions, EAS profiles,
  Firebase client files, package manifests/full lockfile, approved native overlay,
  six-page onboarding, both preview concepts and server runtime are unchanged.
  The new inline panel renders null on iOS/web; no iOS provider flow was changed.

## Executed local verification

Only synthetic SDK/storage/auth/navigation/provider boundaries were used. No real
account, purchase or external event was created. Existing services were exercised
with an injected synthetic PostgreSQL wire and provider sender.

1. Initial four-file mobile pass: **92 passed**.
2. Expanded eight-file mobile pass: **143 passed, 2 failed**, plus one unhandled
   rejection. The new actual-handler assertion caught a missing captured session
   variable in the Android Apple fallback. Another old Apple reproduction fixture
   lacked the new preparation symbol. Both were corrected, not hidden.
3. Only affected auth/startup suites rerun, with a new mounted actual AuthBridge
   composition check: **60 passed, 0 failed**, no unhandled error.
4. Existing/new S2S service/store tests for both partners: **64 passed, 0 failed**.
   New cases distinguish an actual earlier consent from even a 1ms-late grant.
5. Mobile TypeScript passed; final diff whitespace check passed.
6. Actual email create/verification/finalization handlers: **6 passed**. They
   prove capture precedes create, activation uses a captured session even if
   Clerk clears its resource, failed creation/code/finalization never binds, and
   verification retry/invalid input retain existing behavior. Mobile TypeScript
   passed again after adding this new test file.

Final distinct coverage: **152 mobile tests across nine files plus 64 server
tests = 216 passing cases**, assembled from scoped runs, not one final whole-suite
execution. Raw outputs include intermediate failures. Existing tests outside
these affected consent/auth/payment boundaries were not rerun.

The new mounted UI cases cover ignored/default choices, purpose separation,
Firebase-only selection, equal decline/save treatment, failure/retry, busy
controls and iOS null rendering. New actual privacy/storage cases cover both
bridge orderings, duplicate completion, late choices, expiry, relaunch, wrong
session, switch-away/back, withdrawals during native setup and storage writes,
failure and bounded timeout.

A 393px web screenshot showed the existing Clerk/startup loading state, not the
Android-only panel. It does not verify native layout, real authentication, SDK
network behavior or provider receipt. No browser account test was performed.

## Controlled internal phone plan

### Phase A: OFF-state candidate, no advertising transmission

1. Independently review the delta and hashes. A later separately authorized
   Android binary must include this candidate plus the already reviewed complete
   native overlay. Do not treat unchanged build103 as this source. Record actual
   version/source/manifest receipt; no next build number is reserved here.
2. Confirm You -> Account -> Measurement test status reports advertising
   OFF/source-locked. All public/provider partner postbacks remain OFF.
3. Fresh app state, signed out: verify the six-page tour, Explore free wording
   and optional panel. Ignoring/declining must leave Google/email/free use normal.
   No partner collection, SDK startup or external ad events should occur.
4. Exercise ChatGPT only, Reddit only, Firebase only, both partners and neither.
   Verify the other switches remain independent. Before saving, edits do not arm
   a grant. Cancel social sign-in and choose again; verify email remains usable.
5. On designated owner-controlled test accounts, grant BEFORE beginning a genuinely
   new signup; verify saved Account choices retain the earlier decision. A
   returning login must not attach a fresh registration grant. Test email-code
   retry/change-email/back and Google cancellation. No production/customer account
   is needed for local synthetic tests; real phone accounts require the owner's
   separate controlled test execution.
6. Close/reopen before finishing signup: the abandoned partner choice is gone,
   not replayed. Test withdrawal, offline withdrawal/reconnect, switching accounts
   and return to the original account. A saved grant is not delivery confirmation.
7. Verify sanitized native network/manifest evidence: no advertising ID,
   no AppsFlyer traffic under locks, secure storage/backup preserved. Firebase
   usage may be tested separately only after its own grant; no pre-grant replay.
8. No purchase is needed for consent/screens. Before any later sandbox checkout:
   independently confirm the correct Google account is a Play LICENSE TESTER,
   installed from the intended Internal track, and checkout explicitly offers a
   TEST payment method. Internal-track membership alone is insufficient. Stop for
   any real charge. Sandbox purchase/trial access/restores must work but NEVER
   generate a genuine first-paid acquisition.

### Phase B: positive provider verification, NOT authorized/implemented by this change

Positive ChatGPT receipt is impossible with every sender locked OFF. Before a
separately authorized tester-only activation, the following remain exact gates:

- A reviewed tester-scoped internal binary/server path that cannot enable
  advertising for public app users; do not flip the public global lock or rely
  solely on a cloud enable flag. Existing production S2S adapter intentionally
  remains unconfigured. No such activation was performed here.
- Independently verify deployed backend candidate/schema compatibility read-only,
  actual SDK install-ID/owner mapping and supported initial install-processing
  timing. No database migration/deployment is part of this source change.
- Verify current AppsFlyer account allowance/attribution entitlement and effective
  cost protection, full unexpired integration inventory, partner-only routing
  (`sharing_filter` is a block list), retention/erasure and native queue/withdrawal.
  Mobile S2S not being premium does not establish perpetual free attribution.
- Verify the provider-generated ChatGPT link and real install/referrer path.
  A direct Play link/UTM is not invented attribution. Do not change ads/links here.
- ChatGPT mappings remain `sr_registration` and `sr_first_paid`. Reddit's prepared
  separate route uses `sr_reddit_registration`/`sr_reddit_first_paid`; do not enable
  that partner by granting ChatGPT, and review its mapping mismatch separately
  before any future Reddit activation. Current provider settings stay untouched.
- Independently observe allowed SDK install, registration and eligible genuine
  payment receipt end to end with sanitized evidence. Provider HTTP200 is receipt
  acknowledgement, not attribution or partner postback confirmation.
- Day-eight/later-session payment and day-thirty charged trial conversion have
  synthetic evidence only. Sandbox/accelerated tests cannot prove a genuine
  production first payer; no real purchase is authorized here. Provider timestamp
  cutoffs and at-most-once-attempt/uncertain-delivery loss remain explicit.

Native restart stays quarantined. Existing exact server bindings can support
later eligible receipts; new grants without a partner's binding stay unattributed.
Do not replay pre-consent registrations to fill gaps or claim full collection
after installing this source. All phase-B device/provider checks remain pending.
