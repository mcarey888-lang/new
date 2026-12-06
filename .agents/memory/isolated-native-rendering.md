---
name: Isolated native render evidence
description: RN-web SSR parser and auto-fit limitations when capturing offline presentation fixtures.
---

Static RN-web HTML is not automatically faithful to client-rendered or native
layout. Nested native press targets can become nested HTML buttons; the HTML
parser reparents them and makes an otherwise intact composition appear broken.

**Why:** A static fixture initially lost its card padding/structure because of
parser repair, not because the protected app had demonstrated that layout defect.

**How to apply:** In an isolated render harness only, use noninteractive targets
for snapshots and disclose this adapter. Test actual target orchestration
separately. Never use fixture auth adapters in application routes or call a
synthetic/static image signed-in or native acceptance. Web also lacks native text
auto-fit, so distinguish a reproduced web truncation from a physical-device bug.

Static press-target adapters must also evaluate a function-valued `style` with
the unpressed state, rather than passing that function to a plain View.

**Why:** Otherwise a real button's background disappears in SSR while its dark
foreground remains, creating a false invisible-button finding.

**How to apply:** Keep the adapter in QA only, disclose it, and verify the real
handlers separately with mounted interaction tests.

React Native's global URL declaration can differ from Node's expected URL type.

**Why:** A Node-only QA config ran successfully but failed the native TypeScript
project when its URL constructor resolved to the global native declaration.

**How to apply:** Import Node's URL explicitly in Node-only tooling rather than
casting over the type mismatch or changing application URL/auth behavior.
