# Consent-safe usage funnel — 12 November 2026

## Scope and provenance

Original editor baseline: `0e24df6f47d567b511d7c8a56a8a4ed38b356593`.
Its application ancestor is `65c3150db2d8d090984f64b96c8485345e517359`;
the intervening commits register private downloads only. The baseline is
preserved by `review/preserve-measurement-funnel-0e24df6f`. No historical
candidate, original tip or unrelated owner work was replaced.

Build98 (`ba163654-588f-49c2-8d4d-27e55fbd704b`) is the owner's existing,
unchanged Android Internal artifact. Availability on Play is owner-reported.
This source update is NOT in build98 and does not replace it. Continue its
original OFF-state guide; do not expect the new wording/events in that binary.

## Usage funnel, not advertising postbacks

Firebase usage events require the separate usage-analytics choice. Unknown,
declined, still-saving or withdrawn choices drop events. No historical usage
is replayed after opt-in. Work already awaiting native initialization is
invalidated by a withdrawal/regrant. In-flight SDK work cannot be recalled.
Firebase remains unavailable in Expo Go/web and available through the existing
consent-gated path in supported installed builds.

New milestones:

| Event | Exact bounded fields | Meaning / counting limit |
| --- | --- | --- |
| `onboarding_step_viewed` | `step`: welcome, paths, bank, coach, intent, ready | A step became visible; revisits can count again. No replay when consent arrives later. |
| `onboarding_completed` | `step` | Successful continuation from the flow, not authenticated registration. |
| `onboarding_skipped` | `step` | Successful Skip continuation. Failed continuation is not completion. |
| `route_selected` | `surface`: explore, expedition | Explicit selection/open action, not GPS activity or completion. Deselecting an Explore route does not count. |
| `route_viewed` | `surface`: explore, community, expedition | Explore detail expansion, successfully loaded member route, or active expedition route screen. Does not claim all route surfaces are instrumented. |
| `workout_started` | `surface`: training | Existing GPS training-session start action. No invented timer/start event for manual-only strength/cardio sessions. |
| `app_ready` | none | Existing root-services startup milestone, renamed from custom `app_open` to avoid conflation with automatic SDK events. Not a foreground/resume counter. |

No names, emails, route identifiers/names, coordinates, fitness/health values,
workout content or coaching content are included in these milestone payloads.
Fixed step/surface enums are validated and all other caller fields discarded.
Local route keys used for screen deduplication never leave the device.

`sign_up` and `login` remain distinct; email/MFA behavior is unchanged.
Following the independently reproduced social-auth finding, Google uses the
completed sign-in/sign-up resource matching the activated session, captured
before activation can clear it. Apple uses the completed existing-account or
new-account-transfer branch. Neither uses the button/screen as classification.
Unknown/ambiguous Google outcomes omit the usage event without blocking
authentication; failed finalization does not log success. These are
client-observed usage events, not server-verified advertising registrations.

**Onboarding coverage is intentionally incomplete:** the current optional
choice is in **You → Account → Your privacy choices**. Analytics events before
explicit consent (or during an unsettled choice) are dropped, never replayed
or backdated. A new user may therefore finish onboarding and register before
opting in; those steps, registration and sign-in may be absent from analytics.
Do not describe this as a complete new-user funnel or silently infer missing
steps from a later purchase. The six-screen flow is unchanged.

Client purchases
are now `subscription_purchase_completed` and `purchase_completed`, not
`subscription_started`/`purchase`. They describe client actions, not unique
first-paying subscribers, net revenue or attributed acquisitions. Do not sum
these two action events as two customers. A new event name does not repair
historical analytics reports; update downstream report definitions explicitly.
Trials remain `trial_started`.

Store download/install counts, Firebase SDK `first_open`, custom `app_ready`,
new registrations, returning logins and verified first payment are different
metrics with different coverage. Consent opt-outs create intentional gaps.
No Google Ads conversion link/import or automatic partner postback is enabled
by this work. The owner Ads dashboard continues to accept reviewed aggregate
snapshots; it does not infer first-paid counts from client purchase actions.

## Independent advertising choices

The existing ChatGPT/AppsFlyer purpose remains `appsflyer-openai-android-v1`.
The NEW independent Reddit/AppsFlyer purpose is `appsflyer-reddit-android-v1`.
Old direct Reddit, Firebase and direct OpenAI grants do not grant either new
purpose. A ChatGPT grant cannot grant Reddit. New partner choices are
account-scoped; another account sees neither grant. Withdrawal-all persists
denials even offline and on restart. Failed writes fail closed.

