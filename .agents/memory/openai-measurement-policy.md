---
name: OpenAI ad measurement safety
description: Standing consent, provenance and activation boundaries for ChatGPT conversion reporting.
---

OpenAI ad measurement requires its own explicit opt-in; never extend the
Reddit-labelled permission or infer attribution from campaign names/UTMs.
An unavailable original ad reference means no attributed conversion.
Credentials alone must not enable reporting before independent verification.

Pre-registration partner choices must be captured before the account-creation
request, then bound only to its exact successful new-account session. Finalize
is too late to establish pre-creation permission. Keep abandoned drafts
process-local, short-lived and one-attempt; never attach them on returning login.

**Why:** Account-scoped consent first offered after signup cannot authorize a
registration that has already occurred. Saving partner preferences during auth
also changes the privacy generation and can discard an in-flight Firebase
success event unless the existing usage handoff finishes first.

**How to apply:** Preserve actual earlier decision times rather than backdating.
Keep server-created account time authoritative, no replay on later grants, and
fence slow persistence against newer withdrawal/account-switch decisions.

**Why:** The owner requested genuine Android acquisitions and first payments,
not client success messages, trial/test purchases or invented ad attribution,
and explicitly prohibited live reporting during implementation preparation.

**How to apply:** Preserve the hard-off preparation boundary until separately
authorised device/provider and privacy review. Treat provider-verified paid
facts separately from access entitlements and client analytics. Withdrawal
stops future optional reporting but cannot recall data already delivered.

Consent choices do not expire merely because conversion events have a seven-day
reporting window. Preserve their actual timestamp/generation and order them per
owner; accept a chronologically newer delayed withdrawal, never re-date a choice.

**Why:** Event-age limits must not block later genuine first payments or allow
an offline withdrawal to be ignored because it arrived after seven days.

**How to apply:** Validate choice timestamps and monotonic ordering independently
from conversion freshness. Require exact stored generation/time for confirmations;
keep stale-grant replay protection and the conversion event-age limit intact.

When attribution retention expires, remove raw reference/payload data but retain
minimal owner-lifetime replay/deduplication tombstones until account erasure.
Treat the counted payment as first gross acquisition, never net post-refund revenue.

**Why:** Deleting ordering/claims permits old consent or paid receipts to be
counted again. The documented CAPI does not establish a historical refund reversal
or provider-erasure operation; do not promise either through local deletion.

**How to apply:** Keep retirement irreversible for the acquisition; do not
reactivate it using fresh timestamps. Autoscale timers are opportunistic, not a
wall-clock retention SLA; activation needs an approved durable cleanup schedule.
