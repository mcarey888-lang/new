// Local synthetic source checks; never import the mobile app or start a server.
// Run from repository root with: node <path-to-this-file>
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "StartFree.tsx"), "utf8");
const file = ts.createSourceFile("StartFree.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function callback(name, context) {
  let text;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === name) {
      text = node.initializer.getText(file);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.ok(text, `Actual callback ${name} exists`);
  return vm.runInNewContext(`(${text})`, context);
}
let checks = 0;
for (const screen of ["welcome", "goal", "quicklook", "signup", "signin", "verify", "explore"]) {
  const observed = { screen, modal: "plans", returning: true };
  callback("continueFree", {
    screen,
    setModal: value => { observed.modal = value; },
    setScreen: value => { observed.screen = value; },
    setReturning: value => { observed.returning = value; },
    setFlowOrigin: value => { observed.origin = value; },
  })();
  const shouldStart = ["welcome", "goal", "quicklook"].includes(screen);
  assert.equal(observed.modal, null);
  assert.equal(observed.screen, shouldStart ? "signup" : screen);
  assert.equal(observed.returning, !shouldStart);
  if (shouldStart) assert.equal(observed.origin, screen === "goal" ? "goal" : "welcome");
  checks++;
}
for (const [recording, savedSample] of [[false, false], [true, false], [false, true]]) {
  const observed = { recording, savedSample, elapsed: 12 };
  callback("toggleSampleRecording", {
    recording,
    setRecording: value => { observed.recording = value; },
    setSavedSample: value => { observed.savedSample = value; },
    setElapsed: value => { observed.elapsed = value; },
  })();
  assert.equal(observed.recording, !recording);
  assert.equal(observed.savedSample, recording);
  assert.equal(observed.elapsed, recording ? 12 : 0);
  checks++;
}
assert.doesNotMatch(source, /\b(fetch|localStorage|sessionStorage|sendBeacon|geolocation)\b|@clerk|revenuecat/);
assert.match(source, /screen === "explore" && <div className="sr-action-row">.*onClick=\{toggleSampleRecording\}/);
console.log(JSON.stringify({ result: "passed", syntheticStateChecks: checks,
  safetyAssertions: ["no provider/storage/GPS calls", "sample recording primary action in pinned Explore footer"],
  limits: "Source callbacks only; not device, auth, billing or native keyboard evidence." }, null, 2));
