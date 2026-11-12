export type StepId = "welcome" | "paths" | "bank" | "coach" | "intent" | "ready";
export type IntentId = "training" | "expedition" | "explore";
export type TourStep = { id: StepId; headline: string; lede?: string; cta?: string };
export const steps: TourStep[] = [
  { id: "welcome", headline: "HIGHER\nEVERY DAY", lede: "Train. Explore. Achieve.\nTurn everyday hills into extraordinary adventures.", cta: "Get started" },
  { id: "paths", headline: "TWO WAYS\nTO GO HIGHER", lede: "Choose your path, or explore both." },
  { id: "bank", headline: "EVERY METRE\nCOUNTS.", lede: "Track your hikes.\nBuild your Elevation Bank.\nGrow your mountain experience." },
  { id: "coach", headline: "YOUR AI\nMOUNTAIN COACH", lede: "Training that adapts to your mountain." },
  { id: "intent", headline: "WHAT BRINGS\nYOU HERE?", lede: "This helps us personalise your experience.\nYou can change this anytime." },
  { id: "ready", headline: "YOU'RE READY\nTO BEGIN", lede: "Mountains are closer than you think.", cta: "Continue to SummitReady" },
];
export const paths = [
  { id: "training", title: "Train for a specific mountain", body: "A personalised plan that builds your readiness for a real mountain you intend to climb.", icon: "mountain" },
  { id: "expedition", title: "Take on an expedition", body: "Turn the hills near you into stages of a bigger adventure, and climb towards an iconic objective.", icon: "flag" },
] as const;
export const bankPoints = ["Track any hike", "Earn elevation", "Unlock achievements"];
export const coachPoints = [
  { title: "Understands your goal", body: "Tailored to the mountain and the route you are preparing for." },
  { title: "Learns from your progress", body: "It reads the activities and training evidence you have actually recorded." },
  { title: "Guides your next move", body: "Clear recommendations for what to do next, and why." },
];
export const intents: { id: IntentId; title: string; why: string; destination: string }[] = [
  { id: "training", title: "I have a mountain in mind", why: "Set it as your goal and get a plan built around it.", destination: "Training Basecamp" },
  { id: "expedition", title: "I want a big objective", why: "Pick an expedition and climb it through the hills near you.", destination: "Expeditions" },
  { id: "explore", title: "I'm just getting started", why: "Look around, find hills near you and record your first hike.", destination: "Explore" },
];
export const readyPoints = ["Train for real mountains using the hills near you", "Record every hike, online or off", "Build your Elevation Bank with every metre you climb"];
export const membership = [
  { name: "Explore", price: "£0", tagline: "Free · no card · no automatic trial", items: ["Browse summits and nearby hills", "Unlimited GPS recording and full activity history", "Preview every expedition", "Starter expedition not yet available"] },
  { name: "Expeditions", price: "UK price unavailable", tagline: "Optional paid membership", items: ["Everything in Explore", "Full expedition collection", "Local-hill stage substitutions", "Progress, achievements and summit celebrations"] },
  { name: "Pro", price: "UK price unavailable", tagline: "Optional paid membership", items: ["Everything in Expeditions", "Personalised mountain training plans", "Adaptive training schedule", "Personalised readiness estimate and coach"] },
];
