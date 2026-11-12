# SummitReady — Free-first onboarding concept

## Review only

This is a standalone, synthetic design preview in the existing mockup sandbox,
not a mobile-app implementation. Do not graduate it into the app without the
owner's explicit approval.

Original application baseline:
`eab4519e390f75b0bfe69b29ac2ad38d32342e99`
(application changes through `d8b95d74f7aaa8846387a85c31ac6ec90dbfb592`).

## Source grounding and preservation

The `_reference` folder contains exact, inert text copies of the current
onboarding screen, six-step definitions and membership screen. These preserve
the original source as a review baseline without importing React Native,
Clerk, routing, analytics, storage or billing into this concept.

The concept uses the existing sandbox copy of SummitReady's real `logo.gif`,
which matches the mobile asset byte-for-byte:
`12eea16ad49a61de7d3f9a7392adb4109907db457bc335f4fdab7f7d0d40c717`.
Mountain imagery is existing sandbox artwork, not newly generated content.

## Product boundary

- Explore: free summit/hill discovery, GPS recording, history and statistics,
  and expedition previews.
- Expeditions: paid full expedition collection, local-stage substitutions,
  progress and celebrations.
- Pro: paid personalised training, adaptive schedules and readiness; includes
  Expeditions. Do not advertise personalised training/coaching as free.
- A verified free starter expedition is not promised by this concept.
- Current verified UK paid prices were not available to this preview. It must
  label them unavailable rather than invent amounts or query a provider.

## Safety

All navigation, goal choices, authentication and walk recording are in-memory
demonstrations only. No real account, password, location, route, entitlement,
purchase, analytics or advertising event is created. Reload or Reset begins
again. Synthetic credentials and verification errors are review fixtures.

The optional goal changes the suggested starting point only. In this preview,
successful mock authentication always demonstrates a useful free Explore
screen rather than a paid gate. This is a proposed experience, not a claim that
the installed app currently permits anonymous guest exploration.

The existing mobile app, production service, providers, store builds,
advertising campaigns and event-sharing switches remain unchanged.

## Review journeys

1. Welcome → Start free → choose one goal or Choose later → mock sign-up →
   synthetic Google success or email code → free Explore → sample walk.
2. Google cancellation → email alternative remains usable.
3. Invalid email code → error → resend, change email or retry → success.
4. Welcome → Sign in → synthetic returning-user success → free Explore.
5. Compare plans → review actual three tiers → Continue free or close.
6. Take a quick look → clearly labelled synthetic sample, never live guest mode.
7. Reset/replay; back navigation retains the goal until reset.

Verification targets: 360px and 393px phone widths, desktop, a shortened viewport
representing keyboard pressure, accessible labelled controls, no horizontal
overflow and visible bottom actions. Browser resizing cannot prove physical
Android keyboard/IME behavior.
