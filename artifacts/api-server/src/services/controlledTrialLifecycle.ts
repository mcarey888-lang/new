import { createHash } from "node:crypto";
import type { Trial } from "./controlledMeasurementTrial";

export const CONTROLLED_TRIAL_ROW = "user_srControlledAndroidTrialV2";
export const MAX_RETIRED_TRIALS = 4096;
export type ControlledTrialBox = { trial?: Trial; retiredRuns?: string[] };
export const trialRunCommitment = (id: string) =>
  createHash("sha256").update(`summitready:retired-trial-v1:${id}`).digest("hex");
export const trialOwnerCommitment = (owner: string) => createHash("sha256").update(owner).digest("hex");

/** Retain only a domain-separated random-run commitment, never device, account,
 * SDK ID, consent, event or receipt details. Never evict replay tombstones.
 * At capacity, new enrollment fails closed rather than discarding protection.
 */
export function retireControlledTrial(box: ControlledTrialBox): boolean {
  const trial = box.trial;
  if (!trial) return false;
  if (!/^[a-f0-9]{32}$/.test(trial.id)) throw new Error("Invalid controlled trial state");
  box.retiredRuns ??= [];
  const key = trialRunCommitment(trial.id);
  if (!box.retiredRuns.includes(key)) box.retiredRuns.push(key);
  delete box.trial;
  return true;
}

export function cleanupControlledTrial(box: ControlledTrialBox, now: number): boolean {
  const t = box.trial;
  if (!t) return false;
  // Corrupt timing fails closed, but an ordinary server clock rollback does not
  // erase a valid active trial or make its native one-shot marker reusable.
  if (t.revoked || !Number.isSafeInteger(t.expiresAt) || t.expiresAt <= 0 ||
      !Number.isSafeInteger(t.issuedAt) || t.issuedAt <= 0 ||
      t.expiresAt <= t.issuedAt || t.expiresAt - t.issuedAt > 3600_000 ||
      now >= t.expiresAt) return retireControlledTrial(box);
  return false;
}

export function eraseControlledTrialOwner(box: ControlledTrialBox, owner: string): boolean {
  return box.trial?.owner === trialOwnerCommitment(owner) && retireControlledTrial(box);
}
