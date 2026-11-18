import { journeyStages, journeyStagesKeys, type Journey } from "@/lib/adsReporting";

const num = new Intl.NumberFormat("en-GB");

export function AdsJourneyStages({ journey, includeFirstOpens = false }: {
  journey?: Journey;
  includeFirstOpens?: boolean;
}) {
  return (
    <>
      <p className="my-2 text-xs text-muted-foreground">
        Counts are deduplicated within each stage, not across stages. Onboarding can precede sign-in.
        These observations are not a sequential funnel or drop-off rates.
      </p>
      <dl className={`grid gap-x-6 gap-y-2 text-sm ${includeFirstOpens ? "sm:grid-cols-2 lg:grid-cols-3" : "max-w-sm"}`}>
        {journeyStagesKeys().filter(key => includeFirstOpens || key !== "firstOpens").map(key => {
          const stage = journey?.stages[key];
          return (
            <div key={key} className="flex justify-between gap-3 border-b border-border py-1">
              <dt>{journeyStages[key]}</dt>
              <dd className="shrink-0 text-right tabular-nums text-muted-foreground" data-testid={`journey-${key}`}>
                {stage ? `${num.format(stage.count)} ${stage.unit === "distinct_accounts" ? "distinct accounts" : "distinct installs"}`
                  : <em>Unavailable</em>}
              </dd>
            </div>
          );
        })}
      </dl>
    </>
  );
}
