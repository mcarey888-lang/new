---
name: Native Apple sign-in and the pinned Clerk SDK
description: Preserve the Clerk version constraint and distinguish native token flow from browser SSO and unverified provider setup.
---

Keep `@clerk/expo` pinned to 3.3.0 unless separately authorized to investigate an upgrade.

**Why:** Later versions previously encountered a Swift Package Manager / ClerkKit iOS build problem. An authentication repair is not authorization to change that native dependency.

**How to apply:** Consult the installed SDK's public native Apple entry point and its actual resource contracts rather than mixing older examples with the generic v3 hooks. Earlier project advice incorrectly assumed a `needs_transfer` sign-in status; do not reuse that advice. A type declaration mismatch alone does not prove a token is dropped at runtime.

Native Apple authentication and browser Apple OAuth are distinct flows; neither source tests nor an entitlement establish that the external Clerk provider is correctly configured.

**Why:** The Apple rejection did not supply a sanitized provider error identifying its exact cause. Earlier notes incorrectly claimed the native flow bypassed provider configuration requirements.

**How to apply:** Preserve provider settings and keep any configuration hypothesis unverified until actual native runtime evidence supports it. Require real first-time and returning Apple-account checks, including private relay, before declaring the review issue resolved.

The pinned native hook swallows cancellation and returns the same null-session
shape used when its legacy resources are not ready. Do not classify every null
session as cancellation or success; generic auth readiness alone is insufficient.

**Why:** Component-level synthetic execution demonstrated silent incomplete
attempts while SDK execution established that the null shape is ambiguous.

**How to apply:** Check the native hook's underlying readiness contract, preserve
verification requirements, and offer bounded recovery without claiming a native
root cause from a resource status. Session tasks need real secure continuation;
an error message is not completion of that task.
