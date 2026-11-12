# Verification and review boundary

## Browser evidence

One bounded browser pass used only this isolated mockup. It exercised:

- Welcome, goal selection, back navigation and remembered selection.
- Choose later clearing the selection.
- Simulated Google cancellation, followed by the still-usable email alternative.
- Wrong numeric verification code, resend, change email and successful `123456`.
- Free Explore, synthetic sample recording/save, returning-member entry,
  quick look and reset/replay.
- Plan comparison at 360 × 640: close and free continuation visible together
  without scrolling; unavailable paid prices labelled; no trial/purchase.
- Escape dismissal and focus restoration.
- No horizontal overflow at widths 360, 393 and 1280.
- Focused code input and bottom actions at 393 × 420, representing keyboard
  pressure; reduced-motion preference enabled.

A focused follow-up confirmed that the plan sheet's free continuation now opens
synthetic free sign-up rather than merely closing to welcome. It also confirmed
the optional-paid wording on the Expeditions and Pro goal choices.

The final sample-recording action was consolidated into the fixed Explore
footer. Ten actual-source callback checks cover free-continuation destinations
and sample-recording start/save/restart state. They also assert the pinned
recording control and absence of provider/storage/GPS calls.

Commands:

```sh
pnpm --filter @workspace/mockup-sandbox run typecheck
node artifacts/mockup-sandbox/src/components/mockups/summit-onboarding-free-first/_checkPreview.cjs
git diff --check
```

All passed. The preview workflow was restarted once; only the mockup server was
restarted. Its startup and browser console showed no preview error.

## Network and physical-device limits

Observed requests were preview/Vite assets and images, plus a static shared
Google Fonts stylesheet from the sandbox's existing font setup. No app API,
authentication, billing, analytics or advertising destination was observed.
Synthetic form/goal/recording state is not transmitted.

No physical Android/iOS keyboard, installed-app authentication, GPS, native SDK,
entitlement, store or provider result is claimed. Shortening a browser viewport
does not prove physical keyboard/IME behavior.

## What was not changed

No file in the real mobile app, API server, landing website, shared application
libraries, lockfile, EAS/native configuration or provider settings was changed.
Build98 remains the owner's existing internal test artifact. Advertising
campaigns, consent defaults and event-sharing controls were not changed.

Only the named mockup folder and its generated discovery-registry entry were
added. The original source/history and older prototypes remain preserved.
