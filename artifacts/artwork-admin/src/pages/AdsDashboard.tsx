import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useGetOpenaiMeasurementDiagnostic, getGetOpenaiMeasurementDiagnosticQueryKey } from "@workspace/api-client-react";
import { Download, FileUp, Lock, ShieldCheck, AlertTriangle } from "lucide-react";
import { ArtworkAdminHeader } from "@/components/ArtworkAdminHeader";
import { adminKeyHeader } from "@/lib/adminKey";
import { adMetrics, comparisonGroup, journeyStagesKeys, parseAdDashboardReport, sortAdReports, type AdSnapshot, type AdSort } from "@/lib/adsReporting";
import { AdsJourneyStages } from "@/components/AdsJourneyStages";
import { FirstPartyReportPanel } from "@/components/FirstPartyReportPanel";

const KEY_STORAGE = "summitready-admin-key";
const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const num = new Intl.NumberFormat("en-GB");
const dt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });

const PLATFORM: Record<AdSnapshot["platform"], string> = { reddit: "Reddit Ads", chatgpt: "ChatGPT Ads", google: "Google Ads" };
const EVIDENCE: Record<AdSnapshot["paidEvidence"], string> = {
  unavailable: "Unavailable",
  server_receipt_aggregate: "Server receipt aggregate",
  provider_verified_aggregate: "Provider-verified aggregate",
};
const SORTS: Array<{ value: AdSort; label: string }> = [
  { value: "paid", label: "Cost per first paying subscriber (lowest first)" },
  { value: "clickCost", label: "Cost per click (lowest first)" },
  { value: "installCost", label: "Cost per reported install (lowest first)" },
];

const blankStages = Object.fromEntries(journeyStagesKeys().map(key => [key, null]));
const TEMPLATE = {
  version: 1,
  snapshots: [{
    id: "replace-snapshot-id", platform: "reddit", level: "campaign",
    campaignId: "replace-campaign-id", campaignName: "Replace campaign name", adId: null, adName: null,
    startDate: "2025-01-01", endDate: "2025-01-07", currency: "GBP",
    spendGBP: null, clicks: null, reportedInstalls: null, firstOpens: null, verifiedFirstPayingSubscribers: null,
    paidEvidence: "unavailable", evidenceRef: null, definition: "first_gross_paid_subscription",
    attributionWindow: "Replace with platform attribution window", source: "reviewed_snapshot",
    sourceLabel: "Replace with export label", sourceUpdatedAt: "2025-01-08T09:00:00Z", reviewedAt: "2025-01-08T10:00:00Z",
    coverage: "unknown", reportingDelayHours: null,
    attributedJourney: { evidenceRef: "Replace with reviewed attribution evidence or omit this section", stages: blankStages },
  }],
  consentedAppWideJourney: {
    startDate: "2025-01-01", endDate: "2025-01-07",
    sourceLabel: "Replace with consented app usage export label or omit this section",
    sourceUpdatedAt: "2025-01-08T09:00:00Z", reviewedAt: "2025-01-08T10:00:00Z",
    evidenceRef: "Replace with reviewed deduplication evidence", stages: blankStages,
  },
};

function U() { return <span className="text-muted-foreground italic">Unavailable</span>; }
const fmtN = (v: number | null) => (v === null ? <U /> : num.format(v));
const fmtG = (v: number | null) => (v === null ? <U /> : gbp.format(v));

function groupLabel(g: string) {
  const [level, start, end, win] = JSON.parse(g) as string[];
  return `${level === "ad" ? "Ad level" : "Campaign level"} · ${start} to ${end} · ${win}`;
}

