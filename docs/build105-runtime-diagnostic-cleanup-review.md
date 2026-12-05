# Private runtime presence extension and cleanup option

## Scope and contract

Based on published source 3aff99cee2d74e511cdd4cc49a17e71c309fd5a8
(publication checkpoint dc09960714c798f3a51edc7ea1862c667e206b98 has the same tree).
Only the existing admin GET diagnostic configuration gains `appsFlyerCredentials`.
The existing OpenAPI configuration object permits additional properties, so no
generated client or public API change is needed.

The four fields are booleans: presence of APPSFLYER_DEV_KEY, APPSFLYER_S2S_KEY,
APPSFLYER_RC_WEBHOOK_AUTH, and receiptAuthorizationMinimumLengthMet.
Presence means a nonempty value; the minimum checks JavaScript string length >=32,
exactly as the existing receipt guard does. Neither boolean asserts a valid
provider credential or a match with RevenueCat. No values, prefixes, lengths,
fingerprints, hashes, request headers or environment dumps are returned.

The unchanged admin guard runs first. Missing configuration fails closed.
The GET performs no provider call, writes or customer-row reads. The existing
database metadata probe and no-store response remain unchanged. Do not call the
separate POST validate-only endpoint for this verification.

After separately authorized publication, use the existing trusted admin client
to GET /api/admin/openai-measurement/diagnostic. Verify its release identity, then
read configuration.appsFlyerCredentials. Do not paste credentials into chat,
URLs or command arguments. This response proves presence only in the instance
answering that request, not provider authentication or every rollout instance.
No publication or production runtime check of this extension is part of review.

## Concrete durable cleanup option: proposed, not provisioned

Use an independently scheduled Replit Scheduled Deployment of this same reviewed
server source, not an API setInterval. Replit documents a command, cron schedule,
time zone and job timeout for scheduled deployments. Confirm that the publishing
UI supports this separate scheduled resource alongside the existing autoscaled
API before provisioning; do not replace the API's deployment type. If it cannot,
the operator must choose a separately approved existing durable scheduler with
secure access to the same built artifact and intended production database.

Proposed configuration:

- Build using the existing API artifact production build, which already emits
  dist/openaiMeasurementCleanup.mjs. No native build, migration or startup DDL.
- Run `pnpm --filter @workspace/api-server run measurement:cleanup`.
- Schedule `0 * * * *` in UTC; job timeout 120 seconds.
- Enable OPENAI_MEASUREMENT_RETENTION_ENABLED=true only for the scheduled job.
  Keep the autoscaled API flag unset to avoid relying on its lifetime.
- Securely bind DATABASE_URL to the same managed production database. Do not copy
  a workspace development connection or infer it from ENGINE_DATABASE_URL.
  Grant no extra privileges without separate review.
- No AppsFlyer/provider/admin credentials are needed for cleanup. All public and
  controlled sending locks remain false; service and webhook remain disabled.

Preflight with metadata must establish both measurement tables' CRUD privileges,
privacy_deletion_jobs SELECT, and the expected table keys/types for the job role.
The existing runner performs the schema/privilege gate and does no migration.
The cleanup compacts expired/revoked controlled payloads and preserves active
trials, erasure fencing and deduplication tombstones. Ordinary attribution
retention remains 90 days. Each run handles up to 100 ordinary records plus the
single controlled row; skipped busy rows wait for a later successful run.
Expiry blocks sending immediately, but physical cleanup has no absolute hourly
guarantee during job failure/locking. Review backlog and frequency before use.

Failure visibility:

- Success prints only `{status:"ok",compacted:<count>}` and exits zero.
- Failure prints only `Measurement retention unavailable` and exits nonzero.
- Missing enable flag prints disabled and exits zero: treat disabled as a
  configuration failure, not successful cleanup.
- Replit documents alerts for failed scheduled runs. Operator must verify alert
  delivery and review run history; flag no successful enabled run for >2 hours.
  Missed-run monitoring is an operator requirement, not implemented here.
- Before enrollment, separately authorize and execute one controlled schedule
  acceptance run, confirm the intended database and log/alert behavior. Synthetic
  diagnostic tests do not verify hosting, scheduling or production cleanup.

Cost: Replit documentation queried 2026-12-05 reports Scheduled Deployments at
$2.00/month base plus $0.60 per million compute units, no scheduler fee.
Additional database/storage or transfer usage may apply; included credits and
actual compute allocation affect the bill. No exact monthly total is established.
Verify the current quote in Publishing before authorizing any paid resource.
References: https://docs.replit.com/billing/deployment-pricing and
https://docs.replit.com/features/publishing/deployment-types .

Rollback: disabling the scheduled job stops physical sweeps but does not authorize
delivery. Preserve expiry checks, account-erasure handling, tables and deduplication
tombstones. Never restore stale trial payloads or clear quarantine to retry.

## Remaining activation gates

Runtime credential booleans, provider receiving/exclusion review, approved
integration/allowance inventory, observed attributed-install procedure and durable
cleanup acceptance must pass before a separately reviewed source activation.
Only then may service, sandbox webhook and short-lived exact owner/device/build
enrollment be separately authorized. This patch changes none of those gates.
