/** Private, per-owner memory photo storage on this device. Never uploaded. */
export const legacyPhotoOwnerSegment = (ownerId: string) => ownerId.replace(/[^a-zA-Z0-9_-]/g, "");

export function legacyPhotoDir(documentDirectory: string, ownerId: string): string {
  const seg = legacyPhotoOwnerSegment(ownerId);
  if (!seg) throw new Error("A valid owner is required for memory photos.");
  return `${documentDirectory}mountain-legacy/${seg}/`;
}

/** Account deletion only (never sign-out). Idempotent: a missing folder is success. */
export async function deleteLegacyPhotosForOwner(ownerId: string): Promise<void> {
  const fs = await import("expo-file-system/legacy");
  if (!fs.documentDirectory) return;
  const dir = legacyPhotoDir(fs.documentDirectory, ownerId);
  await fs.deleteAsync(dir, { idempotent: true });
}
