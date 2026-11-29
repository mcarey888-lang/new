# Internal-only Android screen diagnostics and total failure accounting

Baseline: fecdbfbf74015d6f797c538de50fafb42e49ebba (clean).
Preserves the reviewed diagnostic candidate 4991eece and focused Firebase repair.
Missing explicit screen_view receipt in Android build101 remains unresolved.
This is NOT a demonstrated Firebase delivery fix.

## Demonstrated defects and corrections

1. New technical screen counters/panel were Android-only, not internal-only.
   Both now require the same installed-native Android gate AND two exact
   build-time public selectors:
   - EXPO_PUBLIC_BUILD_VARIANT = measurement-internal
   - EXPO_PUBLIC_SCREEN_DIAGNOSTICS = true
   Missing, false, mismatched, iOS, web and Expo Go paths are disabled.
   Counter mutation is gated at its source, not merely hidden in the UI.
   Disabled snapshots return empty counters.
2. Permission lookup and visit-guard errors previously occurred outside the
   screen function's try/catch after incrementing pending. A source-executed
   before-case reproduces pending=1 after rejected permission lookup.
   The corrected operation owns exactly one terminal outcome: blocked, failed,
   or SDK resolved. An early failure is classified as eligibility; setup and
   dispatch remain separate. Pending is retained only while awaited work has
   actually not settled. No arbitrary timeout pretends to cancel native work.

The existing early-rejection contract is preserved (including on iOS): early
errors still reject the returned Promise, but no longer leave a false diagnostic
pending count. Later setup/dispatch errors retain the existing bounded failure
handling. No retry, screen event, payload rewrite or consent widening was added.
Terminal transitions are idempotent; concurrent operations cannot decrement
each other's pending entries or finish twice.

## Build configuration and compatibility

Only measurement-internal sets the two enabling selector values. Production,
preview and development explicitly set their own variant plus false. Existing
public client configuration, credentials, versions, distribution, signing
configuration, auto-increment, native package pins and workspace history are
unchanged. These flags are public bundle configuration, not credentials and
not remote authorization/attestation against a modified build.

The existing general Measurement test status panel and local OFF-state checks
remain as before in Android settings. Only the NEW technical Firebase screen
subpanel and its counters are restricted. This does not remove unrelated
settings or change saved privacy choices.

The original four-file native overlay remains unchanged at SHA256:
be50c05f058ea9cb631ce473c3df0eadb387ba7add9c3bec45246457209e30c3
Its check initially failed when selector placement interrupted an old context.
Moving the new env block above autoIncrement restored exact applicability;
git apply --check now passes without changing/applying the overlay.

## Consent and data boundaries

An enabled internal Android build counts local control-flow attempts and blocked
reasons even while usage consent is declined. These counters are NOT usage
events: no names, payloads, account IDs, times or raw errors; no persistence,
network, analytics dispatch or provider SDK initialization from diagnostics.
Normal builds do not accumulate them, even during ordinary consented screen
reporting. Process closure clears them. The snapshot is process-wide, not a
user/cohort count. The Run local checks button only refreshes the snapshot.

Actual Firebase screen calls retain all existing consent, focus, saved-startup,
withdrawal and account-generation checks. No pre-grant replay or new data queue.
SDK invocation/resolution never means upload or GA receipt; already-invoked
requests cannot be recalled.

Advertising source locks and all Google advertising consent values stay false.
No budget/provider settings, databases, subscriptions, app routes, onboarding
concepts or iOS-specific behavior/configuration were changed. No builds, uploads,
deployment, public release, purchases, live events or remote pushes.

## Focused validation

- Three changed files: firebaseVisits, androidScreenPanel and
  internalScreenDiagnostics: 49 passing cases initially.
- An additional preserved-source before-case was added and run separately to
  reproduce the early rejected-permission pending leak.
- Only the affected STORE/AAB profile assertion from measurementDiagnostics was
  run: 1 passed, 15 unrelated cases skipped.
- Combined distinct evidence: 51 passing cases, no test failures. The separately
  run before-case reproduces the old defect; it is not another delivery test.
- Shared declarations and mobile TypeScript passed; git diff --check passed.
- Original native overlay apply check passed after the placement correction.

These are synthetic environment/native/navigation boundaries, React component
tests and source checks. The original SDK receipt tests were not rerun because
the screen payload/transport did not change. There was no physical-device test,
native compilation, actual EAS environment merge or Firebase receipt evidence.

## Review and phone gates

1. Review source/config selectors and the source delta before authorizing a
   replacement internal Android build. Existing build101 lacks this correction.
2. Record actual installed version/code, candidate and original native overlay.
   No version code was selected/reserved and no build was started here.
3. On the approved internal Android build, refresh local checks in Account.
   The technical panel should appear. Ordinary-release Android, iOS and previews
   must not expose or accumulate the new technical diagnostics.
4. Keep advertising and partner sharing OFF. With usage declined, normal app
   use remains available; internal blocked counts may rise but SDK invocations
   must not start from denied work. A new grant must not replay earlier visits.
5. Enable usage only; freshly enter Subscription and return twice, refreshing
   snapshots. Intended pricing screen_name/screen_class: subscription. Account
   navigation also contributes; these are process counts, not unique users.
6. Check focused revisits, redraw/idle/background, saved-consent force-close/
   relaunch, withdrawal including offline and account changes. No purchase or
   cancellation required. Pending can be real during storage/native work, but
   rejected operations must become eligibility/setup/dispatch failures.
7. SDK resolved without linked screen_view receipt remains a failed receipt
   gate, not a passing delivery result. Obtain an approved sanitized native
   trace and correctly linked Android Firebase stream/DebugView observation.
   No provider debug settings were altered by this source-only task.