export default function AdsDashboard() {
  const queryClient = useQueryClient();
  const [draftKey, setDraftKey] = useState(() => sessionStorage.getItem(KEY_STORAGE) ?? "");
  const [activeKey, setActiveKey] = useState(() => sessionStorage.getItem(KEY_STORAGE) ?? "");
  const [report, setReport] = useState<ReturnType<typeof parseAdDashboardReport> | null>(null);
  const rows = report?.snapshots;
  const [reviewed, setReviewed] = useState(false);
  const [importError, setImportError] = useState("");
  const [sort, setSort] = useState<AdSort>("paid");
  const [group, setGroup] = useState("");
  const [authScope, setAuthScope] = useState(() => crypto.randomUUID());
  const epoch = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const diag = useGetOpenaiMeasurementDiagnostic({
    query: { enabled: !!activeKey.trim(), queryKey: [...getGetOpenaiMeasurementDiagnosticQueryKey(), "ads", authScope],
      refetchInterval: 60000, retry: false, staleTime: 0, refetchOnMount: "always" },
    request: { headers: adminKeyHeader(activeKey) },
  });
  const unlocked = !!activeKey.trim() && diag.isSuccess && !!diag.data && !diag.isError;
  const access = useRef(unlocked); access.current = unlocked;
  useEffect(() => () => { epoch.current++; }, []);

  const clearReport = () => {
    epoch.current++;
    setReport(null); setGroup(""); setReviewed(false); setImportError("");
  };

  useEffect(() => {
    if (diag.isError) clearReport();
  }, [diag.isError]);

  const lock = () => {
    sessionStorage.removeItem(KEY_STORAGE);
    void queryClient.cancelQueries({ queryKey: getGetOpenaiMeasurementDiagnosticQueryKey() });
    setActiveKey(""); setDraftKey("");
    clearReport();
    queryClient.removeQueries({ queryKey: getGetOpenaiMeasurementDiagnosticQueryKey() });
  };

  const unlock = (e: FormEvent) => {
    e.preventDefault();
    const k = draftKey.trim();
    if (!k) return;
    clearReport(); setAuthScope(crypto.randomUUID());
    queryClient.removeQueries({ queryKey: getGetOpenaiMeasurementDiagnosticQueryKey() });
    sessionStorage.setItem(KEY_STORAGE, k);
    setActiveKey(k);
  };

  const onFile = async (file: File | undefined) => {
    setImportError("");
    if (!file) return;
    if (!unlocked) { setImportError("Unlock before importing."); return; }
    if (file.size > 1_000_000) { setImportError("Report exceeds 1 MB"); return; }
    const ticket = epoch.current;
    try {
      const parsed = parseAdDashboardReport(await file.text(), reviewed);
      if (ticket !== epoch.current || !access.current) return;
      setReport(parsed);
      const groups = Array.from(new Set(parsed.snapshots.map(comparisonGroup)));
      setGroup(groups[0] ?? ""); setSort("paid"); setReviewed(false);
    } catch (err) {
      if (ticket !== epoch.current || !access.current) return;
      setImportError(err instanceof Error ? err.message : "Invalid aggregate report");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const downloadTemplate = () => {
    const blob = new Blob([JSON.stringify(TEMPLATE, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "summitready-ads-report-template.json"; a.click();
    URL.revokeObjectURL(url);
  };

  const groups = useMemo(() => (rows ? Array.from(new Set(rows.map(comparisonGroup))) : []), [rows]);
  const now = Date.now();
  const sorted = rows && group ? sortAdReports(rows, sort, group, now) : [];

  const authError = diag.isError
    ? (() => {
        const status = (diag.error as { status?: number } | null)?.status;
        if (status === 401 || status === 403) return "The server rejected this admin key. Ads stays locked.";
        if (status === 503 || status === 500) return "Admin access is not configured on the server. Ads stays locked.";
        return "Could not confirm trusted-admin access. Ads stays locked.";
      })()
    : "";

  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <ArtworkAdminHeader
        activeSection="ads"
        actions={unlocked ? (
          <button type="button" onClick={lock} data-testid="button-lock-ads"
            className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary">
            <Lock className="h-4 w-4" aria-hidden="true" /> Lock
          </button>
        ) : null}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {unlocked && <p className="text-sm text-muted-foreground">
          Snapshots are owner-reviewed aggregate claims, not live feeds or independently validated totals.
          Paid evidence must count genuine first charges only: no access activations, trials, test purchases,
          restores, renewals or complimentary reviewer access.
          First gross paid subscriptions are not net revenue after refunds. Never upload customer records or credentials.
        </p>}
        <section>
          <h2 className="text-2xl font-semibold tracking-tight">Ads evidence</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Reviewed aggregate snapshots from Reddit, ChatGPT and Google Ads. Nothing is fetched from ad platforms, nothing is stored,
            and missing attribution is shown as Unavailable rather than zero.
          </p>
        </section>

        {!unlocked ? (
          <section className="max-w-md rounded-lg border border-border bg-card p-5" aria-labelledby="ads-lock-title">
            <h3 id="ads-lock-title" className="flex items-center gap-2 font-semibold"><Lock className="h-4 w-4 text-primary" aria-hidden="true" /> Owner access required</h3>
            <p className="mt-1 text-sm text-muted-foreground">The server must confirm trusted-admin access before any report can be imported or shown.</p>
            <form onSubmit={unlock} className="mt-4 space-y-3">
              <label htmlFor="ads-admin-key" className="block text-sm font-medium">Admin API key</label>
              <input id="ads-admin-key" type="password" autoComplete="off" value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)} data-testid="input-admin-key"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
              <button type="submit" disabled={!draftKey.trim() || diag.isFetching} data-testid="button-unlock-ads"
                className="w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
                {diag.isFetching ? "Checking with server..." : "Unlock"}
              </button>
            </form>
            {authError ? (
              <p role="alert" className="mt-3 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm" data-testid="status-auth-error">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />{authError}
                {activeKey ? <button type="button" onClick={lock} className="ml-auto shrink-0 underline">Clear key</button> : null}
              </p>
            ) : null}
          </section>
        ) : (
          <>
            <section className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
              <div className="rounded-lg border border-border bg-card p-5">
                <h3 className="font-semibold">Import reviewed report</h3>
                <p className="mt-1 text-sm text-muted-foreground">Strict version 1 JSON, up to 1 MB. Importing replaces the current report. Session only; it disappears on Lock or reload.</p>
                <label className="mt-4 flex items-start gap-2 text-sm">
                  <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} data-testid="checkbox-reviewed" className="mt-0.5 accent-[hsl(var(--primary))]" />
                  I have reviewed this aggregate report. It has no customer data, links or credentials.
                </label>
                <div className="mt-4 flex flex-wrap gap-2">
                  <label className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium ${reviewed ? "cursor-pointer bg-primary text-primary-foreground" : "cursor-not-allowed bg-secondary text-muted-foreground"}`}>
                    <FileUp className="h-4 w-4" aria-hidden="true" /> Choose JSON report
                    <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" disabled={!reviewed}
                      aria-label="Choose reviewed aggregate JSON report" data-testid="input-report-file"
                      onChange={(e) => onFile(e.target.files?.[0])} />
                  </label>
                  <button type="button" onClick={downloadTemplate} data-testid="button-download-template"
                    className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-secondary">
                    <Download className="h-4 w-4" aria-hidden="true" /> Download blank template
                  </button>
                  {report ? <button type="button" onClick={clearReport} className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground" data-testid="button-clear-report">Clear report</button> : null}
                </div>
                {importError ? <p role="alert" className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm" data-testid="status-import-error">Import rejected: {importError}</p> : null}
              </div>
              <div className="rounded-lg border border-border bg-card p-5 text-sm">
                <h3 className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" /> Access confirmed</h3>
                <p className="mt-1 text-muted-foreground">The server accepted this key for the trusted-admin diagnostic (rechecked every minute). This confirms access only. It does not mean native measurement or attribution is ready.</p>
                <p className="mt-3 text-muted-foreground">Paid figures mean first gross paid subscriptions, never net revenue. Template downloads contain only nulls and placeholders.</p>
              </div>
            </section>

            <FirstPartyReportPanel key={authScope} activeKey={activeKey} onUnauthorized={lock} />

            {report && (
              <section className="rounded-lg border border-border bg-card p-5" aria-labelledby="app-wide-journey">
                <h3 id="app-wide-journey" className="font-semibold">Consented app-wide journey</h3>
                <p className="text-sm text-muted-foreground">Not attributed to ads. Downloads and verified first payments are shown separately in the ad snapshots when evidenced.</p>
                {report.consentedAppWideJourney ? (
                  <>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {report.consentedAppWideJourney.startDate} to {report.consentedAppWideJourney.endDate} · {report.consentedAppWideJourney.sourceLabel} · {report.consentedAppWideJourney.evidenceRef}
                      {" · Updated "}{dt.format(new Date(report.consentedAppWideJourney.sourceUpdatedAt))}
                      {" · reviewed "}{dt.format(new Date(report.consentedAppWideJourney.reviewedAt))}
                    </p>
                    <AdsJourneyStages journey={report.consentedAppWideJourney} includeFirstOpens />
                  </>
                ) : <p className="mt-2 text-sm">App-wide observations: <U /></p>}
              </section>
            )}
            {!report ? (
              <section className="rounded-lg border border-dashed border-border p-10 text-center" data-testid="status-empty">
                <p className="font-medium">No report loaded</p>
                <p className="mt-1 text-sm text-muted-foreground">Import a reviewed aggregate snapshot to compare campaigns or ads. No example figures are shown.</p>
              </section>
            ) : !rows?.length ? (
              <p className="text-sm">Ad-attributed snapshots: <U /></p>
            ) : (
              <section className="space-y-4" aria-labelledby="ads-compare-title">
                <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                  <div>
                    <h3 id="ads-compare-title" className="font-semibold">Comparison</h3>
                    <p className="text-xs text-muted-foreground" data-testid="text-report-name">{rows.length} ad snapshots · {groups.length} comparison group{groups.length === 1 ? "" : "s"}</p>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <label className="text-xs text-muted-foreground">Comparison group (same level, period and attribution window)
                      <select value={group} onChange={(e) => setGroup(e.target.value)} data-testid="select-group"
                        className="mt-1 block w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground">
                        {groups.map((g) => <option key={g} value={g}>{groupLabel(g)}</option>)}
                      </select>
                    </label>
                    <label className="text-xs text-muted-foreground">Sort by
                      <select value={sort} onChange={(e) => setSort(e.target.value as AdSort)} data-testid="select-sort"
                        className="mt-1 block w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground">
                        {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </label>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">Ad snapshots are never summed across campaign and ad levels. Unavailable values sort last. {sort !== "paid" ? "This sort ranks click or install cost, not paying outcomes." : "Paid cost ranking requires verified first charges, known spend, complete coverage and a source update reviewed after the reporting delay."}</p>

                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full min-w-[1000px] text-sm">
                    <thead className="bg-secondary/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-3 py-2">#</th>
                        <th scope="col" className="px-3 py-2">Platform / entity</th>
                        <th scope="col" className="px-3 py-2 text-right">Spend</th>
                        <th scope="col" className="px-3 py-2 text-right">Clicks</th>
                        <th scope="col" className="px-3 py-2 text-right">CPC</th>
                        <th scope="col" className="px-3 py-2 text-right">Reported downloads / installs</th>
                        <th scope="col" className="px-3 py-2 text-right">CPI</th>
                        <th scope="col" className="px-3 py-2 text-right">First opens</th>
                        <th scope="col" className="px-3 py-2 text-right">First paid (gross)</th>
                        <th scope="col" className="px-3 py-2 text-right">Cost / paying</th>
                        <th scope="col" className="px-3 py-2">Evidence and source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sorted.map((s, i) => {
                        const m = adMetrics(s, now);
                        const rankValue = sort === "paid" ? m.costPerPayingSubscriber : m[sort];
                        return (
                          <tr key={s.id} className="border-t border-border align-top" data-testid={`row-ad-${s.id}`}>
                            <td className="px-3 py-2 font-mono text-xs text-muted-foreground" data-testid={`rank-${s.id}`}>{rankValue === null ? "—" : i + 1}</td>
                            <td className="px-3 py-2">
                              <div className="text-xs text-primary">{PLATFORM[s.platform]}</div>
                              <div className="font-medium">{s.level === "ad" ? s.adName : s.campaignName}</div>
                              {s.level === "ad" ? <div className="text-xs text-muted-foreground">in {s.campaignName}</div> : null}
                              <details className="mt-2 text-xs">
                                <summary className="cursor-pointer text-primary" data-testid={`toggle-journey-${s.id}`}>Ad-attributed journey</summary>
                                {s.attributedJourney && <p className="mt-2">Evidence: {s.attributedJourney.evidenceRef}</p>}
                                <AdsJourneyStages journey={s.attributedJourney} />
                              </details>
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtG(s.spendGBP)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtN(s.clicks)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtG(m.clickCost)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtN(s.reportedInstalls)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtG(m.installCost)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtN(s.firstOpens)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtN(s.verifiedFirstPayingSubscribers)}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtG(m.costPerPayingSubscriber)}</td>
                            <td className="px-3 py-2 text-xs">
                              <div>{EVIDENCE[s.paidEvidence]}{s.evidenceRef ? ` · ${s.evidenceRef}` : ""}</div>
                              <div className="text-muted-foreground">{s.sourceLabel} · coverage {s.coverage} · delay {s.reportingDelayHours === null ? "unavailable" : `${s.reportingDelayHours}h`}</div>
                              <div className="text-muted-foreground">Updated {dt.format(new Date(s.sourceUpdatedAt))} · reviewed {dt.format(new Date(s.reviewedAt))}</div>
                              {m.paidRankable ? (
                                <div className="mt-1 text-primary">Eligible for paid cost ranking</div>
                              ) : (
                                <ul className="mt-1 list-disc pl-4 text-amber-400" aria-label="Not paid-rankable because">
                                  {m.reasons.map((r) => <li key={r}>{r}</li>)}
                                </ul>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
