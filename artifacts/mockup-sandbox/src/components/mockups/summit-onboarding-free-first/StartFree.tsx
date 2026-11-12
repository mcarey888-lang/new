import React, { useEffect, useRef, useState } from "react";
import "./_group.css";

type Screen = "welcome" | "goal" | "signup" | "signin" | "verify" | "explore" | "quicklook";
type GoalId = "local" | "virtual" | "mountain";
type EmailChoice = "alex@example.test" | "sam@example.test";

const EMAILS: EmailChoice[] = ["alex@example.test", "sam@example.test"];
const GOALS: { id: GoalId; title: string; detail: string; icon: string }[] = [
  { id: "local", title: "Explore local walks", detail: "Turn nearby hills and everyday routes into a reason to get outside.", icon: "path" },
  { id: "virtual", title: "Enjoy virtual expeditions", detail: "Discover the optional paid Expeditions collection. You can still start free.", icon: "flag" },
  { id: "mountain", title: "Prepare for a mountain trip", detail: "See optional Pro training for a mountain trip. You can still start free.", icon: "mountain" },
];
const GOAL_COPY: Record<GoalId, string> = {
  local: "We’ll keep local walks close at hand as your starting point.",
  virtual: "We’ll keep virtual expeditions close at hand as your starting point.",
  mountain: "We’ll keep mountain preparation close at hand as your starting point.",
};

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  if (name === "mountain") return <svg {...common}><path d="m3 20 7-13 4 7 2-3 5 9H3Z" /><path d="m8 11 2 2 2-2" /></svg>;
  if (name === "path") return <svg {...common}><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18c5 0 2-7 7-7h1" /></svg>;
  if (name === "flag") return <svg {...common}><path d="M5 21V4" /><path d="M5 4c5-3 8 3 14 0v10c-6 3-9-3-14 0" /></svg>;
  if (name === "arrow") return <svg {...common}><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></svg>;
  if (name === "back") return <svg {...common}><path d="m15 18-6-6 6-6" /></svg>;
  if (name === "close") return <svg {...common}><path d="m18 6-12 12M6 6l12 12" /></svg>;
  if (name === "check") return <svg {...common}><path d="m5 12 4 4L19 6" /></svg>;
  if (name === "play") return <svg {...common}><path d="m8 5 11 7-11 7V5Z" /></svg>;
  if (name === "stop") return <svg {...common}><rect x="6" y="6" width="12" height="12" rx="1" /></svg>;
  if (name === "clock") return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
  if (name === "spark") return <svg {...common}><path d="m12 3 1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8L12 3Z" /></svg>;
  return <svg {...common}><circle cx="12" cy="12" r="9" /></svg>;
}

function GoogleMark() {
  return <svg className="sr-google-icon" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.7c3.9-3.6 6-8.9 6-15Z"/>
    <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.7-5.1c-1.9 1.3-4.1 2-6.8 2-5.2 0-9.6-3.5-11.2-8.2H5.9v5.2A20 20 0 0 0 24 44Z"/>
    <path fill="#FBBC05" d="M12.8 27.9a12 12 0 0 1 0-7.8v-5.2H5.9a20 20 0 0 0 0 18.2l6.9-5.2Z"/>
    <path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.9 29.5 4 24 4A20 20 0 0 0 5.9 14.9l6.9 5.2c1.6-4.7 6-8.2 11.2-8.2Z"/>
  </svg>;
}

