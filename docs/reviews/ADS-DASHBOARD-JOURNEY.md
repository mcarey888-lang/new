# Private Ads dashboard report format

Only the existing admin `/ads` view reads these files. Reports are manually reviewed aggregate JSON, held in page memory, not uploaded or fetched from providers. The existing admin access check is unchanged. Do not include customer IDs or records, links, credentials, or event payloads.

## Compare cost per first paying subscriber

Only compare like-for-like periods, attribution windows and hierarchy levels. Verified first-charge counts must exclude access activations, trials, test or sandbox purchases, restores, renewals and complimentary access (including reviewer access). A delayed trial conversion counts only if its first genuine charge is supported by the aggregate evidence. Gross first payments are not a net-after-refund metric.

Ranking is ascending `spendGBP / verifiedFirstPayingSubscribers`. Verified zero is shown as zero, not a cost rank; absent spend or payer evidence is unavailable. Complete evidence and coverage are required. Settlement starts at UTC midnight following the inclusive `endDate` plus `reportingDelayHours`. The **source snapshot** must have been updated at or after that threshold, and `reviewedAt` must be at or after that update. Re-importing an early snapshot later or changing only its review time is not a source refresh. These timestamps and evidence are owner attestations, not independently verified feeds.

## Optional journey observations

Existing version 1 snapshots load unchanged. The existing `reportedInstalls` column displays the source's reported downloads/installs as supplied; it is not a first-open count. Keep the source definition in the report's source label. Ad first opens and verified first payments remain in their existing fields.

- A snapshot can include `attributedJourney: { evidenceRef, stages }` only for stages actually tied to that row’s campaign/ad, period and attribution window.
- The report can separately include `consentedAppWideJourney: { startDate, endDate, sourceLabel, sourceUpdatedAt, reviewedAt, evidenceRef, stages }`. This is consented app usage, not advertising attribution. It can be viewed without ad rows (`snapshots: []`). There are no app-wide download or verified payment totals in this usage block.
- Each optional stage is omitted or `null` when unavailable. Otherwise supply `{ "count": 0, "unit": "distinct_accounts" }` or use `"distinct_installations"`, as appropriate, with an actual deduplicated count and aggregate evidence reference. Zero is an observed zero, not a placeholder. Do not use repeated event counts. The UI does not independently deduplicate or validate the publisher’s evidence.
- The dashboard’s blank JSON template lists the accepted stage keys. Use `onboardingStep1`–`onboardingStep6` for the six-screen tour. `onboardingTourCompleted` is distinct from `legacyModeSelectionCompleted`; never infer one from the other. Onboarding can precede sign-in. New registrations and returning sign-ins are distinct observations.
- The dashboard does not combine app-wide and attributed results, infer an ordered user funnel, or derive drop-off percentages across these independent counts.
