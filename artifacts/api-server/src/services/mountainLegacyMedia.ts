import sharp from "sharp";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { ObjectStorageService, objectStorageClient } from "../lib/objectStorage";

export const LEGACY_PHOTO_BYTES = 5 * 1024 * 1024;
export const LEGACY_OWNER_BYTES = 100 * 1024 * 1024;
export const LEGACY_OWNER_PHOTOS = 200;
/** Includes conflict/merge originals, not only the visible current photo strip. */
export function legacyMediaReferences(payload: unknown): string[] {
  const refs=new Set<string>(),stack=[{value:payload,depth:0}];
  let visited=0;
  while(stack.length) {
    const {value,depth}=stack.pop()!;
    if(!value || typeof value!=="object") continue;
    if(++visited>20000 || depth>20) throw new LegacyMediaError(400,"Photo history is too deeply nested; pending work was preserved.");
    if(Array.isArray(value)) {for(const item of value) stack.push({value:item,depth:depth+1});continue;}
    for(const [key,item] of Object.entries(value)) {
      if(key==="photos") {
        if(!Array.isArray(item) || item.length>20) throw new LegacyMediaError(400,"Invalid private photo references.");
        for(const ref of item) {
          if(typeof ref!=="string" || !/^legacy-photo:[0-9a-f-]{36}$/i.test(ref))
            throw new LegacyMediaError(400,"Back up all device photos before synchronizing this outing.");
          refs.add(ref.slice(13));
        }
      } else stack.push({value:item,depth:depth+1});
    }
  }
  return [...refs];
}
const storage = new ObjectStorageService();
export class LegacyMediaError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function legacyMediaRoot(owner: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(owner)) throw new LegacyMediaError(401, "Valid owner required.");
  return `${storage.getPrivateObjectDir().replace(/\/+$/, "")}/mountain-legacy/${owner}/`;
}
export function legacyMediaLocation(path: string, owner: string) {
  if (!path.startsWith(legacyMediaRoot(owner))) throw new LegacyMediaError(404, "Private photo not found.");
  const [bucket, ...parts] = path.replace(/^\/+/, "").split("/");
  return { bucket, object: parts.join("/") };
}
function fileAt(path: string, owner: string) {
  const location = legacyMediaLocation(path, owner);
  return objectStorageClient.bucket(location.bucket).file(location.object);
}
export async function listOwnedLegacyMedia(owner: string): Promise<string[]> {
  const prefix = legacyMediaLocation(legacyMediaRoot(owner), owner);
  const [files] = await objectStorageClient.bucket(prefix.bucket).getFiles({ prefix: prefix.object });
  return files.map(file => `/${prefix.bucket}/${file.name}`);
}
async function lock(tx: any, owner: string) {
  // Same lock as outing mutations: a photo cannot be linked while being deleted.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`legacy:${owner}`},0))`);
}
export async function reserveLegacyPhoto(owner: string, input: {photoId: string; sizeBytes: number; contentType: string}) {
  const path = `${legacyMediaRoot(owner)}${input.photoId}.webp`;
  await db.transaction(async tx => {
    await lock(tx, owner);
    const existing = await tx.execute(sql`SELECT * FROM mountain_legacy_photos WHERE owner_user_id=${owner} AND photo_id=${input.photoId}`);
    const row = existing.rows[0] as any;
    if (row?.state === "deleting") throw new LegacyMediaError(409, "Photo deletion is pending; retry cleanup.");
    if (row && row.state !== "ready" && (row.size_bytes !== input.sizeBytes || row.content_type !== input.contentType))
      throw new LegacyMediaError(409, "Upload identity changed. Choose a new photo identity.");
    const usage = await tx.execute(sql`SELECT count(*)::int AS count,COALESCE(sum(size_bytes),0)::bigint AS bytes
      FROM mountain_legacy_photos WHERE owner_user_id=${owner}`);
    const count = Number(usage.rows[0]?.count), bytes = Number(usage.rows[0]?.bytes);
    if (!row && (count >= LEGACY_OWNER_PHOTOS || bytes + input.sizeBytes > LEGACY_OWNER_BYTES))
      throw new LegacyMediaError(413, "Private photo quota reached. Delete unused photos before uploading.");
    if (!row) await tx.execute(sql`INSERT INTO mountain_legacy_photos(owner_user_id,photo_id,object_path,size_bytes,content_type)
      VALUES(${owner},${input.photoId},${path},${input.sizeBytes},${input.contentType})`);
    if (row?.state === "ready") throw new LegacyMediaError(409, "This photo is already ready. Complete to retrieve its reference.");
  });
  // Native uploads use the established bounded raw-image API pattern.
  // A general presigned PUT cannot enforce a hard storage byte quota.
  return { photoId: input.photoId, uploadUrl: `/mountain-legacy/photos/${input.photoId}/content` };
}
export async function stageLegacyPhotoBytes(owner:string,photoId:string,bytes:Buffer) {
  if(bytes.length<1 || bytes.length>LEGACY_PHOTO_BYTES) throw new LegacyMediaError(413,"Image exceeds 5 MB.");
  await db.transaction(async tx=>{
    await lock(tx,owner);
    const result=await tx.execute(sql`SELECT * FROM mountain_legacy_photos WHERE owner_user_id=${owner} AND photo_id=${photoId}`);
    const row=result.rows[0] as any;
    if(!row) throw new LegacyMediaError(404,"Private upload not found.");
    if(row.state==="ready") return; // Lost upload/complete response retry.
    if(row.state!=="reserved") throw new LegacyMediaError(409,"Photo deletion is pending.");
    if(row.size_bytes!==bytes.length) throw new LegacyMediaError(413,"Image size differs from its reserved quota.");
    await fileAt(`${row.object_path}.upload`,owner).save(bytes,{resumable:false,contentType:"application/octet-stream",
      metadata:{cacheControl:"private, no-store"}});
  });
  return {ok:true};
}
export async function completeLegacyPhoto(owner: string, photoId: string) {
  return db.transaction(async tx => {
    await lock(tx, owner);
    const result = await tx.execute(sql`SELECT * FROM mountain_legacy_photos WHERE owner_user_id=${owner} AND photo_id=${photoId}`);
    const row = result.rows[0] as any;
    if (!row) throw new LegacyMediaError(404, "Private upload not found.");
    if (row.state === "ready") return { reference: `legacy-photo:${photoId}` };
    if (row.state !== "reserved") throw new LegacyMediaError(409, "Photo is being deleted.");
    const staging = fileAt(`${row.object_path}.upload`, owner);
    const [metadata] = await staging.getMetadata();
    const size = Number(metadata.size);
    if (!Number.isSafeInteger(size) || size < 1 || size > LEGACY_PHOTO_BYTES || size !== row.size_bytes)
      throw new LegacyMediaError(413, "Uploaded photo size does not match the bounded reservation.");
    // Download at most limit+1 even if a signed staging upload races metadata.
    const [bytes] = await staging.download({ start: 0, end: LEGACY_PHOTO_BYTES });
    if (bytes.length !== size) throw new LegacyMediaError(400, "Photo changed during verification. Retry.");
    let sanitized: Buffer;
    try {
      const info = await sharp(bytes, { limitInputPixels: 24_000_000 }).metadata();
      const expected: Record<string,string> = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };
      if (info.format !== expected[row.content_type] || (info.pages ?? 1) > 1) throw new Error("Invalid image");
      // Re-encode strips EXIF/GPS/profile payloads; no raw user bytes served.
      sanitized = await sharp(bytes, { limitInputPixels: 24_000_000 }).rotate()
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    } catch { throw new LegacyMediaError(415, "Photo must decode as a supported single image."); }
    if (sanitized.length > LEGACY_PHOTO_BYTES) throw new LegacyMediaError(413, "Processed photo is too large.");
    const usage = await tx.execute(sql`SELECT COALESCE(sum(size_bytes),0)::bigint AS bytes FROM mountain_legacy_photos WHERE owner_user_id=${owner}`);
    if (Number(usage.rows[0]?.bytes) - row.size_bytes + sanitized.length > LEGACY_OWNER_BYTES)
      throw new LegacyMediaError(413, "Private photo quota reached.");
    await fileAt(row.object_path, owner).save(sanitized, { resumable: false, contentType: "image/webp",
      metadata: { cacheControl: "private, no-store" } });
    await tx.execute(sql`UPDATE mountain_legacy_photos SET state='ready',size_bytes=${sanitized.length},content_type='image/webp'
      WHERE owner_user_id=${owner} AND photo_id=${photoId}`);
    await staging.delete({ ignoreNotFound: true });
    return { reference: `legacy-photo:${photoId}` };
  });
}
export async function legacyPhotoFile(owner: string, photoId: string) {
  const result = await db.execute(sql`SELECT object_path FROM mountain_legacy_photos WHERE owner_user_id=${owner} AND photo_id=${photoId} AND state='ready'`);
  const row = result.rows[0] as any;
  if (!row) throw new LegacyMediaError(404, "Private photo not found.");
  return fileAt(row.object_path, owner);
}
export async function legacyPhotoInventory(owner: string) {
  const result = await db.execute(sql`SELECT p.photo_id AS "photoId",p.size_bytes AS "sizeBytes",p.state,p.created_at AS "createdAt",
    EXISTS(SELECT 1 FROM mountain_legacy_outings o WHERE o.owner_user_id=p.owner_user_id
      AND COALESCE((o.payload->>'deleted')::boolean,false)=false AND o.payload->>'mergedInto' IS NULL
      AND jsonb_path_exists(o.payload,'$.**.photos[*] ? (@ == $reference)',
        jsonb_build_object('reference','legacy-photo:' || p.photo_id))) AS referenced
    FROM mountain_legacy_photos p WHERE p.owner_user_id=${owner} ORDER BY p.created_at,p.photo_id`);
  return { photos: result.rows, usedBytes: result.rows.reduce((sum, row) => sum + Number(row.sizeBytes),0),
    quotaBytes: LEGACY_OWNER_BYTES, maxPhotos: LEGACY_OWNER_PHOTOS, maxPhotoBytes: LEGACY_PHOTO_BYTES };
}
export async function deleteLegacyPhotoFile(owner: string, photoId: string) {
  await db.transaction(async tx => {
    await lock(tx, owner);
    const result = await tx.execute(sql`SELECT * FROM mountain_legacy_photos WHERE owner_user_id=${owner} AND photo_id=${photoId}`);
    const row = result.rows[0] as any;
    if (!row) return; // Idempotent, indistinguishable from another owner's id.
    const refs = await tx.execute(sql`SELECT 1 FROM mountain_legacy_outings WHERE owner_user_id=${owner}
      AND COALESCE((payload->>'deleted')::boolean,false)=false AND payload->>'mergedInto' IS NULL
      AND jsonb_path_exists(payload,'$.**.photos[*] ? (@ == $reference)',
        jsonb_build_object('reference',${`legacy-photo:${photoId}`}::text)) LIMIT 1`);
    if (refs.rows.length) throw new LegacyMediaError(409, "Remove this photo from all active outings before deleting it.");
    await tx.execute(sql`UPDATE mountain_legacy_photos SET state='deleting' WHERE owner_user_id=${owner} AND photo_id=${photoId}`);
    await fileAt(row.object_path, owner).delete({ ignoreNotFound: true });
    await fileAt(`${row.object_path}.upload`, owner).delete({ ignoreNotFound: true });
    await tx.execute(sql`DELETE FROM mountain_legacy_photos WHERE owner_user_id=${owner} AND photo_id=${photoId}`);
  });
}
