import type { RequestHandler } from "express";
import { requireAdminKey } from "./requireAdminKey";

const namespaces = [
  "/admin/access",
  "/admin/openai-measurement",
  "/admin/controlled-measurement",
  "/admin/hill-verification",
  "/mountain-verification-test",
  "/mountain-verification-results",
];

/**
 * Mounted at /api before Clerk/erasure middleware: rejected admin requests must
 * not cause token-provider work or even erasure-ledger database reads.
 * Router-local guards remain as defense in depth for alternative mounts.
 */
export const verificationAdminAuthorization: RequestHandler = (req, res, next) => {
  // Express routing is case-insensitive by default. Compare decoded paths too,
  // so an encoded/case-variant namespace cannot bypass this early boundary.
  let path: string;
  try { path = decodeURIComponent(req.path).replace(/\\/g, "/").replace(/\/+/g, "/").toLowerCase(); }
  catch { res.status(400).json({ error: "Invalid request path" }); return; }
  if (namespaces.some(prefix => path === prefix || path.startsWith(`${prefix}/`))) {
    requireAdminKey(req, res, next);
  } else {
    next();
  }
};
