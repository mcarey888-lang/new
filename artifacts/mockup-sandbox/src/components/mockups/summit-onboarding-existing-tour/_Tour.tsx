import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Flag, Mountain, TrendingUp, Sparkles, Target, X, Map, Route, Zap, ArrowRight, Mail, ShieldCheck } from "lucide-react";
import { steps, paths, bankPoints, coachPoints, intents, readyPoints, membership, type IntentId } from "./_data";
import "./_tour.css";

type Revision = "current" | "clear";
type AuthScreen = "signup" | "signin" | "verify" | "success";
const ROOT = "/__mockup/images/summit-onboarding-existing-tour/";
const examples = ["walker@example.test", "hiker@example.test"] as const;

function Plans({ close, goFree }: { close: () => void; goFree: () => void }) {
  return <div className="se-overlay" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
    <section className="se-sheet" role="dialog" aria-modal="true" aria-labelledby="se-plan-title">
      <header className="se-sheet-head"><div><span className="se-eyebrow">SUMMITREADY MEMBERSHIPS</span><h2 id="se-plan-title">Compare plans</h2></div><button className="se-icon-button" onClick={close} aria-label="Close plans"><X /></button></header>
      <p className="se-muted">Start with Explore, free indefinitely. Paid memberships are optional.</p>
      <div className="se-plan-scroll">{membership.map((tier, i) => <article className={`se-tier ${i === 0 ? "se-tier-free" : ""}`} key={tier.name}>
        <div className="se-tier-title"><span>{i === 0 ? <Map /> : i === 1 ? <Route /> : <Zap />}{tier.name}</span><strong>{tier.price}</strong></div>
        <div className="se-tier-tag">{tier.tagline}</div><ul>{tier.items.map(item => <li key={item}><Check size={14} />{item}</li>)}</ul>
      </article>)}</div>
      <p className="se-footnote">Personalised training, coaching and readiness are Pro features. Readiness is a preparedness estimate, not a safety assessment. No trial or purchase starts in this preview.</p>
      <div className="se-pinned"><button className="se-primary" onClick={goFree}>Continue with Explore (free)<ArrowRight /></button></div>
    </section>
  </div>;
}

