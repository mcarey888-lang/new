import { useEffect, useRef, useState } from "react";
import { getFirstPartyReport, type FirstPartyReport, type FirstPartySource } from "@workspace/api-client-react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { adminKeyHeader } from "@/lib/adminKey";

const num = new Intl.NumberFormat("en-GB");
const dt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const DAY = 86_400_000;
const MAX_DAYS = 31;

const PROVIDER: Record<FirstPartySource["provider"], string> = { clerk: "Clerk accounts", revenuecat: "RevenueCat subscriptions", firebase: "Firebase analytics" };
const UNIT: Record<string, string> = {
  distinct_accounts: "distinct accounts", distinct_customers: "distinct customers", distinct_users: "distinct users (GA4, not accounts or installs)",
  records: "records (not paying people)", subscriptions: "subscription records",
  transactions: "transactions (not unique or first payers)", USD: "USD (provider revenue, not proceeds)",
  events: "events",
};

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const parseDay = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return NaN;
  const n = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(n) && isoDay(n) === s ? n : NaN;
};

export function validateRange(start: string, end: string, today = Date.now()): string {
  const a = parseDay(start), b = parseDay(end);
  if (Number.isNaN(a) || Number.isNaN(b)) return "Enter both dates as YYYY-MM-DD.";
  if (b < a) return "End date must be on or after the start date.";
  if ((b - a) / DAY + 1 > MAX_DAYS) return `Window is limited to ${MAX_DAYS} days inclusive.`;
  if (b > Date.parse(`${isoDay(today)}T00:00:00Z`)) return "End date cannot be in the future (UTC).";
  return "";
}

type State =
  | { kind: "idle" }
  | { kind: "loading"; start: string; end: string }
  | { kind: "error"; message: string; start: string; end: string }
  | { kind: "ready"; report: FirstPartyReport; requested: { start: string; end: string } };

function errorMessage(err: unknown) {
  const status = (err as { status?: number } | null)?.status;
  if (status === 401 || status === 403) return "The server rejected this admin key for the first-party report.";
  if (status === 400) return "The server rejected this date window.";
  if (status === 429) return "Refreshed too recently. Wait before refreshing again.";
  if (status === 503 || status === 500) return "The first-party report is not available on the server right now.";
  return "Could not load the first-party report.";
}

