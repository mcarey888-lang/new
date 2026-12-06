# Additional isolated baseline verification

## Source and scope

Started from clean editor `4455b152c4e98cf20dfdf9279d2fbfffb4b637e5`,
whose only difference from functional candidate
`7925206fb2140d427a3ad77246e722594f561242` is Library registrations.
This follow-up changes test tooling/documentation only, not mobile/application
runtime, configuration, dependencies, auth, subscriptions or advertising locks.
Exact final commit/tree and patch are included in the evidence archive.

## Previously skipped checks

| Test identity | Previously skipped | Executed targeted total |
|---|---:|---:|
| accountDeletionDisposableDatabase.test.ts | 6 | 6 |
| openaiMeasurementRetentionDatabase.test.ts | 8 | 8 |
| openaiMeasurementSchema.test.ts | 6 | 9 |
| controlledTrialLifecycle.test.ts | 14 | 21 |
| canonicalActivityIntegration.test.ts | 8 | 8 |
| communityEngagement.integration.test.ts | 7 | 7 |
| privacyDeletionDatabase.test.ts | 1 | 1 |
| reviewAdminBrowserHarness.test.ts | 1 | 1 |

The first four files passed **44/44**, including the **34** previously skipped
checks and ten already-normal checks. The next three passed **16/16** on a
fresh complete application schema. No assertions were weakened or tests skipped.

The existing supervised harness passed its one lifecycle test after seven
additional HTTP assertions: anonymous rejection before fixture reads/writes or
provider/upstream work; fixture credential acceptance; existing static page
availability; missing-key fail-closed; rejection of the old fixture key after
rotation; acceptance of the rotated fixture key. This is **not visual browser
acceptance**, real Clerk sign-in or native acceptance. Its original final
assertion alone is weak; the separate HTTP assertions supply the useful evidence.
No external account or credential is required for those checks.

## Isolation and commands

All receipts are under `generated-artifacts/mountain-legacy/readiness3-*`.
The child test environment is constructed from PATH/HOME/NODE_ENV only, with
fresh synthetic settings added explicitly. No deployment/application secrets
are inherited. Providers/media are mocked only where the SQL fixture requires
that boundary; real application auth is not modified.

For the first four files:

```sh
env -i PATH="$PATH" HOME="$HOME" NODE_ENV=test PRIVACY_DISPOSABLE_DB_TEST=1 \
  pnpm --filter @workspace/api-server exec vitest run \
  src/__tests__/accountDeletionDisposableDatabase.test.ts \
  src/__tests__/openaiMeasurementRetentionDatabase.test.ts \
  src/__tests__/openaiMeasurementSchema.test.ts \
  src/__tests__/controlledTrialLifecycle.test.ts --maxWorkers=1
```

Each suite creates/stops its own private Unix-socket PostgreSQL cluster.
For the other 16:

```sh
node artifacts/api-server/src/qa/runIsolatedBaseline.mjs
```

The runner creates a new private PostgreSQL cluster, disables TCP, verifies its
connection is a Unix socket, generates the complete current Drizzle schema
purely in memory, and applies 138 statements to that **empty disposable database
only**. It does not load drizzle.config, use pushSchema, or inspect/copy any
existing database. Workers reject an unexpected socket and deny external
connections, unrelated Unix sockets and the credential sidecar. Existing fixture
auth adapters remain confined to Vitest. Cleanup stops/removes the cluster.

```sh
node artifacts/api-server/src/qa/runLocalReviewHarness.mjs
node artifacts/api-server/src/qa/runIsolatedBaseline.mjs --full
pnpm run typecheck
```

The full run uses the same disposable schema and network restriction, no global
provider/database/auth mocks, and synthetic loopback-only AI constructor inputs.
Default opt-in flags stay disabled in that run; use the targeted receipts above
for their outcomes. The browser assessment binds only 127.0.0.1, uses fixture-only
authentication, never publishes the harness and explicitly stops it.

## Retained initial failures

