import type { RequestHandler } from "express";

/** Only public mountain facts, never a history/route/leaderboard/media read.
 * Mounted at /mountain-legacy; query parameters do not alter the path. */
export function legacyPrivacyGate(authenticate: RequestHandler, owner: (req: Parameters<RequestHandler>[0]) => string | null | undefined): RequestHandler {
  return (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method === "GET" && req.path === "/catalogue") return next();
    return authenticate(req, res, error => {
      if (error) return next(error);
      try {
        if (!owner(req)) return res.status(401).json({ error: "Sign in to open your private mountain history." });
      } catch { return res.status(401).json({ error: "Sign in to open your private mountain history." }); }
      return next();
    });
  };
}
