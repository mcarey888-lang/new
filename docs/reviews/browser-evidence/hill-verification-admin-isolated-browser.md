# Isolated Hill Verification Admin browser evidence

- **Target:** `http://127.0.0.1:5197/admin/hill-verification` only; same-origin API calls stayed on this host.
- **Isolation:** Synthetic fixture reported `synthetic: true`. No main preview, production, real accounts, external providers, workflows, source, or dependency settings were touched. The local server was left running.
- **Browser:** Real Playwright browser, UTC. Initial `sessionStorage` was cleared. Optional analytics was declined.
- **Fixture controls:** `POST /__review/control` accepted normal, rotated, and missing modes with HTTP 200; each control reset counters. `/__review/state` was used for synthetic-state checks.
- **Credential header found from UI traffic:** `x-vx-admin-key-b64` (the value was not logged); valid direct requests used base64 of the provided synthetic key.

## Results

### UI access and same-tab navigation

- Initial locked screen had an empty key field. Submitting `invalid-review-key` showed **“Invalid administrator key.”** and did not unlock.
- A direct `GET /api/admin/hill-verification/sessions` with only `Authorization: Bearer synthetic-member` returned **401** (`Unauthorized — valid admin key required`); state remained reads/writes/providers/upstream = **0/0/0/0**.
- Entering synthetic alpha unlocked the actual Hill Verification Admin UI and displayed **Synthetic Review Hill**.
- Navigated in the same tab to `/admin/mountain-verification`; the Mountain Verification Lab rendered. “Load / Refresh” displayed a stored-results row. Captured actual UI request to `/api/mountain-verification-results` returned **200** and used header `x-vx-admin-key-b64`.

### Hill review UI issue

- The session row expanded, but the rendered UI exposed no Approve or Reject buttons. A read-only DOM inventory found only Refresh, All sessions, GPS tracked, Manual, and Privacy choices buttons.
- The row was labelled **Rejected** and its detail said it was excluded from verification. However, the authenticated sessions response for ID 7 reported `pending: 1`, `adminApproved: false`, and `usedForVerification: false`. This is a visible UI/backend state mismatch.
- The approve/reject UI workflow therefore could not be exercised, and `fixture.approved` could not be confirmed through the UI. The API routes themselves were tested below; approve and reject each returned 200, and the final state after approve followed by reject was `approved: false`.

### Protected API matrix

Operations in each group, in order:

1. `GET /api/admin/hill-verification/sessions`
2. `GET /api/admin/hill-verification/stats`
3. `GET /api/admin/hill-verification/hills`
4. `POST /api/admin/hill-verification/approve/7`
5. `POST /api/admin/hill-verification/reject/7`
6. `GET /api/mountain-verification-results`
7. `POST /api/mountain-verification-test` with `{"mountainName":"Synthetic Review Peak"}`
8. `POST /api/mountain-verification-test/batch`

| Group | Result for each of the eight operations | State immediately after group |
|---|---|---|
| No auth headers, normal mode | 401 | reads/writes/providers/upstream = 0/0/0/0; `synthetic:true` |
| Wrong-key attempt, normal mode | 401 | 0/0/0/0; `synthetic:true` |
| `Authorization: Bearer synthetic-member`, normal mode | 401 | 0/0/0/0; `synthetic:true` |
| Alpha after rotated mode | 401 | 0/0/0/0; `synthetic:true` |
| Alpha while missing mode | 503 | 0/0/0/0; `synthetic:true` |
| Beta while missing mode | 503 | 0/0/0/0; `synthetic:true` |

**Header caveat:** The first matrix attempts for wrong key, rotated alpha, and missing-mode alpha/beta used the guessed header `x-admin-key`; those outcomes do not independently verify a wrong credential under the application's actual admin header. The invalid-key UI test, stale-alpha UI refresh after rotation, and both missing-mode UI unlock attempts provide the separate UI checks. The correctly formatted valid-key checks below used the actual observed `x-vx-admin-key-b64` header.

- With no headers, the case (`Sessions`), trailing-slash (`sessions/`), nested (`sessions/nested`), and encoded (`%73essions`) route variants each returned **401**; counters remained **0/0/0/0**.
- With correctly formatted alpha in `x-vx-admin-key-b64`, all seven non-batch operations above returned **200**. The immediate state was reads/writes/providers/upstream = **5/2/3/7**, `approved:false`, `synthetic:true`.
- The valid batch request was deliberately last among valid protected operations. With correctly formatted beta under rotated mode, `POST /api/mountain-verification-test/batch` returned **200**, `{"status":"started","mountains":["Musbury Tor","Peel Tower","Mam Tor","Pen y Ghent","Snowdon","Ben Nevis"]}`. Immediate state was reads/writes/providers/upstream = **3/0/3/4**, `approved:false`, `synthetic:true`.

