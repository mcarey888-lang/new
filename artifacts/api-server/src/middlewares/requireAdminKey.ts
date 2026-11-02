import type { NextFunction, Request, Response } from "express";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Shared server-side guard for privileged internal API operations.
 *
 * This intentionally preserves the Virtual Expedition Engine's existing
 * request header so every internal admin API uses one authorization mechanism.
 * ADMIN_API_KEY is the shared deployment secret; the older Virtual Engine
 * variable remains supported for backwards compatibility.
 */
export function requireAdminKey(req: Request, res: Response, next: NextFunction): void {
  const providedRaw = req.headers["x-vx-admin-key"];
  const providedEncoded = req.headers["x-vx-admin-key-b64"];
  let provided = typeof providedRaw === "string" ? providedRaw : undefined;
  if (!provided && typeof providedEncoded === "string") {
    try {
      if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(providedEncoded)) {
        throw new Error("Invalid encoded header");
      }
      provided = Buffer.from(providedEncoded, "base64").toString("utf8");
    } catch {
      provided = undefined;
    }
  }
  const expected = process.env.ADMIN_API_KEY ?? process.env.VIRTUAL_ENGINE_ADMIN_KEY;

  if (!expected?.trim()) {
    res.status(503).json({ error: "Admin API key not configured on server" });
    return;
  }

  if (!provided || !timingSafeEqual(
    createHash("sha256").update(provided).digest(),
    createHash("sha256").update(expected).digest(),
  )) {
    res.status(401).json({ error: "Unauthorized — valid admin key required" });
    return;
  }

  next();
}