Saving the revised UI withdraws the legacy direct-reporting choices. Both new
choices explicitly describe their own partner, common AppsFlyer data boundary
and OFF status. Saving consent does not activate collection. The Reddit choice
is preparation ONLY: it is not wired to an active Reddit SDK delivery path.

The AppsFlyer, direct OpenAI and legacy Reddit source locks remain literal
false. Native purchase connector, provider in-app sharing and advertising-ID
collection remain off. No provider settings or keys were accessed or changed.
No independently controllable live Reddit/ChatGPT postbacks are claimed:
provider-specific sharing, consent/refusal and source attribution still require
a separately reviewed activation design and actual provider/device evidence.

## Native handoff reconciliation and explicit local restriction

Reviewed input: `SummitReady-98-NATIVE-PRIVATE-REVIEW_1794483174384.zip`,
SHA256 `9eb16ba11ef26f0edded09ea80bd12f0add543540770f3ceccb40b67f43fa288`.
All ten before/after hashes were checked against the original source.

Applied source: `.easignore` native-directory exclusions; app.json plugin and
permission entries and iPhone-only `supportsTablet: false`; Android plugin,
backup plugin, iOS autolinking exclusion and vendor Gradle patch. The five
native/config/patch files other than .easignore match the supplied after bytes.
The ignore comment differs only in wording. Existing Expo/package identities
are preserved. App.json's tablet change is explicit, not silently discarded.

Unapplied: mobile dependency declaration, workspace patch registration/build
policy, EAS Node/pnpm pins and resolved native dependency lock entries.
The local Expo skill's Library Compatibility rule says: "ONLY use libraries
from the Expo Go compatible list" and "Do not install additional native
libraries unless they're JS only." Native prebuild/build is also forbidden
in this workspace. This is a local workflow restriction, not proof that
AppsFlyer cannot work in the owner's Play app.

The private delta includes `prepared/native-full-workspace-UNAPPLIED.patch`
and its complete before/after inputs. Unlike the mobile-only handoff lock,
this proposed lock preserves ALL 15 original workspace importers and every
existing package/snapshot/dependency record. It adds only the native record,
its patched snapshot and importer declaration; existing patch hashes remain
unchanged while their encoding follows the supplied pnpm11 form. Workspace
build-script policy/pins are the reviewed build98 choices.

This is a structural reconciliation, NOT a successful frozen install.
The original editor's package manifests, full workspace lock, build policy
and EAS profile remain unchanged. Native dependency installation is absent,
and measurement-internal's existing preflight still refuses a placeholder
build. Applying and frozen-installing the patch needs the allowed owner-local
workflow; do not replace the full-project lock with the mobile-only export.
No native project was generated. No AAB, cloud job or submission was created.

## Later-session first payment

The controller's one-shot quarantine is deliberately unchanged. Available
synthetic JS evidence does not establish erasure, purge/restart or replay
semantics for the installed native SDK's durable queue. Removing quarantine
would weaken withdrawal/account isolation without evidence.

Consequently this is not complete restart/late-purchase attribution: a later
payment may not be emitted after native-start quarantine. Existing server
receipt authenticity, first-genuine-payment classification and committed
reservation-before-external-delivery protections remain unchanged.
At-most-once attempts may lose events; exactly-once delivery is not promised.
Ordinary login, purchases, GPS and offline recording do not depend on tracking.

## Evidence / remaining gates

The private export records exact result revision/tree, before/after bytes,
per-file hashes and actual command receipts. New synthetic tests exercise
real usage/consent modules, the mounted choice UI and pure Android config
transforms; static wiring tests are labelled static, not navigation tests.
No test contacts a provider, accesses a key/customer record or creates a
native project.

Remaining: allowed-workflow native frozen install and merged binary checks;
build98 OFF-state physical tests including real network observation; native
queue/erasure evidence before any restart-coverage correction; independent
partner routing/refusal review; Google Ads attribution configuration review;
known running backend/schema/webhook readiness and controlled eligible
payment validation. Unknown attribution stays unknown. No direct-Play macro
is invented and SDK hints are not independent acquisition proof. No ad
budgets, links, provider switches, live data or deployment changed.
