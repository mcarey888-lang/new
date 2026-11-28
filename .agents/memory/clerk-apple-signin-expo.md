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
