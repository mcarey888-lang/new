#!/usr/bin/env node
// Owner-local operator action. Never executed by the app, build or this review.
// Uses the existing ADMIN_API_KEY; never prints or requests a credential.
import { randomBytes } from "node:crypto";
const args = process.argv.slice(2);
const get = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
const device = get("--device"), build = get("--build"), minutes = Number(get("--minutes") ?? "30");
const partners = (get("--partners") ?? "").split(",");
const endpoint = get("--endpoint");
if (!device || !/^[a-f0-9]{64}$/.test(device) || !build || !/^\d{1,9}$/.test(build) ||
    !Number.isInteger(minutes) || minutes < 1 || minutes > 60 ||
    !partners.length || new Set(partners).size !== partners.length ||
    partners.some(p => p !== "openai" && p !== "reddit") || !endpoint)
  throw new Error("Provide --device commitment, --build exactCode, --partners openai,reddit, --minutes 1..60 and --endpoint approved HTTPS origin");
const origin = new URL(endpoint);
if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== "/" ||
    origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "127.0.0.1"))
  throw new Error("Use a reviewed HTTPS origin, without path, credentials or query");
const body = { id: randomBytes(16).toString("hex"), device, build, minutes, partners };
if (!args.includes("--approve")) {
  process.stdout.write("Dry run only: scope valid. No credential read or request made. Add --approve only after verifying the owner/device commitment and target service.\n");
} else {
  const credential = process.env.ADMIN_API_KEY;
  if (!credential) throw new Error("Existing owner-local administrator credential is unavailable");
  const response = await fetch(new URL("/api/admin/controlled-measurement/trial", origin), {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
    headers: { "Content-Type": "application/json", "x-vx-admin-key": credential },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Trial approval unavailable (HTTP ${response.status})`);
  const value = await response.json();
  if (value.status !== "approved") throw new Error("Trial not approved; an existing trial may still be active");
  process.stdout.write(JSON.stringify({ status: value.status, run: value.run, expiresAt: value.expiresAt }) + "\n");
}
