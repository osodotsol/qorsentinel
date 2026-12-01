import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { readSnapshot, type Snapshot } from "../data/chain";

export type Freshness = "loading" | "live" | "stale" | "unavailable";

interface Ctx {
  freshness: Freshness;
  snap: Snapshot | null; // last successful live read, if any
  error: string | null; // set when the most recent attempt failed
  ageSec: number | null;
  refresh: () => void;
  busy: boolean;
}

const C = createContext<Ctx | null>(null);
/** A successful read is "fresh" for this long. Auto-refresh runs every 60 s, so 90 s leaves one missed cycle of grace. */
export const STALE_AFTER_S = 90;
export const AUTO_REFRESH_S = 60;

export function SnapshotProvider({ children }: { children: ReactNode }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const inflight = useRef(false);
  const latest = useRef<Snapshot | null>(null);

  const refresh = useCallback(() => {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    readSnapshot()
      .then((s) => {
        latest.current = s;
        setSnap(s);
        setError(null);
      })
      .catch((e: unknown) => {
        // Never show a half-read result as current: keep the last good snapshot (it ages), flag the failure.
        setError(e instanceof Error ? e.message.split("\n")[0].slice(0, 160) : "Network error");
      })
      .finally(() => {
        inflight.current = false;
        setBusy(false);
        setNow(Date.now());
      });
  }, []);

  useEffect(() => {
    refresh();
    // Same cadence as before (one read cycle a minute, never while the tab is hidden).
    const a = window.setInterval(() => !document.hidden && refresh(), AUTO_REFRESH_S * 1000);
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    // Coming back to a tab that slept: re-read once if the last answer has aged out (no extra polling).
    const onVisible = () => {
      const s = latest.current;
      if (!document.hidden && (!s || Date.now() - s.fetchedAt > STALE_AFTER_S * 1000)) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(a);
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const ageSec = snap ? Math.max(0, Math.round((now - snap.fetchedAt) / 1000)) : null;
  let freshness: Freshness;
  if (!snap) freshness = busy ? "loading" : "unavailable";
  else if (error) freshness = "unavailable"; // the latest attempt failed: do not call old data current
  else freshness = ageSec! > STALE_AFTER_S ? "stale" : "live";

  return <C.Provider value={{ freshness, snap, error, ageSec, refresh, busy }}>{children}</C.Provider>;
}

export function useSnapshot(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error("useSnapshot outside SnapshotProvider");
  return c;
}
