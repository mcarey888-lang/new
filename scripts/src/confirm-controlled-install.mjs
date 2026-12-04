#!/usr/bin/env node
// Owner-local existing-admin action. No credential/SDK identifier is printed.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
const get = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
const endpoint = get("--endpoint");
if (!endpoint || args.includes("--inspect") === args.includes("--confirm"))
  throw new Error("Choose --inspect or --confirm and provide --endpoint reviewed HTTPS origin");
const origin = new URL(endpoint);
if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== "/" ||
    origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "127.0.0.1"))
  throw new Error("Use a reviewed HTTPS origin without path, credentials or query");
const run = get("--run"), build = get("--build"), mediaSource = get("--media-source");
if (args.includes("--confirm") && (!run || !/^[a-f0-9]{32}$/.test(run) ||
    !build || !/^\d{1,9}$/.test(build) || !["openai_int", "reddit_int"].includes(mediaSource) ||
    !args.includes("--sdk-id-stdin") || !args.includes("--install-seen") || !args.includes("--attribution-seen")))
  throw new Error("Confirmation requires exact --run, --build, --media-source, --sdk-id-stdin, --install-seen and --attribution-seen");
if (!args.includes("--execute")) {
  process.stdout.write("Dry run only. No credential or stdin read; no request. --execute requires actual operator observation, not SDK/HTTP success.\n");
} else {
  const credential = process.env.ADMIN_API_KEY;
  if (!credential) throw new Error("Existing owner-local administrator credential unavailable");
  let body;
  if (args.includes("--confirm")) {
    // Feed only the exact SDK install ID actually found in the provider's
    // processed install record. Do not pass it in command-line arguments.
    const uid = readFileSync(0, "utf8").trim();
    if (!/^\d{13}-\d{7,19}$/.test(uid)) throw new Error("Invalid observed install identifier");
    body = JSON.stringify({ run, build, mediaSource, installSeenInAppsFlyer: true,
      attributionSeenInAppsFlyer: true, sdkIdCommitment: createHash("sha256")
        .update(`summitready:controlled-install-v1:${uid}`).digest("hex") });
  }
  const response = await fetch(new URL("/api/admin/controlled-measurement/install", origin), {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(10_000),
    headers: { "Content-Type": "application/json", "x-vx-admin-key": credential }, body,
  });
  if (!response.ok) throw new Error(`Install review unavailable (HTTP ${response.status})`);
  const value = await response.json();
  const result = Object.fromEntries(["status", "run", "build", "sdkIdCommitment", "sendNotBeforeAt",
    "expiresAt", "serverNow", "installConfirmedAt", "installMediaSource"]
    .filter(key => value[key] !== undefined).map(key => [key, value[key]]));
  process.stdout.write(JSON.stringify(result) + "\n");
}
