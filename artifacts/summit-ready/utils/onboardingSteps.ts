/**
 * Onboarding — the six screens, as data.
 *
 * SIX. The flow is locked at six screens and this list is the lock: the
 * screen renders `ONBOARDING_STEPS` and nothing else, and a test asserts the
 * length. Adding a seventh screen means changing this file, which means
 * failing that test, which is the point.
 *
 * Five of the six are a photograph, a headline and one decision. Only one
 * asks the user for anything, and it asks after the product has been
 * explained rather than before.
 *
 * ── WHAT THIS FILE MAY NOT CONTAIN ────────────────────────────────────────
 * No figures. Onboarding happens before the user has recorded anything, so
 * any number here would be either zero or an invention. The Elevation Bank
 * screen therefore explains what the bank IS and says yours starts at zero,
 * rather than demonstrating someone else's total.
 */

export type OnboardingStepId =
  | "welcome" | "paths" | "bank" | "coach" | "intent" | "ready";

export interface OnboardingStep {
  id: OnboardingStepId;
  /** The headline, as two lines. Kept as written — it is approved copy. */
  headline: string;
  lede?: string;
  /** The primary control's label, where it differs from "Next". */
  cta?: string;
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    id: "welcome",
    headline: "Your mountains. Your next adventure.",
    lede: "Explore and record your climbs, take on virtual expeditions, or train for your next mountain.",
    cta: "Get started",
  },
  {
    id: "paths",
    headline: "THREE WAYS\nIN, ONE ACCOUNT",
    lede: "Use one, or all three. They share the same mountain space.",
  },
  {
    id: "bank",
    headline: "EVERY METRE\nCOUNTS.",
    lede: "Track your hikes.\nBuild your Elevation Bank.\nGrow your mountain experience.",
  },
  {
    id: "coach",
    headline: "YOUR AI\nMOUNTAIN COACH",
    lede: "Training that adapts to your mountain.",
  },
  {
    id: "intent",
    headline: "WHAT BRINGS\nYOU HERE?",
    lede: "This helps us personalise your experience.\nYou can change this anytime.",
  },
  {
    id: "ready",
    headline: "YOU'RE READY\nTO BEGIN",
    lede: "Mountains are closer than you think.",
    cta: "Continue to SummitReady",
  },
] as const;

/** Shortcuts are not step five of a mandatory tour. Only optional lessons count. */
export function onboardingProgress(id: OnboardingStepId): { label: string; ids: OnboardingStepId[]; current: number } {
  const ids: OnboardingStepId[] = ["paths", "bank", "coach"];
  const current = ids.indexOf(id);
  return current >= 0 ? { label: `Optional guide ${current + 1} of ${ids.length}`, ids, current }
    : { label: id === "intent" ? "Choose where to start" : id === "welcome" ? "Welcome" : "Ready to begin", ids: [], current: -1 };
}

export function onboardingBackTarget(id: OnboardingStepId, shortcut: boolean): "entry" | "welcome" | "intent" | "previous" {
  if (id === "welcome" || (id === "intent" && shortcut)) return "entry";
  if (id === "intent") return "welcome";
  if (id === "paths") return "intent";
  return "previous";
}

/* ── Screen 2 · the two paths ───────────────────────────────────────────── */

export interface OnboardingPath {
  id: "explore" | "expedition" | "training";
  title: string;
  body: string;
}

/**
 * Training and Expeditions are related but DIFFERENT products, and the copy
 * keeps them apart: training prepares you for a mountain you intend to climb;
 * an expedition is a legendary objective climbed through real local hills.
 * Nothing is chosen on this screen — it explains.
 */
export const ONBOARDING_PATHS: readonly OnboardingPath[] = [
  {
    id: "explore",
    title: "Explore & record",
    body: "Find real hikes from the community, record your own and keep a private history of the summits you have already climbed.",
  },
  {
    id: "expedition",
    title: "Virtual expeditions",
    body: "Your real local hikes count towards a simulated objective. Progress is earned near home; it is not a claim that you stood on that summit.",
  },
  {
    id: "training",
    title: "Train for a mountain",
    body: "Structured preparation for a real mountain you intend to climb, built around your goal and your recorded progress.",
  },
] as const;

export const PATHS_FOOTNOTE =
  "You are not choosing permanently. All three live in the same account.";

/* ── Screen 3 · the Elevation Bank ──────────────────────────────────────── */

export const BANK_POINTS: readonly { key: string; label: string }[] = [
  { key: "track", label: "Track any hike" },
  { key: "earn", label: "Earn elevation" },
  { key: "unlock", label: "Unlock achievements" },
] as const;

/** Said plainly, not in fine print. A new account has banked nothing. */
export const BANK_NOTE =
  "Your bank starts at zero and grows with every hike you record. "
  + "Only recorded outdoor ascent counts towards it.";

/* ── Screen 4 · the AI Coach ────────────────────────────────────────────── */

