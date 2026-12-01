---
name: Native Firebase consent evidence
description: Stored choices and successful JavaScript calls do not establish native Firebase consent or analytics receipt.
---

Keep saved consent, native SDK configuration, and receipt in the intended GA
property as separate claims.

**Why:** The installed Firebase JavaScript wrapper accepts unknown boolean
consent keys and forwards them unchanged, while Android reads its own exact
Bundle keys. Permissive mocked setters previously passed even when the native
analytics consent grant would remain denied.

**How to apply:** Consent regression tests must exercise the selected SDK's
actual JavaScript forwarding/validation and verify its native wire contract,
not only that a mocked setter resolved. Clearly label source-derived native
models versus executed device behavior. Keep advertising consent denied when
testing independent usage analytics, and never infer GA property/stream linkage
from a matching Firebase project display name.

Exercise cold-start storage loading and native setup as separate asynchronous
boundaries, including focus changes before either settles.

**Why:** Settled-consent tests passed while real-phone navigation remained
unconfirmed; mount-only screen tests did not cover returning tabs or saved-choice
loading. Concurrent mocked native-module acquisition also required separate
diagnosis and must not be presented as an established device failure.

**How to apply:** Keep focus/blur/background and consent/account generations in
synthetic lifecycle cases. Label navigator mocks and source-derived SDK models
explicitly, and reserve receipt claims for actual owner-device/provider evidence.

Do not replace the Firebase screen transport solely because automatic native
events appear but manual screen events do not.

**Why:** The installed release JavaScript accepted the existing screen payload
and forwarded it to its native boundary; previous silent gate returns and
invisible handoff counters left the actual phone failure stage unobserved.

**How to apply:** First distinguish focus/attempt, block, pending setup,
dispatch rejection and SDK resolution with local payload-free diagnostics.
SDK resolution still does not establish transport or receipt.

Bind successful-auth usage handoffs to the exact activated SDK session and to
consent captured before activation; do not simply rebase old event generations.

**Why:** Synthetic execution demonstrated that successful finalization can race
the owner's privacy reset and drop its own success event. Native Apple activation
can also unmount the screen before its promise returns; UI-liveness guards must
not silently discard an otherwise eligible successful-auth handoff.

**How to apply:** Keep authentication outcome, usage consent, matching session
transition and UI callbacks separate. Permit only that bounded in-memory
transition, never later consent or another account, and retain native receipt as
a distinct unverified claim.

Keep technical Firebase screen diagnostics an explicitly enabled internal
Android testing feature, not an ordinary customer-settings feature.

**Why:** The owner rejected Android-only visibility as insufficient isolation
before the next internal test. Diagnostics must not widen tracking or become
a normal-release data feature.

**How to apply:** Gate collection as well as presentation, retain default-off
normal profiles, and keep local diagnostic counts distinct from consented
analytics and confirmed provider receipt.
