import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { readSnapshot, type Snapshot } from "../data/chain";

export type Freshness = "loading" | "live" | "stale" | "unavailable";

interface Ctx {
  freshness: Freshness;
  snap: Snapshot | null; // last successful live read, if any
  error: string | null;
  ageSec: number | null;
  refresh: () => void;
  busy: boolean;
}

const C = createContext<Ctx | null>(null);
const STALE_AFTER_S = 30;
const AUTO_REFRESH_MS = 60_000;

export function SnapshotProvider({ children }: { children: ReactNode }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const inflight = useRef(false);

  const refresh = useCallback(() => {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    readSnapshot()
      .then((s) => {
        setSnap(s);
        setError(null);
      })
      .catch((e: unknown) => {
        // Never show a half-read result as live: keep the last good snapshot (it will age to "stale").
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
    const a = window.setInterval(() => !document.hidden && refresh(), AUTO_REFRESH_MS);
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(a);
      window.clearInterval(t);
    };
  }, [refresh]);

  const ageSec = snap ? Math.max(0, Math.round((now - snap.fetchedAt) / 1000)) : null;
  let freshness: Freshness;
  if (!snap) freshness = busy ? "loading" : "unavailable";
  else if (error) freshness = "unavailable"; // the latest attempt failed: do not call old data live
  else freshness = ageSec! > STALE_AFTER_S ? "stale" : "live";

  return <C.Provider value={{ freshness, snap, error, ageSec, refresh, busy }}>{children}</C.Provider>;
}

export function useSnapshot(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error("useSnapshot outside SnapshotProvider");
  return c;
}
