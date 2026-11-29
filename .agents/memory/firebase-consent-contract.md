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