export function Tour({ revision }: { revision: Revision }) {
  const clear = revision === "clear";
  const [index, setIndex] = useState(0);
  const [intent, setIntent] = useState<IntentId | null>(null);
  const [auth, setAuth] = useState<AuthScreen | null>(null);
  const [authOrigin, setAuthOrigin] = useState<"signup" | "signin">("signup");
  const [email, setEmail] = useState<string>(examples[0]);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<"plans" | "google" | null>(null);
  const [restoreFocus, setRestoreFocus] = useState<HTMLElement | null>(null);
  const [googleCancelled, setGoogleCancelled] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const shellRef = useRef<HTMLElement>(null);
  const first = index === 0, last = index === steps.length - 1, step = steps[index];
  useEffect(() => {
    const vp = window.visualViewport;
    const fit = () => shellRef.current?.style.setProperty("--se-height", `${vp?.height ?? window.innerHeight}px`);
    fit(); vp?.addEventListener("resize", fit); window.addEventListener("resize", fit);
    return () => { vp?.removeEventListener("resize", fit); window.removeEventListener("resize", fit); };
  }, []);
  useEffect(() => {
    if (!modal) return;
    (closeRef.current ?? document.querySelector<HTMLElement>(".se-sheet button:not([disabled])"))?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModal(null);
      if (e.key === "Tab") {
        const els = document.querySelectorAll<HTMLElement>(".se-sheet button:not([disabled]), .se-sheet [tabindex='0']");
        const a = els[0], b = els[els.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b?.focus(); }
        else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a?.focus(); }
      }
    };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); restoreFocus?.focus(); };
  }, [modal, restoreFocus]);
  const openPlans = (e?: React.MouseEvent<HTMLElement>) => { setRestoreFocus(e?.currentTarget ?? null); setModal("plans"); };
  const showSignup = () => { setAuth("signup"); setModal(null); setCode(""); setError(""); };
  const reset = () => { setIndex(0); setIntent(null); setAuth(null); setModal(null); setCode(""); setError(""); setNotice(""); setGoogleCancelled(false); setEmail(examples[0]); };
  const back = () => {
    if (auth === "verify") { setAuth(authOrigin); setCode(""); setError(""); return; }
    if (auth) { setAuth(null); return; }
    if (index > 0) setIndex(index - 1);
  };
  const verify = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (code === "123456") { setError(""); setAuth("success"); }
    else { setCode(""); setError("That code didn’t match. Try 123456, resend the sample, or change email."); }
  };
  const startEmail = (address: string, origin: "signup" | "signin") => { setEmail(address); setAuthOrigin(origin); setAuth("verify"); setCode(""); setError(""); setNotice(""); };
  const advance = () => { if (last) showSignup(); else setIndex(Math.min(5, index + 1)); };
  const headline = step.headline.split("\n");

  return <section className={`se-root ${clear ? "se-clear" : ""}`} ref={shellRef} aria-label={`SummitReady ${clear ? "clear tour" : "current onboarding"} preview`}>
    <div className="se-backdrop" aria-hidden="true"><img src={`${ROOT}hero-base-camp.png`} /><div className={`se-scrim ${first ? "is-welcome" : ""}`} /></div>
    <header className="se-top">
      <a className="se-brand" href="#" onClick={e => { e.preventDefault(); reset(); }} aria-label="SummitReady, reset preview"><img src="/__mockup/images/logo.gif" alt="" /><span>SUMMITREADY</span></a>
      <span className="se-preview">PREVIEW · NO DATA SAVED</span><button className="se-reset" onClick={reset}>Reset / replay</button>
    </header>
    {!auth && <nav className="se-progress" aria-label={`Step ${index + 1} of 6`}>{steps.map((s, i) => <span key={s.id} className={i <= index ? "active" : ""} aria-current={i === index ? "step" : undefined} />)}</nav>}

    <main className={`se-content ${auth ? "se-auth-content" : ""}`} key={auth ?? step.id}>
      {!auth ? <div className="se-page">
        <div className="se-heading">
          <h1>{headline.map((line, i) => <React.Fragment key={line}>{i > 0 && <br />}{line}</React.Fragment>)}</h1>
          {step.lede && <p className="se-lede">{clear && step.id === "ready" ? "Start with Explore, free.\nPaid upgrades are always optional." : step.lede}</p>}
          {clear && first && <div className="se-free-assurance"><strong>EXPLORE · FREE</strong><span>£0 · no card · no automatic trial</span></div>}
          {clear && first && <div className="se-tier-glance" aria-label="Membership overview">
            <div><strong>Explore</strong><span>Free · browse, record, history</span></div>
            <div><strong>Expeditions</strong><span>Optional paid · full expeditions</span></div>
            <div><strong>Pro</strong><span>Optional paid · training, coach, readiness</span></div>
          </div>}
        </div>
        {step.id === "paths" && <div className="se-stack">
          {paths.map(p => <article className="se-panel se-path" key={p.id}><span className="se-path-icon">{p.id === "training" ? <Mountain /> : <Flag />}</span><div><h3>{p.title}</h3><p>{clear && p.id === "expedition" ? "Take on a virtual expedition: climb real local hills as stages towards an iconic mountain objective." : p.body}</p>{clear && <span className={`se-feature-tier ${p.id === "training" ? "pro" : "exp"}`}>{p.id === "training" ? "PRO · OPTIONAL PAID" : "EXPEDITIONS · OPTIONAL PAID"}</span>}</div></article>)}
          <p className="se-footnote">{clear ? "Explore remains free. A goal is only a starting preference; it does not start a paid plan or trial." : "You are not choosing permanently — both are always there."}</p>
        </div>}
        {step.id === "bank" && <div className="se-stack"><article className="se-panel se-bank">
          <div className="se-bank-head"><span className="se-path-icon"><TrendingUp /></span><div><span className="se-eyebrow">ELEVATION BANK</span><strong>Every metre you climb, banked for life.</strong></div></div>
          <div className="se-check-list">{bankPoints.map(x => <div key={x}><span><Check /></span>{x}</div>)}</div>
          <p className="se-small-note">Your bank starts at zero and grows with every hike you record. Only recorded outdoor ascent counts towards it.</p>
          {clear && <span className="se-feature-tier free">EXPLORE · FREE</span>}
        </article></div>}
        {step.id === "coach" && <div className="se-stack se-coach">
          <div className="se-mascot"><img src={`${ROOT}mascot.webp`} alt="SummitReady mountain coach mascot" /></div>
          {clear && <div className="se-pro-tag">PRO · OPTIONAL PAID</div>}
          {coachPoints.map(p => <article className="se-subpanel se-coach-card" key={p.title}><Sparkles /><div><strong>{p.title}</strong><p>{p.body}</p></div></article>)}
          <p className="se-coach-boundary">{clear
            ? "SummitReady’s engines calculate your readiness, rank and elevation. Your coach interprets those results; it never invents a figure, a route fact or a mountain fact."
            : "SummitReady's engines calculate your readiness, rank and elevation. Your coach explains what they mean — it never invents a figure, a route fact or a mountain fact."}</p>
          <p className="se-footnote">Coaching guidance, not a safety assessment. Always check conditions before you set off.</p>
        </div>}
        {step.id === "intent" && <div className="se-stack">
          {intents.map(item => <button className={`se-intent ${intent === item.id ? "selected" : ""}`} key={item.id} role="radio" aria-checked={intent === item.id} onClick={() => setIntent(intent === item.id ? null : item.id)}>
            <span><strong>{item.title}</strong><small>{item.why}</small>{clear && item.id !== "explore" && <em>{item.id === "training" ? "PRO · OPTIONAL PAID" : "EXPEDITIONS · OPTIONAL PAID"}</em>}</span>
            <b>{intent === item.id ? <Check /> : <ChevronRight />}</b>
          </button>)}
          {clear && <button className="se-compare-inline" onClick={() => { setIntent(null); setIndex(5); }}>Choose later</button>}
          <p className="se-footnote">{clear ? "This preference never selects a paid plan. Your free entry is always Explore." : "Not a permanent choice — it only decides where you start."}</p>
        </div>}
        {step.id === "ready" && <div className="se-stack">
          {readyPoints.map(text => <div className="se-ready" key={text}><span><Check /></span><strong>{text}</strong></div>)}
          {clear && <article className="se-subpanel se-destination"><Target /><span>Every new member starts in <strong>Explore (free)</strong>. Your goal can be revisited later.</span></article>}
          {!clear && intent && <article className="se-subpanel se-destination"><Target /><span>We’ll start you in <strong>{intents.find(x => x.id === intent)?.destination}</strong>.</span><button onClick={() => setIndex(4)}>Change</button></article>}
          {clear && <button className="se-compare-inline" onClick={e => openPlans(e)}>Compare all three memberships</button>}
        </div>}
      </div> : <div className="se-auth">
        <div className="se-auth-heading"><div className="se-eyebrow">{auth === "success" ? "EXPLORE · FREE" : auth === "signin" ? "RETURNING MEMBER" : "SYNTHETIC REGISTRATION"}</div>
          <h1>{auth === "signup" ? "Start with Explore." : auth === "signin" ? "Welcome back." : auth === "verify" ? "Check your example code." : "You’re ready to explore."}</h1>
          <p>{auth === "signup" ? "Continue with Explore (free). A free account keeps your saved walks and progress together. No card or automatic trial; upgrades are optional." : auth === "signin" ? "Simulated sign-in only. Choose an example address; no real credentials are accepted." : auth === "verify" ? <>Use the sample code for <strong>{email}</strong>. Nothing is sent.</> : "This is a sample Explore home. Your real hikes and account are untouched."}</p>
        </div>
        {auth === "signup" && <>
          <button className="se-social" onClick={e => { setRestoreFocus(e.currentTarget); setModal("google"); setGoogleCancelled(false); }}><span className="se-google">G</span>Continue with Google <small>SIMULATED</small></button>
          {googleCancelled && <p className="se-small-note">Google sign-in was cancelled. Choose an example email instead.</p>}
          <div className="se-or">OR USE AN EXAMPLE EMAIL</div>
          <div className="se-email-list">{examples.map((address, i) => <button key={address} onClick={() => startEmail(address, "signup")}><Mail /><span><strong>{address}</strong><small>Example selector {i + 1} · synthetic</small></span><ArrowRight /></button>)}</div>
          <p className="se-auth-switch">Already have an account? <button onClick={() => setAuth("signin")}>Sign in</button></p>
          <p className="se-small-note">No password or real account details accepted. This preview stores nothing.</p>
        </>}
        {auth === "signin" && <>
          <p className="se-small-note">Returning members can test the same synthetic sign-in flow. No production account is accessed.</p>
          <div className="se-email-list">{examples.map((address, i) => <button key={address} onClick={() => startEmail(address, "signin")}><Mail /><span><strong>{address}</strong><small>Example selector {i + 1} · synthetic</small></span><ArrowRight /></button>)}</div>
          <button className="se-auth-switch" onClick={() => setAuth("signup")}>New to SummitReady? Start free</button>
        </>}
        {auth === "verify" && <form className="se-verify-form" onSubmit={verify}><label htmlFor="se-code">6-digit sample code</label><input id="se-code" inputMode="numeric" autoComplete="off" maxLength={6} placeholder="123456" value={code} onChange={e => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }} aria-invalid={Boolean(error)} />
          <p className="se-small-note">Enter <strong>123456</strong> to continue. Any other code shows a recoverable error.</p>{error && <p className="se-error" role="alert">{error}</p>}
          {notice && <p className="se-status" role="status">{notice}</p>}
          <div className="se-auth-links"><button type="button" onClick={() => { setNotice("A fresh synthetic sample code is ready: 123456."); setCode(""); setError(""); }}>Resend code</button><button type="button" onClick={() => { setAuth(authOrigin); setCode(""); setError(""); }}>Change email</button></div>
          <button className="se-primary" disabled={code.length !== 6}>Verify and continue<ArrowRight /></button>
        </form>}
        {auth === "success" && <div className="se-success-card"><ShieldCheck /><strong>Explore is ready</strong><p>Browse summits and nearby hills, record hikes with GPS, and keep your activity history. Expeditions and Pro are optional.</p><button className="se-primary" onClick={() => setNotice("This sample Explore view is in-memory only. No live route or GPS data is shown.")}>See free Explore sample<ArrowRight /></button>{notice && <p className="se-status">{notice}</p>}</div>}
      </div>}
    </main>

    <footer className="se-footer">
      {!auth ? <><div className="se-footer-row">
        <button className="se-back" aria-label={first ? "Back to welcome" : "Previous step"} onClick={back}><ChevronLeft /></button>
        <button className="se-next" onClick={advance}>{clear && last ? "Continue with Explore (free)" : step.cta ?? "Next"}<ChevronRight /></button>
        {clear && (first || last) && <button className="se-footer-compare" onClick={e => openPlans(e)}>Compare plans</button>}
      </div>
      {first ? <p className="se-footer-under">{clear ? <>Already a member? <button onClick={() => setAuth("signin")}>Sign in</button></> : <>Already have an account? <button onClick={() => setAuth("signin")}>Sign in</button></>}</p>
        : last ? clear ? <p className="se-footer-under">Your goal does not choose a plan or start a trial.</p> : null
        : <button className="se-skip" onClick={showSignup}>Skip introduction · continue to sign up</button>}
      </> : <><div className="se-footer-row">
        <button className="se-back" aria-label="Go back" onClick={back}><ChevronLeft /></button>
        {auth === "success" ? <button className="se-next" onClick={reset}>Replay introduction<ChevronRight /></button>
          : clear && <button className="se-footer-compare" onClick={e => openPlans(e)}>Compare plans</button>}
      </div><p className="se-footer-under">SYNTHETIC PREVIEW · NO ACCOUNT OR DATA CREATED</p></>}
    </footer>

    {modal === "plans" && <Plans close={() => setModal(null)} goFree={showSignup} />}
    {modal === "google" && <div className="se-overlay" onMouseDown={e => { if (e.target === e.currentTarget) { setModal(null); setGoogleCancelled(true); } }}>
      <section className="se-sheet se-google-sheet" role="dialog" aria-modal="true" aria-labelledby="se-google-title">
        <header className="se-sheet-head"><div><span className="se-eyebrow">NO EXTERNAL PROVIDER</span><h2 id="se-google-title">Google · simulated</h2></div><button className="se-icon-button" ref={closeRef} onClick={() => { setModal(null); setGoogleCancelled(true); }} aria-label="Close"><X /></button></header>
        <p className="se-muted">Choose a demonstration outcome. No Google account is contacted.</p>
        <button className="se-primary" onClick={() => { setModal(null); setAuth("success"); }}>Simulate Google success<ArrowRight /></button>
        <button className="se-secondary" onClick={() => { setModal(null); setGoogleCancelled(true); }}>Cancel · use email instead</button>
      </section></div>}
  </section>;
}