/**
 * The division of labour, stated on the screen rather than assumed.
 *
 * SummitReady's deterministic engines CALCULATE — readiness, rank, elevation,
 * route facts. The Coach INTERPRETS and communicates what they produced. It
 * does not invent any of them, and the screen says so in the user's words.
 */
export const COACH_POINTS: readonly { key: string; title: string; body: string }[] = [
  {
    key: "understands",
    title: "Understands your goal",
    body: "Tailored to the mountain and the route you are preparing for.",
  },
  {
    key: "learns",
    title: "Learns from your progress",
    body: "It reads the activities and training evidence you have actually recorded.",
  },
  {
    key: "guides",
    title: "Guides your next move",
    body: "Clear recommendations for what to do next, and why.",
  },
] as const;

export const COACH_BOUNDARY =
  "SummitReady's engines calculate your readiness, rank and elevation. "
  + "Your coach explains what they mean — it never invents a figure, a route "
  + "fact or a mountain fact.";

export const COACH_DISCLAIMER =
  "Coaching guidance, not a safety assessment. Always check conditions before you set off.";

/* ── Screen 5 · intent ──────────────────────────────────────────────────── */

export interface OnboardingIntent {
  id: "training" | "expedition" | "explore";
  title: string;
  why: string;
  planLabel: string;
  /** Where the app opens afterwards, named on screen so it is no surprise. */
  destination: string;
}

export const ONBOARDING_INTENTS: readonly OnboardingIntent[] = [
  {
    id: "training",
    title: "Train for a mountain",
    why: "Set a real mountain as your goal and prepare for it.",
    planLabel: "Pro · Paid structured training",
    destination: "Training Basecamp",
  },
  {
    id: "expedition",
    title: "Take on a virtual expedition",
    why: "Pick a simulated objective and progress with real local hikes.",
    planLabel: "Expeditions or Pro · Paid full expeditions",
    destination: "Expeditions",
  },
  {
    id: "explore",
    title: "Explore & record",
    why: "Find hikes, record your climbs and collect past summits.",
    planLabel: "Free · Explore, record & personal history",
    destination: "Explore",
  },
] as const;

export const INTENT_FOOTNOTE =
  "Only decides where you start. One account, and you can switch any time.";

export function safeStartingPoint(value: unknown): OnboardingIntent["id"] | null {
  return value === "explore" || value === "training" || value === "expedition" ? value : null;
}

/** Copy only: choosing a purpose never grants access or requires a purchase. */
export function onboardingSignupSubtitle(value: unknown, summitSelection = false): string {
  if (summitSelection) return "Your private summit log is free. Create a free account to review and save your selected summits—no payment details required.";
  switch (safeStartingPoint(value)) {
    case "training": return "You're here to train for a real mountain. Structured training requires Pro. Create a free account—no payment details or purchase required.";
    case "expedition": return "You're here for virtual expeditions. Full expeditions require Expeditions or Pro. Create a free account—no payment details or purchase required.";
    case "explore": return "You're here to explore and record. Explore, recording and your private summit log are free. No payment details required.";
    default: return "One account for your mountains. Explore, recording and your private summit log are free—no payment details required.";
  }
}

/* ── Screen 6 · the close ───────────────────────────────────────────────── */

export const READY_POINTS: readonly string[] = [
  "Explore & record: discover hikes, record your climbs and keep a private summit history",
  "Virtual expeditions: real local activity towards a simulated objective",
  "Train for a mountain: structured preparation for a real climb",
] as const;

/* ── Free vs paid, shown before signup. Mirrors @workspace/membership tiers:
   "explore" is the free tier; "expeditions" and "pro" are paid entitlements.
   No prices or trials are stated here because none are configured in code. */
export const FREE_POINTS: readonly string[] = [
  "Explore is free: discover hikes and browse the community",
  "GPS recording and your hike history, where your device supports it",
  "No payment details needed to create your account",
] as const;

export const PAID_NOTE =
  "Full Virtual expeditions and Pro training are paid memberships. "
  + "You can see what they include inside the app before deciding.";

/** Where a chosen intent lands. Null means the app's usual starting point. */
export function destinationFor(intentId: string | null): OnboardingIntent | null {
  return ONBOARDING_INTENTS.find(intent => intent.id === intentId) ?? null;
}

/** The shell an intent implies. Explore stays in the training shell. */
export function shellForIntent(intentId: string | null): "training" | "expedition" {
  return intentId === "expedition" ? "expedition" : "training";
}

/** The route an intent opens. */
export function routeForIntent(intentId: string | null): string {
  if (intentId === "expedition") return "/(expedition)/mountains";
  if (intentId === "explore") return "/(tabs)/explore";
  return "/(tabs)/dashboard";
}

/** Where the flow is, as "3 of 6". */
export function stepPosition(id: OnboardingStepId): { index: number; total: number } {
  return {
    index: ONBOARDING_STEPS.findIndex(step => step.id === id),
    total: ONBOARDING_STEPS.length,
  };
}
