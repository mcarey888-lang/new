---
name: Offline recording authority
description: Restricted local recording must not become offline sign-in or paid authorization.
---

Returning installed-app users may explicitly record offline under a previously
remembered Clerk owner without waiting for online authentication. That identity
is local-only; no bearer token, paid entitlement or full-app access follows.

**Why:** GPS needs to remain usable without connectivity, while cloud account
and membership verification still require trusted online authority. The owner
approved phase-one mapless recording, not offline map downloads.

**How to apply:** Keep the escape hatch restricted to the existing free recorder,
force free access, preserve owner-scoped recovery/outbox and require real
authentication for sync. Never switch or unmount a running recorder solely on
connectivity changes. Explicit logout must revoke the local owner durably.