export function StartFree() {
  const [screen, setScreen] = useState<Screen>("welcome");
  const [goal, setGoal] = useState<GoalId | null>(null);
  const [email, setEmail] = useState<EmailChoice>(EMAILS[0]);
  const [code, setCode] = useState("");
  const [verifyError, setVerifyError] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<"plans" | "google" | null>(null);
  const [recording, setRecording] = useState(false);
  const [savedSample, setSavedSample] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [returning, setReturning] = useState(false);
  const [flowOrigin, setFlowOrigin] = useState<"welcome" | "goal">("goal");
  const [restoreFocus, setRestoreFocus] = useState<HTMLElement | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const shellRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const resize = () => shellRef.current?.style.setProperty("--sr-view-height", `${viewport?.height ?? window.innerHeight}px`);
    resize();
    viewport?.addEventListener("resize", resize);
    window.addEventListener("resize", resize);
    return () => {
      viewport?.removeEventListener("resize", resize);
      window.removeEventListener("resize", resize);
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    if (!modal) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModal(null);
      if (event.key === "Tab") {
        const focusables = document.querySelectorAll<HTMLElement>(".sr-sheet button:not([disabled]), .sr-sheet [tabindex='0']");
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      restoreFocus?.focus();
    };
  }, [modal, restoreFocus]);

  useEffect(() => {
    if (screen === "verify") window.setTimeout(() => codeRef.current?.focus(), 60);
  }, [screen]);

  const showPlans = (event?: React.MouseEvent<HTMLElement>) => {
    setRestoreFocus(event?.currentTarget ?? null);
    setModal("plans");
  };
  const continueFree = () => {
    setModal(null);
    if (screen === "welcome" || screen === "quicklook" || screen === "goal") {
      setFlowOrigin(screen === "goal" ? "goal" : "welcome");
      setReturning(false);
      setScreen("signup");
    }
  };
  const selectEmail = (choice: EmailChoice, mode: "signup" | "signin") => {
    setEmail(choice);
    setCode("");
    setVerifyError("");
    setNotice("");
    setReturning(mode === "signin");
    setScreen("verify");
  };
  const beginEmailPath = (mode: "signup" | "signin") => {
    setReturning(mode === "signin");
    setFlowOrigin(mode === "signin" ? "welcome" : "goal");
    setScreen(mode);
  };
  const submitCode = (event?: React.FormEvent) => {
    event?.preventDefault();
    if (code === "123456") {
      setVerifyError("");
      setNotice("");
      setRecording(false);
      setElapsed(0);
      setScreen("explore");
    } else {
      setVerifyError("That sample code didn’t match. Try 123456, or resend a fresh sample code.");
      setCode("");
    }
  };
  const reset = (next: Screen = "welcome") => {
    setScreen(next);
    setGoal(null);
    setCode("");
    setVerifyError("");
    setNotice("");
    setModal(null);
    setRecording(false);
    setSavedSample(false);
    setElapsed(0);
    setReturning(false);
    setEmail(EMAILS[0]);
    setFlowOrigin("goal");
  };
  const toggleSampleRecording = () => {
    if (recording) { setRecording(false); setSavedSample(true); }
    else { setElapsed(0); setSavedSample(false); setRecording(true); }
  };
  const back = () => {
    setRecording(false);
    if (screen === "goal") setScreen("welcome");
    else if (screen === "signup" || screen === "signin") setScreen(flowOrigin);
    else if (screen === "verify") setScreen(returning ? "signin" : "signup");
    else if (screen === "explore" || screen === "quicklook") setScreen("welcome");
  };
  const elapsedText = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

  return <section ref={shellRef} className="sr-free" aria-label="SummitReady free-first onboarding concept">
    <div className="sr-frame">
      <header className="sr-topbar">
        <div className="sr-brand">
          <img className="sr-logo" src="/__mockup/images/logo.gif" alt="SummitReady mountain mark" />
          <span className="sr-brand-name">SUMMITREADY</span>
        </div>
        <button className="sr-synthetic sr-reset" aria-label="Reset preview" onClick={() => reset()}>Demo · Reset</button>
      </header>

      <main className="sr-content" key={screen}>
        {screen === "welcome" && <div className="sr-welcome">
          <div className="sr-welcome-copy">
            <div className="sr-eyebrow">A walking companion</div>
            <h1 className="sr-display">Your next summit <em>starts here.</em></h1>
            <p className="sr-lede">Make the hills already in your day part of a bigger adventure. Walk at your pace; SummitReady helps each climb mean a little more.</p>
            <div className="sr-promise-line"><b>Explore free</b><span />No card required<span />Upgrades are optional</div>
            <div className="sr-welcome-actions">
              <button className="sr-button sr-primary" onClick={() => setScreen("goal")}>Start free <Icon name="arrow" size={17} /></button>
              <button className="sr-quick-look" onClick={() => setScreen("quicklook")}>Quick look <Icon name="arrow" size={15} /></button>
            </div>
          </div>
          <div className="sr-hero-photo">
            <img src="/__mockup/images/hero-bg.jpeg" alt="A mountain trail rising toward an alpine summit" />
            <div className="sr-floating-note"><b>Start where you are</b>Everyday hills count.</div>
            <div className="sr-photo-caption"><small>YOUR OUTSIDE, REIMAGINED</small><strong>One walk closer.</strong></div>
          </div>
        </div>}

        {screen === "goal" && <section className="sr-flow-wrap">
          <div className="sr-flow-header"><div className="sr-step-label">A starting point · optional</div><h1 className="sr-title">What brings you here?</h1><p className="sr-description">Choose one if you like. It only shapes the first screen you see; you can change direction later.</p></div>
          <div className="sr-choice-list" role="radiogroup" aria-label="Choose an optional starting point">
            {GOALS.map(item => <button key={item.id} className={`sr-choice${goal === item.id ? " is-selected" : ""}`} role="radio" aria-checked={goal === item.id} onClick={() => setGoal(item.id)}>
              <span className="sr-choice-icon"><Icon name={item.icon} /></span><span className="sr-choice-copy"><strong>{item.title}</strong><small>{item.detail}</small></span><span className="sr-radio" aria-hidden="true" />
            </button>)}
          </div>
          <p className="sr-quiet-note">This is a preference, not a subscription choice. No trial starts here.</p>
        </section>}

        {(screen === "signup" || screen === "signin") && <section className="sr-flow-wrap">
          <div className="sr-flow-header"><div className="sr-step-label">{screen === "signup" ? "Your free account" : "Returning member"} · demo flow</div>
            <h1 className="sr-title">{screen === "signup" ? "Keep your walks with you." : "Welcome back."}</h1>
            <p className="sr-description">{screen === "signup" ? "A free account keeps your activity history and progress together across your walks. Begin in Explore; paid features are always optional." : "This is a simulated sign-in. Choose one of the example accounts to continue; no real credentials are accepted."}</p>
          </div>
          <button className="sr-button sr-google" onClick={() => setModal("google")}><GoogleMark />Continue with Google <span className="sr-synthetic">demo</span></button>
          <div className="sr-or">or use an example email</div>
          <div className="sr-email-options" aria-label="Choose a synthetic example email">
            {EMAILS.map((choice, index) => <button key={choice} className="sr-email-option" onClick={() => selectEmail(choice, screen)}>
              <span><strong>{choice}</strong><small>Synthetic example {index + 1} · select to continue</small></span><Icon name="arrow" size={16} />
            </button>)}
          </div>
          <p className="sr-description">{screen === "signup" ? "Already have an account?" : "New to SummitReady?"} <button className="sr-link-button" onClick={() => beginEmailPath(screen === "signup" ? "signin" : "signup")}>{screen === "signup" ? "Sign in" : "Start free"}</button></p>
          <p className="sr-disclaimer">Concept only. These example addresses are not contacted, and no password or real account details are collected.</p>
          <button className="sr-back-link" onClick={back}><Icon name="back" size={15} />Back</button>
        </section>}

        {screen === "verify" && <section className="sr-flow-wrap">
          <div className="sr-flow-header"><div className="sr-step-label">Email verification · synthetic</div>
            <h1 className="sr-title">A small check, then you’re in.</h1>
            <p className="sr-description">In a real product, a code would be sent to <strong>{email}</strong>. Here, enter the example code below. Nothing is sent.</p>
          </div>
          <form onSubmit={submitCode}>
            <label htmlFor="sr-code" className="sr-step-label">6-digit example code</label>
            <div className="sr-code-row"><input ref={codeRef} id="sr-code" className="sr-code-input" inputMode="numeric" autoComplete="off" pattern="[0-9]*" maxLength={6} value={code} onChange={(event) => { setCode(event.target.value.replace(/\D/g, "").slice(0, 6)); setVerifyError(""); }} aria-invalid={Boolean(verifyError)} aria-describedby={verifyError ? "sr-code-error" : "sr-code-help"} placeholder="123456" /></div>
            {verifyError && <p className="sr-alert" id="sr-code-error" role="alert">{verifyError}</p>}
            <p className="sr-quiet-note" id="sr-code-help">Use <strong>123456</strong> to continue. Any other digits show a recoverable example error.</p>
            <div className="sr-inline-actions"><button type="submit" className="sr-button sr-primary">Verify and continue <Icon name="arrow" size={16} /></button></div>
          </form>
          {notice && <p className="sr-success-note" role="status">{notice}</p>}
          <div className="sr-footer-links" style={{ justifyContent: "flex-start", marginTop: 12 }}>
            <button className="sr-link-button" onClick={() => { setNotice("A fresh synthetic example code is ready: 123456."); setCode(""); setVerifyError(""); }}>Resend code</button>
            <button className="sr-link-button" onClick={() => { setVerifyError(""); setNotice(""); setCode(""); setScreen(returning ? "signin" : "signup"); }}>Change email</button>
          </div>
          <button className="sr-back-link" onClick={back}><Icon name="back" size={15} />Back</button>
        </section>}

        {(screen === "quicklook" || screen === "explore") && <section className="sr-demo-wrap">
          <div className="sr-demo-heading">
            <div><div className="sr-step-label">{screen === "quicklook" ? "A quick look · synthetic sample" : "Explore · free"}</div><h1 className="sr-title">{screen === "quicklook" ? "Every walk is a start." : "Your first walk, your way."}</h1><p className="sr-description">{screen === "quicklook" ? "Try an example of free hike recording. This is illustrative—not live guest browsing." : "Your free starting place for real walks and a growing activity history."}</p></div>
            <span className="sr-sample-flag">Synthetic sample</span>
          </div>
          <div className="sr-feature-layout">
            <div className="sr-sample-photo"><img src="/__mockup/images/hero-mont-blanc.jpg" alt="Illustrative alpine landscape, not a live local route" /><div className="sr-photo-label"><small>ILLUSTRATIVE ARTWORK · SAMPLE WALK</small><strong>A little higher, at your pace.</strong></div></div>
            <div className="sr-sample-card">
              <div className="sr-sample-overline">Free feature · synthetic sample</div>
              <h3>Try a sample recording</h3>
              <p>See how a walk can be logged. This short simulation uses no GPS and saves only in this page’s memory.</p>
              <div className="sr-stat-grid">
                <div className="sr-stat"><b>{recording || savedSample ? elapsedText : "00:00"}</b><span>Sample time</span></div>
                <div className="sr-stat"><b>{recording || savedSample ? "0.1" : "0.0"} km</b><span>Sample distance</span></div>
                <div className="sr-stat"><b>{recording || savedSample ? "8" : "0"} m</b><span>Sample climb</span></div>
              </div>
              {screen === "quicklook" && <button className={`sr-button sr-primary sr-record-button${recording ? " is-recording" : ""}`} onClick={toggleSampleRecording}>
                <Icon name={recording ? "stop" : "play"} size={16} />{recording ? "Stop and save sample" : savedSample ? "Record another sample" : "Start sample recording"}
              </button>}
              {savedSample && !recording && <p className="sr-saved" role="status">Sample recording saved in this page’s memory. No GPS or account data was used.</p>}
              {screen === "explore" && notice && <p className="sr-success-note" role="status">{notice}</p>}
              {screen === "quicklook" && <div className="sr-free-line"><b>Explore is free</b><span className="sr-separator" />No card required<span className="sr-separator" />No trial</div>}
            </div>
          </div>
          {screen === "explore" && goal && <div className="sr-goal-reminder" role="status"><strong>Your starting point:</strong> {GOAL_COPY[goal]} This is only a reminder; it has not set up a paid feature.</div>}
          {screen === "quicklook" && <p className="sr-quiet-note">This preview is a synthetic sample, not a promise of live browsing without an account. Create a free account to begin in Explore.</p>}
          <div className="sr-demo-actions">
            <button className="sr-back-link" onClick={back}><Icon name="back" size={15} />{screen === "quicklook" ? "Back to welcome" : "Replay welcome"}</button>
            {screen === "quicklook" ? <button className="sr-button sr-primary" onClick={() => setScreen("goal")}>Start free <Icon name="arrow" size={16} /></button> : <button className="sr-button sr-secondary" onClick={(event) => showPlans(event)}>Compare plans</button>}
          </div>
        </section>}
      </main>

      {screen === "welcome" ? <footer className="sr-footer">
        <div className="sr-footer-inner">
          <div className="sr-action-row"><button className="sr-button sr-primary" style={{ flex: 1 }} onClick={() => setScreen("goal")}>Start free <Icon name="arrow" size={16} /></button><button className="sr-button sr-secondary" onClick={(event) => showPlans(event)}>Compare plans</button></div>
          <p className="sr-footer-note">Already have an account? <button className="sr-link-button" onClick={() => beginEmailPath("signin")}>Sign in</button></p>
          <div className="sr-review"><details><summary>Review this concept</summary><div className="sr-review-options">
            <button onClick={() => reset("welcome")}>Fresh user</button><button onClick={() => { reset("signin"); setReturning(true); }}>Returning user</button><button onClick={() => { setReturning(false); setScreen("verify"); setEmail(EMAILS[0]); setCode(""); setVerifyError("That sample code didn’t match. Try 123456, or resend a fresh sample code."); }}>Verification error</button>
          </div></details></div>
        </div>
      </footer> : <footer className="sr-footer">
        <div className="sr-footer-inner">
          {screen === "goal" && <><div className="sr-action-row"><button className="sr-button sr-secondary" aria-label="Back to welcome" onClick={back}><Icon name="back" size={17} /></button><button className="sr-button sr-primary" style={{ flex: 1 }} onClick={() => beginEmailPath("signup")}>Continue free <Icon name="arrow" size={16} /></button></div><button className="sr-link-button" onClick={() => { setGoal(null); beginEmailPath("signup"); }}>Choose later</button></>}
          {(screen === "signup" || screen === "signin") && <div className="sr-action-row"><button className="sr-button sr-secondary" aria-label="Go back" onClick={back}><Icon name="back" size={17} /></button><button className="sr-button sr-secondary" style={{ flex: 1 }} onClick={(event) => showPlans(event)}>Compare plans</button></div>}
          {screen === "verify" && <div className="sr-action-row"><button className="sr-button sr-secondary" aria-label="Go back" onClick={back}><Icon name="back" size={17} /></button><button className="sr-button sr-primary" style={{ flex: 1 }} onClick={() => submitCode()} disabled={code.length !== 6}>Verify and continue</button></div>}
          {screen === "explore" && <div className="sr-action-row"><button className="sr-button sr-primary" style={{ flex: 1 }} onClick={toggleSampleRecording}>{recording ? "Stop and save sample" : savedSample ? "Record another sample" : "Start sample recording"}</button><button className="sr-button sr-secondary" onClick={(event) => showPlans(event)}>Plans</button></div>}
          {screen === "quicklook" && <div className="sr-action-row"><button className="sr-button sr-primary" style={{ flex: 1 }} onClick={() => setScreen("goal")}>Start free <Icon name="arrow" size={16} /></button></div>}
          <p className="sr-footer-note"><span className="sr-brand-mark">Synthetic demo · No data leaves this page</span></p>
          {(screen === "explore" || screen === "quicklook") && <div className="sr-footer-links"><button className="sr-link-button" onClick={() => reset("welcome")}>Reset / replay</button>{screen === "explore" && <button className="sr-link-button" onClick={() => { setRecording(false); setScreen("welcome"); }}>Fresh user</button>}</div>}
        </div>
      </footer>}
    </div>

    {modal && <div className="sr-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
      <section className="sr-sheet" role="dialog" aria-modal="true" aria-labelledby="sr-sheet-title">
        <div className="sr-sheet-handle" />
        <div className="sr-sheet-head"><div><div className="sr-step-label">Simple by design</div><h2 className="sr-title" id="sr-sheet-title">{modal === "plans" ? "Compare plans" : "Google sign-in · simulated"}</h2></div><button className="sr-close" ref={closeRef} onClick={() => setModal(null)} aria-label="Close dialog"><Icon name="close" /></button></div>
        {modal === "plans" ? <>
          <p className="sr-description">Begin with Explore. Paid plans are optional, and there are no trial or purchase actions in this concept.</p>
          <div className="sr-sheet-scroll"><div className="sr-tier-list">
            <article className="sr-tier is-free"><div className="sr-tier-head"><span className="sr-tier-name">Explore</span><span className="sr-tier-price">£0<small>Free</small></span></div><ul><li>Browse summits and nearby hills</li><li>Unlimited GPS hike recording</li><li>Full activity history and stats</li><li>Preview every expedition</li><li>Starter expedition not yet available</li></ul></article>
            <article className="sr-tier"><div className="sr-tier-head"><span className="sr-tier-name">Expeditions</span><span className="sr-tier-price">UK price unavailable<small>in this concept</small></span></div><ul><li>Everything in Explore</li><li>The full expedition collection</li><li>Local-hill stage substitutions</li><li>Progress, achievements and summit celebrations</li></ul></article>
            <article className="sr-tier"><div className="sr-tier-head"><span className="sr-tier-name">Pro</span><span className="sr-tier-price">UK price unavailable<small>in this concept</small></span></div><ul><li>Everything in Expeditions</li><li>Personalised mountain training plans</li><li>Adaptive training schedule</li><li>Personalised readiness estimate</li></ul></article>
          </div>
          <p className="sr-sheet-footnote">Personalised training, coaching and readiness are part of Pro only. A readiness estimate is not a safety certification. Explore costs £0; no payment details are needed.</p></div>
          <div className="sr-sheet-bottom"><button className="sr-button sr-primary" onClick={continueFree}>Continue free</button></div>
        </> : <>
          <p className="sr-description">No Google account is contacted. Choose an outcome to inspect the flow; cancellation returns to the usable email examples.</p>
          <div className="sr-google-choice">
            <button className="sr-button sr-primary" onClick={() => { setModal(null); setReturning(false); setScreen("explore"); setNotice("Google success is simulated. You are in free Explore."); }}>Simulate Google success</button>
            <button className="sr-button sr-secondary" onClick={() => { setModal(null); setNotice(""); }}>Cancel — use email instead</button>
          </div>
          <p className="sr-sheet-footnote">Google sign-in is a visual mock only. It does not open an external provider.</p>
        </>}
      </section>
    </div>}
  </section>;
}

export default StartFree;
