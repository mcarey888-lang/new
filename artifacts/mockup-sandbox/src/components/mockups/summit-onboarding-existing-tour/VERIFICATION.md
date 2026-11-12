# Existing-design onboarding preview verification

## Source and scope

Original editor baseline: `babe62e6c4df56b3e62ed06f767eec25453faaa0`.
This is a separate sandbox-only browser adaptation, not a mobile integration.
`Current` extracts the original six-page copy/layout with inert demo controls.
`ClearTour` uses the same renderer and assets, adding clearer membership copy.
The earlier `summit-onboarding-free-first` concept is preserved unchanged.

Actual mobile onboarding, membership, token and UI sources are retained as
inert text under `_reference/`. No real app modules are imported or executed.
Existing hero, mascot and Inter font files were copied without alteration.

## Browser pass

Tester: `summit-existing-tour-check`, completed with success.
Run: `summit-existing-tour-check:6290`.
The actual isolated preview was exercised, not a native binary or live signup.

- Six original headings/order and six progress segments verified.
- Welcome: Explore free, no card or automatic trial; Expeditions/Pro optional paid.
- Paths, Bank and Coach accurately labelled; coach factual/safety boundaries retained.
- Goal selection retained across Back; Choose later cleared it; no paid selection.
- Final free continuation reached synthetic signup, not a paywall.
- Three-tier plan sheet: £0 Explore; paid GBP amounts explicitly unavailable.
- Free continuation visible without scrolling at 360×640 and 393×852.
- Plan Close/Escape and keyboard focus containment verified.
- Simulated Google cancellation left the example email alternative usable.
- Wrong `000000` code, resend, change email and successful `123456` recovery verified.
- Success reached the free Explore sample, with no live account or purchase.
- Reset/replay, returning-member sign-in and intermediate skip-to-signup verified.
- No horizontal overflow or header collision at 360×640, 393×852 and 1280×900.
- At 393×420 the form initially required scrolling, but input, resend/change-email
  and Verify remained reachable; this was not a physical keyboard/IME test.
- 29 observed requests were preview/static assets and the sandbox's existing
  Google Fonts stylesheet. No observed auth, payment, advertising, analytics
  or API-pattern requests. This is a bounded observation, not a network audit.

Screenshot references:

| Reference | Evidence |
| --- | --- |
| `wqp9h8` | Welcome, 393×852 |
| `yrnq6c` | Plans, 393×852 |
| `6l0y20` | Plans and visible free continuation, 360×640 |
| `si810k` | Coach and factual/safety boundaries |
| `mmk8g1` | Final page and free continuation |
| `wa0htf` | Synthetic verification success / free Explore |
| `ylnp9z` | Desktop, 1280×900 |
| `59fb8b` | Reachable short-viewport form after scrolling |
| `re7qfq` | Short-viewport initial form position |

## Local checks

`pnpm --filter @workspace/mockup-sandbox run typecheck`

`git diff --check`

No new dependencies, native builds, deployment, provider changes, billing,
customer records, account creation or event transmission were used.

## Limits and next decision

Current authoritative GBP paid billing amounts were unavailable in the retained
product information, so no paid prices, discounts or trial durations are invented.
The baseline is a browser translation of React Native source, not a pixel-perfect
native screenshot; the extra Preview/reset header and simulated auth are review
utilities. All six pages retain their original feature coverage. Only the revised
concept changes copy/labels, free-entry explanation and demo continuation.

This preview awaits owner approval. No real onboarding, routes, persisted state,
auth, consent, entitlements, API, website or subscriptions have been changed.
