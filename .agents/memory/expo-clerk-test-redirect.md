---
name: Expo Clerk test-helper boundaries
description: Workflow-local secrets, external Clerk support and shared-host redirects can block QA without proving an app auth defect.
---

A workflow-local credential alias does not populate the browser helper's root
environment. The approved helper has a fixed credential binding and documents
Replit-managed Clerk; adding an alias alone is not proof it supports external
Clerk or the separate Expo host.

**Why:** Signed-in QA has failed at the helper prerequisite while the development
API had its normal private binding. Repeating that helper is not sign-in testing
and is not evidence that customer authentication is broken.

**How to apply:** Check documented helper capabilities and environment presence
without exposing values. Prefer an approved development test-browser takeover
when needed. Never rotate/copy production credentials, change live Clerk,
mint an improvised sign-in bypass, or claim injected-principal integration tests
are actual Clerk-authenticated acceptance.

The helper's relative `basePath` uses the shared development hostname, not an
override for the Expo hostname. Opening Expo first does not change its redirect.

**Why:** Earlier attempts were rejected by Clerk's redirect validation even
while local Metro rendered normally. Adding an unrelated marketing origin would
change authentication policy to accommodate a test tool.

**How to apply:** Verify the generated origin before retrying. Stop when the
supported helper cannot target the app; report signed-in flows unverified.
Never pass sign-in tokens through chat, logs or files.

Owner approval of browser takeover does not guarantee that the browser-view
handoff is available: it can time out or return `browser_view_unavailable` while
the testing browser itself loads the ordinary sign-in form.

**Why:** This tooling limitation prevented authorized UI screenshots despite an
explicitly approved development-account handoff; no app auth defect was proved.

**How to apply:** Confirm an actual signed-in session before claiming acceptance.
Report the capability blocker; use owner-provided development screenshots or a
later supported takeover, never an auth bypass or invented before/after images.