### Rotation and missing configuration UI checks

- With the Hill admin page open and alpha active, switched fixture to rotated mode (200; counters reset) and clicked Refresh. The stale credential request received **401** (browser log showed two 401 resource errors); the page relocked with **“Administrator access must be verified again.”**, and the Synthetic Review Hill table disappeared. `sessionStorage` then had length 0 and no `summit_admin_auth`; counters were **0/0/0/0**.
- Under missing mode, attempts to unlock with both alpha and beta left the UI locked with **“Administrator access is not configured on the server.”** Browser logs showed 503 Service Unavailable; session authorization remained absent and counters stayed **0/0/0/0**. The eight-operation API matrix also returned 503 for both keys.
- Switching to rotated mode and submitting beta unlocked the Hill Verification Admin UI, confirming the rotated key works.

## Issues and verification gaps

1. **Failure:** The Hill Verification Admin interface shows a Rejected state for session ID 7 while the authenticated API returns it as pending, and there are no approve/reject UI controls. This prevents the requested UI decision workflow and UI-level `fixture.approved` confirmation.
2. The actual header format was discovered after an initial set of guessed-header attempts. The no-header, ordinary-member Bearer, and path-variant results were verified as stated; see the caveat above for the guessed-header groups.
3. The mountain stored-results UI row was sparse (blank fields/dashes) despite a 200 response; this did not block route access verification.
4. Input autocomplete advisory appeared in browser logs; it did not block testing.

## Screenshot evidence

- `m29he2` / `8m72m2`: unlocked Hill Verification Admin table, Synthetic Review Hill.
- `si7ii8`: stale-alpha refresh relocked the UI and removed the table.
- `uelhi8` / `zvi10g`: missing-configuration denial screen.
- `r9qttu`: final beta-unlocked admin panel after the batch request.

## Follow-up: corrected synthetic fixture and complete review decisions

The fixture was corrected/restarted on the **same isolated** `http://127.0.0.1:5197` origin. This resolves the original apparent UI/backend status mismatch: production schema semantics are nullable `adminApproved`, where **`null` means pending** and **`false` means rejected**. The earlier synthetic fixture had supplied only one already-rejected row, so the initial “Rejected” label was not an app-rendering defect. Those original observations above are preserved as the initial fixture state.

- Posted `{mode:"normal", resetDecisions:true}` to `/__review/control`, cleared this tab’s sessionStorage, reloaded the Hill route, and authenticated using synthetic alpha.
- The corrected fixture displayed two pending rows: ID 7 **Synthetic Review Hill** and ID 8 **Synthetic Reject Hill**.
- Expanded ID 7 and clicked **Approve & use for verification**. UI showed Approved, “Used for verification,” and the confirmation that the session contributes to hill elevation verification. `/__review/state` confirmed `decisions[7] === true`.
- Expanded ID 8 and clicked **Reject**. UI showed Rejected and the exclusion notice. `/__review/state` then confirmed `decisions[7] === true`, `decisions[8] === false`, `approved: true`, `synthetic: true` (screenshot `2h2cou`).

## Follow-up: correct-header denied requests and path normalization

The actual admin header is `x-vx-admin-key-b64`; synthetic keys are base64-encoded for that header. Using this correct header, the remaining eight-operation denial groups were run with a counter-resetting control call before each group:

- Wrong key, normal mode: all eight endpoints returned **401**; reads/writes/providers/upstream = **0/0/0/0**.
- Revoked alpha, rotated mode: all eight returned **401**; counters **0/0/0/0**.
- Alpha, missing mode: all eight returned **503**; counters **0/0/0/0**.
- Beta, missing mode: all eight returned **503**; counters **0/0/0/0**.

For **each of the eight operations**, tested four forms: uppercase namespace, trailing slash, repeated slash after `/api/`, and encoded first namespace letter. Tested both absent admin header and a wrong credential in the correct `x-vx-admin-key-b64` header. Both denied groups were **32/32 HTTP 401**, with no non-401 results; each group’s reads/writes/providers/upstream remained **0/0/0/0**.

An isolated request to `/api/__review-no-such-route` returned **404**, `application/json; charset=utf-8`, body `{"error":"No synthetic API route"}` (not compiled landing HTML). The immediately-read state was reads/writes/providers/upstream **0/0/0/1**, `approved:true`, decisions `7:true`/`8:false`, `synthetic:true`; the nonzero upstream counter was observed and is not characterized as zero.

No valid batch was rerun in this follow-up. The earlier successful valid batch result remains the original recorded result. No source, workflows, providers, production, or real accounts were touched.

### Follow-up screenshots

- `7o7fdp`: corrected fixture with ID 7 pending and the visible Approve & use / Reject UI controls.
- `y4rg56`: ID 7 approved and visibly used for verification.
- `2h2cou`: ID 8 rejected while ID 7 remains approved.
