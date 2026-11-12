# SummitReady existing onboarding previews

Two standalone browser mockups extracted from the actual SummitReady mobile
onboarding: `Current` is the six-screen baseline and `ClearTour` retains its
visual language while clarifying membership boundaries and free entry. Both
export named and default components. Parent owns preview registration and
canvas state.

## Source mapping

- `_reference/onboarding.tsx.txt`: inert verbatim copy of
  `artifacts/summit-ready/app/onboarding.tsx`.
- `_reference/onboardingSteps.ts.txt`: inert verbatim copy of
  `artifacts/summit-ready/utils/onboardingSteps.ts`.
- `_reference/tokens.ts.txt`: inert verbatim copy of
  `artifacts/summit-ready/constants/tokens.ts`.
- `_reference/ui-index.tsx.txt`: inert verbatim copy of
  `artifacts/summit-ready/components/ui/index.tsx`.
- `_reference/subscription.tsx.txt`: membership definitions and wording source.
- `_data.ts`: six exact IDs, headlines, baseline ledes, paths, Elevation Bank,
  coach, intent and ready-point data extracted from `onboardingSteps.ts`.
- `_Tour.tsx` and `_tour.css`: browser rendition of the original full-bleed
  `hero-base-camp.png`, three-stop photo scrims, six progress ticks, Inter
  type hierarchy, BASECAMP colors, gutters, spacing, surfaces, footer controls,
  mascot and lucide iconography/styles from `onboarding.tsx` and `tokens.ts`.
  React Native, Expo, Clerk, storage, routing, analytics, and subscription
  modules are not imported. The logo comes from the sandbox's existing
  `/__mockup/images/logo.gif`.
- `public/images/summit-onboarding-existing-tour/`: byte-copied existing
  `hero-base-camp.png`, `mascot.webp`, and the app's existing Inter regular,
  semibold and bold font files; no generated imagery or network assets.

## Copy revision and demo constraints

`Current` retains original onboarding copy and intent destination explanation.
`ClearTour` adds explicit Explore (free, £0, no card/no automatic trial),
Expeditions (optional paid), and Pro (optional paid) labels; training, coach
and readiness are marked Pro, while expeditions are marked Expeditions.
All six original headings and their order are unchanged. A selected goal is
only an interest and always reaches synthetic signup with Explore as the
successful sample; it never chooses a paid tier or trial. Intermediate Skip
means skip the introduction and open synthetic signup, not bypass registration.

Membership content follows `subscription.tsx`: Explore browse, unlimited GPS
recording/history and expedition previews; the unverified starter expedition
is explicitly unavailable. Expeditions adds the full collection, local-hill
substitutions, progress and celebrations. Pro includes Expeditions plus
personalised training, adaptive schedule and readiness/coach. Since authoritative
UK paid amounts were not available, both paid amounts read “UK price unavailable”.
Readiness is explicitly not a safety assessment.

Registration, sign-in, Google and code verification are deterministic,
in-memory-only demonstrations. Email selectors accept only `@example.test`
fixtures; code `123456` succeeds. Google cancellation returns to email. No
provider, SDK, fetch, analytics, GPS, storage, purchase or real auth is used.
The resulting sample is a useful free Explore view, not a paywall. Reset clears
all state. Plan-sheet Escape, focus loop, focus restore and backdrop dismissal
are implemented. Content scrolls independently of fixed actions and tracks
visualViewport height; reduced motion disables entrance movement. Browser
resizing cannot establish physical keyboard/IME behavior.
