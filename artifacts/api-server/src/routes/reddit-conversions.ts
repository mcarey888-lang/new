import { Router } from "express";
const router = Router();
// Deliberately retired, including the old test forwarding route. No client
// purchase/consent boolean can authorize a provider event. Older binaries keep
// working: the optional best-effort analytics caller catches this rejection.
router.post(["/reddit-conversions", "/reddit-conversions/test"], (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.status(410).json({ error: "Legacy advertising claims retired; measurement disabled" });
});
export default router;
