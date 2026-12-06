import express,{ Router } from "express";
import { getAuth } from "@clerk/express";
import { z } from "zod/v4";
import { reserveLegacyPhoto, completeLegacyPhoto, legacyPhotoFile, legacyPhotoInventory,
  deleteLegacyPhotoFile, stageLegacyPhotoBytes, LegacyMediaError, LEGACY_PHOTO_BYTES } from "../services/mountainLegacyMedia";
const router = Router();
const idSchema = z.string().uuid();
const inputSchema = z.object({
  photoId: idSchema, sizeBytes: z.number().int().min(1).max(LEGACY_PHOTO_BYTES),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});
// Mounted only after the strict Mountain Legacy owner-authentication middleware.
function owner(req: Parameters<typeof getAuth>[0]) { return getAuth(req).userId!; }
function fail(res: any, error: unknown) {
  const status = error instanceof LegacyMediaError ? error.status : 503;
  return res.status(status).json({ error: error instanceof LegacyMediaError ? error.message :
    "Private media unavailable. Your device copy has not been removed; retry safely." });
}
router.post("/mountain-legacy/photos/upload", async (req, res) => {
  const input = inputSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: "Use a supported image up to 5 MB and a stable photo identity." });
  try { return res.json(await reserveLegacyPhoto(owner(req), input.data)); } catch (error) { return fail(res, error); }
});
router.get("/mountain-legacy/photos", async (req, res) => {
  try { return res.json(await legacyPhotoInventory(owner(req))); } catch (error) { return fail(res,error); }
});
router.put("/mountain-legacy/photos/:photoId/content",express.raw({type:"application/octet-stream",limit:LEGACY_PHOTO_BYTES}),async(req,res)=>{
  const parsed=idSchema.safeParse(req.params.photoId);
  if(!parsed.success) return res.status(404).json({error:"Private upload not found."});
  if(!Buffer.isBuffer(req.body)) return res.status(400).json({error:"Raw photo bytes required."});
  try {return res.json(await stageLegacyPhotoBytes(owner(req),parsed.data,req.body));}
  catch(error){return fail(res,error);}
});
router.post("/mountain-legacy/photos/:photoId/complete", async (req, res) => {
  const parsed = idSchema.safeParse(req.params.photoId);
  if (!parsed.success) return res.status(404).json({ error: "Private photo not found." });
  try { return res.json(await completeLegacyPhoto(owner(req), parsed.data)); } catch (error) { return fail(res,error); }
});
router.get("/mountain-legacy/photos/:photoId", async (req, res) => {
  const parsed = idSchema.safeParse(req.params.photoId);
  if (!parsed.success) return res.status(404).json({ error: "Private photo not found." });
  try {
    const file = await legacyPhotoFile(owner(req), parsed.data);
    res.set({ "Content-Type": "image/webp", "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" });
    file.createReadStream().on("error", () => { if (!res.headersSent) res.status(404).end(); else res.destroy(); }).pipe(res);
    return;
  } catch (error) { fail(res,error); return; }
});
router.delete("/mountain-legacy/photos/:photoId", async (req, res) => {
  const parsed = idSchema.safeParse(req.params.photoId);
  if (!parsed.success) return res.status(404).json({ error: "Private photo not found." });
  try { await deleteLegacyPhotoFile(owner(req), parsed.data); return res.json({ ok: true }); }
  catch (error) { return fail(res,error); }
});
export default router;