export function FirstPartyReportPanel({ activeKey, onUnauthorized }: {
  activeKey: string; onUnauthorized?: () => void;
}) {
  const todayMs = Date.now();
  const [start, setStart] = useState(() => isoDay(todayMs - 6 * DAY));
  const [end, setEnd] = useState(() => isoDay(todayMs));
  const [state, setState] = useState<State>({ kind: "idle" });
  const gen = useRef(0);
  const ctrl = useRef<AbortController | null>(null);

  const cancel = () => { gen.current++; ctrl.current?.abort(); ctrl.current = null; };

  // Key change or unmount: abort and clear everything immediately.
  useEffect(() => { setState({ kind: "idle" }); return cancel; }, [activeKey]);

  const rangeError = validateRange(start, end);

  const editDate = (setter: (v: string) => void, v: string) => {
    cancel(); setter(v); setState({ kind: "idle" });
  };

  const refresh = async () => {
    if (rangeError || !activeKey.trim()) return;
    cancel();
    const ticket = gen.current;
    const ac = new AbortController(); ctrl.current = ac;
    const req = { start, end };
    setState({ kind: "loading", ...req });
    try {
      const report = await getFirstPartyReport({ startDate: start, endDate: end }, { headers: adminKeyHeader(activeKey), signal: ac.signal });
      if (ticket !== gen.current) return;
      if (report.startDate !== req.start || report.endDate !== req.end) {
        setState({ kind: "error", message: "The server returned a different window than requested; not shown.", ...req });
        return;
      }
      setState({ kind: "ready", report, requested: req });
    } catch (err) {
      if (ticket !== gen.current || ac.signal.aborted) return;
      const status = (err as { status?: number } | null)?.status;
      if (status === 401 || status === 403) onUnauthorized?.();
      setState({ kind: "error", message: errorMessage(err), ...req });
    } finally {
      if (ctrl.current === ac) ctrl.current = null;
    }
  };

  const report = state.kind === "ready" && state.requested.start === start && state.requested.end === end ? state.report : null;

  return (
    <section className="rounded-lg border border-border bg-card p-5" aria-labelledby="first-party-title" data-testid="panel-first-party">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="max-w-3xl">
          <h3 id="first-party-title" className="font-semibold">Accounts and payments (first-party)</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Private read-only aggregates from SummitReady's own account, subscription and GA4 analytics providers. Not ad attribution.
            Each source counts a different thing in its own scope, so figures are never joined into a funnel, compared as drop-off
            or used to rank anything. Fetched only when you press Refresh.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-muted-foreground">Start (inclusive, per source time zone)
            <input type="date" value={start} onChange={(e) => editDate(setStart, e.target.value)} data-testid="input-fp-start"
              className="mt-1 block rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground" />
          </label>
          <label className="text-xs text-muted-foreground">End (inclusive, per source time zone)
            <input type="date" value={end} onChange={(e) => editDate(setEnd, e.target.value)} data-testid="input-fp-end"
              className="mt-1 block rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground" />
          </label>
          <button type="button" onClick={refresh} disabled={!!rangeError || state.kind === "loading"} data-testid="button-fp-refresh"
            className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${state.kind === "loading" ? "animate-spin" : ""}`} aria-hidden="true" />
            {state.kind === "loading" ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>
      {rangeError ? <p className="mt-2 text-xs text-amber-400" data-testid="status-fp-range">{rangeError}</p> : null}

      <div className="mt-4">
        {state.kind === "loading" ? (
          <div className="grid gap-3 md:grid-cols-3" aria-busy="true" data-testid="status-fp-loading">
            {[0, 1, 2].map(i => <div key={i} className="h-28 animate-pulse rounded-md bg-secondary/50" />)}
          </div>
        ) : state.kind === "error" && state.start === start && state.end === end ? (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm" data-testid="status-fp-error">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
            <span>{state.message} No figures are shown. Nothing here means zero.</span>
            <button type="button" onClick={refresh} className="ml-auto shrink-0 underline" data-testid="button-fp-retry">Retry</button>
          </p>
        ) : !report ? (
          <div className="rounded-md border border-dashed border-border p-6 text-center text-sm" data-testid="status-fp-empty">
            <p className="font-medium">No figures loaded for {start || "?"} to {end || "?"}</p>
            <p className="mt-1 text-muted-foreground">Press Refresh to read this window once. Changing a date clears previous figures.</p>
          </div>
        ) : (
          <>
            <p className="text-xs text-muted-foreground" data-testid="text-fp-window">
              Window {report.startDate} to {report.endDate} inclusive. Each source applies these dates in its own time zone (shown per card; report default {report.timeZone}). Refreshed {dt.format(new Date(report.refreshedAt))} UTC
            </p>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {report.sources.map(src => <SourceCard key={src.provider} source={src} />)}
            </div>
            {report.sources.length === 0 ? <p className="text-sm">Sources: <span className="italic text-muted-foreground">Unavailable</span></p> : null}
            <div className="mt-4 rounded-md border border-border bg-secondary/30 p-3 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">How to read these</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                <li>Accounts, customers, users, records, subscriptions and events are different units from different systems. Do not divide one by another, and no ordered funnel or drop-off is implied.</li>
                <li>Firebase (GA4) totalUsers are GA4 users in the GA4 property time zone. They are not Clerk accounts and not installs. Users are never summed across event rows.</li>
                <li>Clerk dates are UTC days; GA4 dates are the property's own time zone days. The same date range can cover different hours.</li>
                <li>RevenueCat record counts are records, not paying people and not net revenue. If identity exclusion coverage is missing they are shown UNFILTERED.</li>
                <li>Dated first payments are not available without actual transaction history.</li>
                {report.limitations.map((l, i) => <li key={i} data-testid={`text-fp-limitation-${i}`}>{l}</li>)}
              </ul>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function SourceCard({ source }: { source: FirstPartySource }) {
  const ok = source.status === "available";
  return (
    <div className="rounded-md border border-border p-4" data-testid={`card-fp-${source.provider}`}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{PROVIDER[source.provider] ?? source.provider}</h4>
        <span className={`rounded px-1.5 py-0.5 text-[11px] uppercase tracking-wide ${ok ? "bg-primary/15 text-primary" : "bg-amber-400/15 text-amber-400"}`}
          data-testid={`status-fp-${source.provider}`}>{ok ? "Available" : "Unavailable"}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Checked {dt.format(new Date(source.checkedAt))} UTC</p>
      {source.reason ? <p className="mt-1 text-xs text-muted-foreground">{source.reason}</p> : null}
      <dl className="mt-2 space-y-1 text-[11px]">
        <div data-testid={`text-fp-${source.provider}-timezone`}><dt className="inline text-muted-foreground">Date time zone: </dt>
          <dd className="inline">{source.timeZone ?? "Not reported"}</dd></div>
        {source.coverage ? <div data-testid={`text-fp-${source.provider}-coverage`}><dt className="inline text-muted-foreground">Coverage: </dt>
          <dd className="inline">{source.coverage}</dd></div> : null}
        {source.exclusionStatus ? <div data-testid={`text-fp-${source.provider}-exclusion`}><dt className="inline text-muted-foreground">Identity exclusion: </dt>
          <dd className={`inline ${/unfiltered|missing|unavailable/i.test(source.exclusionStatus) ? "font-semibold text-amber-400" : ""}`}>{source.exclusionStatus}</dd></div> : null}
      </dl>
      {source.requiredAction ? (
        <div className="mt-2 rounded border border-amber-400/40 bg-amber-400/10 p-2 text-[11px]" data-testid={`text-fp-${source.provider}-action`}>
          <p className="font-medium text-amber-400">Owner action required</p>
          <p className="mt-0.5 whitespace-pre-line">{source.requiredAction}</p>
        </div>
      ) : null}
      {source.metrics.length ? (
        <dl className="mt-3 space-y-3">
          {source.metrics.map(m => (
            <div key={m.key} data-testid={`metric-fp-${source.provider}-${m.key}`}>
              <dt className="text-xs text-muted-foreground">{m.label}</dt>
              <dd className="font-mono text-lg tabular-nums">
                {m.value === null
                  ? <span className="font-sans text-sm italic text-muted-foreground">Unavailable</span>
                  : <>{num.format(m.value)} <span className="font-sans text-xs text-muted-foreground">{UNIT[m.unit] ?? m.unit}</span></>}
              </dd>
              <dd className="text-[11px] text-muted-foreground">Scope: {m.scope}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="mt-3 text-sm italic text-muted-foreground">No metrics: Unavailable</p>}
      {!ok && source.metrics.some(m => m.value !== null) ? <p className="mt-2 text-[11px] text-amber-400">Partial: only the values shown were read; Unavailable means unknown, not zero.</p> : null}
    </div>
  );
}
