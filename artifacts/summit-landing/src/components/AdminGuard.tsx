import React, { useState, useEffect, useRef } from "react";
import { Lock, Eye, EyeOff } from "lucide-react";
import { ADMIN_ACCESS_LOST, forgetAdminKey, rememberAdminKey, storedAdminKey, verifyAdminKey } from "../lib/adminAccess";

interface AdminGuardProps {
  children: React.ReactNode;
  title?: string;
}

/**
 * Server verifies the existing administrator key before mounting internal tools.
 * No administrator secret or fallback password is compiled into the website.
 */
export function AdminGuard({ children, title = "Admin Area" }: AdminGuardProps) {
  const [authed, setAuthed] = useState(false);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [checking, setChecking] = useState(false);
  const generation = useRef(0);

  useEffect(() => {
    const lock = () => {
      generation.current++;
      setAuthed(false);
      setInput("");
      setChecking(false);
      setError("Administrator access must be verified again.");
    };
    window.addEventListener(ADMIN_ACCESS_LOST, lock);
    return () => window.removeEventListener(ADMIN_ACCESS_LOST, lock);
  }, []);

  useEffect(() => {
    let active = true;
    const key = storedAdminKey();
    if (!key) return;
    const request = ++generation.current;
    setChecking(true);
    void verifyAdminKey(key).then(() => { if (active && request === generation.current) setAuthed(true); })
      .catch(() => { forgetAdminKey(); })
      .finally(() => { if (active && request === generation.current) setChecking(false); });
    return () => { active = false; };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (checking || !input) return;
    const request = ++generation.current;
    setChecking(true);
    try {
      await verifyAdminKey(input);
      if (request !== generation.current) return;
      rememberAdminKey(input);
      setAuthed(true);
      setError("");
      setInput("");
    } catch (failure) {
      forgetAdminKey();
      setError(failure instanceof Error ? failure.message : "Administrator verification failed.");
    } finally {
      setChecking(false);
    }
  }

  if (authed) return <>{children}</>;

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-3 mb-8">
          <div className="w-10 h-10 rounded-xl bg-gray-800 flex items-center justify-center">
            <Lock className="w-5 h-5 text-green-400" />
          </div>
          <div>
            <h1 className="text-white font-semibold text-lg">{title}</h1>
            <p className="text-gray-500 text-sm">Enter access key to continue</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <input
              type={showPw ? "text" : "password"}
              value={input}
              onChange={e => { setInput(e.target.value); setError(""); }}
              placeholder="Access key"
              autoFocus
              className="w-full bg-gray-900 border border-gray-700 text-white rounded-lg px-4 py-3 pr-12 placeholder-gray-600 focus:outline-none focus:border-green-500 transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowPw(v => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
            >
              {showPw ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>

          {error && (
            <p className="text-red-400 text-sm">{error}</p>
          )}

          <button
            type="submit"
            disabled={checking || !input}
            className="w-full bg-green-600 hover:bg-green-500 text-white font-semibold py-3 rounded-lg transition-colors"
          >
            {checking ? "Verifying…" : "Unlock"}
          </button>
        </form>
      </div>
    </div>
  );
}
