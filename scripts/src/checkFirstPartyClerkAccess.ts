/** Existing credential, GET instance metadata only. Never users, keys or headers. */
import { REPORT_CLERK_INSTANCE } from "../../artifacts/api-server/src/services/firstPartyConnections";
async function main() {
  const key = process.env.FIRST_PARTY_CLERK_SECRET_KEY || process.env.CLERK_SECRET_KEY || process.env.CLERK_DEV_SECRET_KEY;
  if (!key) { console.log(JSON.stringify({ credentialPresent: false })); return; }
  try {
    const response = await fetch("https://api.clerk.com/v1/instance", {
      method: "GET", headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000),
    });
    const body = response.ok ? await response.json() as { id?: unknown } : null;
    console.log(JSON.stringify({ checkedAt: new Date().toISOString(), credentialPresent: true,
      status: response.status, expectedProductionInstance: body ? body.id === REPORT_CLERK_INSTANCE : null }));
  } catch { console.log(JSON.stringify({ credentialPresent: true, status: "unavailable", details: "Private error omitted" })); }
}
void main();
