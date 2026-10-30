/**
 * Use one existing, configured credential file through Google's SDK. Never
 * inspect/log its contents, create credentials, change IAM, or select production.
 * Default: inspect a temporary edit and discard it. --upload: exact verified
 * existing AAB -> internal only, never send changes for public review.
 */
import { createRequire } from "node:module";
import { createReadStream } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const require = createRequire(resolve("artifacts/api-server/package.json"));
const { GoogleAuth } = require("google-auth-library");
const packageName = "uk.summitready.app";
const expectedVersion = 95;
const expectedSha = "77765c8ea4bad54b1ca88bb04da22d61de9e134d6ae97769a5098d0bc1434632";
const archive = "/tmp/summitready-native-inspection/android-95.aab";
const receiptPath = "/tmp/summitready-native-inspection/android-95-upload.json";
const upload = process.argv.includes("--upload");
const api = "https://androidpublisher.googleapis.com/androidpublisher/v3";
const stable = value => JSON.stringify(value, (_, v) => v && !Array.isArray(v) &&
  typeof v === "object" ? Object.fromEntries(Object.entries(v).sort()) : v);
let client, editId, committed = false;
const receipt = {
  packageName, buildId: "062e4e0e-ca7c-4c49-ac6d-d62a8411cd74",
  source: "70ee31cacf863aa127f1d5667d108f5f0441ae76",
  versionCode: expectedVersion, archiveSha256: expectedSha, track: "internal",
};
async function request(method, suffix, data) {
  const response = await client.request({
    method, url: `${api}/applications/${packageName}${suffix}`, data,
    retry: false, timeout: 120_000,
  });
  return response.data;
}
try {
  // No raw JSON/key/token value is read by this script or emitted to logs.
  const auth = new GoogleAuth({
    keyFilename: resolve("artifacts/summit-ready/google-play-key.json"),
    scopes: ["https://www.googleapis.com/auth/androidpublisher"],
  });
  client = await auth.getClient();
  const edit = await request("POST", "/edits", {});
  editId = edit.id;
  receipt.editId = editId;
  const before = await request("GET", `/edits/${editId}/tracks`);
  const priorTracks = before.tracks ?? [];
  const internal = priorTracks.find(t => t.track === "internal");
  if (!internal) throw new Error("Existing internal track missing; refusing to create or repurpose a track");
  console.log(JSON.stringify({
    credentialSelection: "single existing configured file via GoogleAuth",
    editId, tracks: priorTracks.map(t => ({ track: t.track,
      versions: (t.releases ?? []).flatMap(r => r.versionCodes ?? []) })),
    mode: upload ? "upload exact AAB to internal only" : "inspect temporary edit only",
  }));
  if (upload) {
    const actualSha = createHash("sha256").update(await readFile(archive)).digest("hex");
    if (actualSha !== expectedSha) throw new Error("AAB checksum mismatch");
    const existing = await request("GET", `/edits/${editId}/bundles`);
    let bundle = existing.bundles?.find(b => Number(b.versionCode) === expectedVersion);
    if (!bundle) {
      const response = await client.request({
        method: "POST",
        url: `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${packageName}/edits/${editId}/bundles?uploadType=media`,
        headers: { "Content-Type": "application/octet-stream",
          "Content-Length": String((await stat(archive)).size) },
        data: createReadStream(archive), timeout: 900_000, retry: false,
      });
      bundle = response.data;
    }
    if (Number(bundle?.versionCode) !== expectedVersion ||
        bundle?.sha256?.toLowerCase() !== expectedSha) {
      throw new Error("Google bundle identity/checksum not confirmed");
    }
    receipt.bundleVerified = true;
    // Existing tester lists are never read/changed. Other tracks are untouched.
    await request("PUT", `/edits/${editId}/tracks/internal`, {
      track: "internal",
      releases: [{ name: "SummitReady 1.0.8 (95) privacy device testing",
        versionCodes: [String(expectedVersion)], status: "completed" }],
    });
    const after = await request("GET", `/edits/${editId}/tracks`);
    const untouched = tracks => tracks.filter(t => t.track !== "internal")
      .sort((a, b) => a.track.localeCompare(b.track));
    if (stable(untouched(after.tracks ?? [])) !== stable(untouched(priorTracks))) {
      throw new Error("A non-internal track differs; refusing commit");
    }
    await request("POST", `/edits/${editId}:validate`, {});
    // Do not remove this flag as an automatic fallback. Never send unrelated
    // pending changes for review merely to overcome a store validation failure.
    const commit = await request("POST",
      `/edits/${editId}:commit?changesNotSentForReview=true`, {});
    committed = true;
    Object.assign(receipt, {
      commit, committed: true, nonInternalTracksUnchangedBeforeCommit: true,
      testerConfigurationModified: false, changesNotSentForReview: true,
      testerAvailability: "not independently verified on a device",
    });
    console.log(JSON.stringify(receipt));
  }
} catch (error) {
  const data = error?.response?.data;
  const providerMessage = typeof data?.error?.message === "string"
    ? data.error.message.slice(0, 700) : undefined;
  receipt.error = {
    httpStatus: error?.response?.status,
    providerMessage,
    oauthCode: typeof data?.error === "string" && /^[a-z_]+$/.test(data.error)
      ? data.error : undefined,
    oauthDescription: ["Invalid JWT Signature.", "Invalid grant: account not found",
      "Token has been expired or revoked."].find(message =>
        String(data?.error_description ?? "").includes(message)),
    localMessage: !error?.response && !error?.config
      ? (String(error.message).includes("checksum") ? "Archive checksum check failed"
        : "Credential/client setup or safety check failed; no commit confirmed")
      : undefined,
  };
  console.error(JSON.stringify(receipt.error));
  process.exitCode = 1;
} finally {
  if (editId && !committed) {
    try {
      await request("DELETE", `/edits/${editId}`);
      receipt.temporaryEditDiscarded = true;
    } catch {
      receipt.temporaryEditDiscarded = false;
    }
  }
  await writeFile(receiptPath, JSON.stringify(receipt, null, 2));
}