- Initial 34-check run: **43 passed, one failed**. The concurrent account-erasure
  fixture mocked community media but omitted the newer Legacy inventory boundary,
  and failed closed on missing private-storage configuration. Added the equivalent
  Legacy inventory mock; no production erasure behavior changed or real storage
  credentials supplied.
- Initial 16-check harness: **eight failed, eight not executed** after the network
  guard rejected PostgreSQL's string-form Unix socket connect call. The guard now
  accepts that exact freshly created socket, not arbitrary sockets/network.
- Initial stripped-environment full run: **1,913 passed, 19 failed, 63 skipped**,
  with 15 failed files. Two Legacy files actually need an application database;
  thirteen other files need AI client constructor inputs even though provider
  operations are mocked. The missing socket and missing constructor inputs were
  deliberate environmental omissions, not established application defects.
  The follow-up full run supplies only isolated SQL and synthetic disabled AI
  inputs. The failed receipt remains in the archive.
- Initial typecheck found an explicit `this` annotation missing in the new
  Node-only network guard; corrected in the guard.

Final full-suite/typecheck counts and baseline comparison are recorded in the
archive's RESULTS and original machine-readable receipts, not inferred by
adding overlapping targeted counts.

### Final full regression result and remaining failures

The isolated full run completed **2,079 passed, three failed, 51 default-skipped**
across 149 files (142 passed, one failed, six entirely skipped). The 51 default
skips are exactly the same cases as the earlier **2,082 passed / 51 skipped**
baseline; all 51 have now been exercised separately as described above.
Workspace typecheck passed across all packages.

All three final failures are in the unrelated
`expeditionAdmin.integration.test.ts`:

1. `previews without writing, imports only drafts, and never exposes drafts publicly`:
   catalogue expected 200, got 503. The test assumes an existing trusted Helvellyn
   record from the separate engine database. That database is deliberately absent;
   the application-schema database does not contain the engine catalogue.
2. `rejects an invalid batch as a whole and does not overwrite an existing expedition`:
   expected 400, got 201. It assumes the first test already imported the fixture,
   but that earlier test stopped before import.
3. `deletes only an unchanged draft`: expected 201, got 400. The preceding
   unexpectedly successful import already created its draft fixture ID.

The first is a missing external fixture dependency; the latter two cascade from
test ordering/state. They are **not established Mountain Legacy runtime
regressions**. No expedition product behavior, expectations, skips, engine data
or real credentials were changed to make the suite green. A future isolated
expedition test would need an explicit synthetic engine catalogue boundary and
independent per-test state. This is outside the current Legacy verification
scope; the retained full receipt is intentionally not reported as passing.

The SQL fixture runner's final 16-check receipt predates extraction of its
unchanged network restriction into a shared module; the same restriction was
then exercised throughout the final full run. No mobile/runtime change requires
repeating the prior 2,535-pass native run.

## Remaining acceptance and owner action

No new mobile code was introduced, so the prior native unit regression
**2,535 passed** and isolated-render receipts remain applicable; they were not
rerun or represented as new physical acceptance. Prior real private-storage
integration (nine checks) is also distinct from this SQL-only fixture run.

See `DEVICE-ACCEPTANCE.md` for exact client prerequisites and checklist. Minimum
owner path: confirm compatible existing clients; use the current workspace's
development URL/QR, dedicated authorized development accounts and development
API; test Profile → Legacy, Saved hikes vs saved planned routes, multi-peak gain
once, edit/merge/delete, offline termination/relaunch, two-client conflicts,
private photo upload/read/delete, cross-account isolation, native share and
accessibility on iOS and Android. Keep measurement off; do not buy anything.

Still outstanding: actual signed-in sessions, native photos and process recovery,
two physical clients, actual Clerk account-erasure integration, genuine outdoor
GPS/summit qualification and trustworthy route-estimate availability where data
is missing. Do not spoof traces or claim synthetic summit evidence is a field test.
If no compatible client exists, device acceptance genuinely needs separate build
authorization; this work neither changes dependencies nor starts that build.
