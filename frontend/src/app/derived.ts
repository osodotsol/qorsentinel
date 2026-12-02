// Display derivations shared by Overview and Contracts. Pure presentation of values already read by useSnapshot and
// deriveProtection; no check logic lives here.
import { counts, upgrade } from "../data/evidence";
import type { Protection, Tone } from "./protection";
import type { Freshness } from "./useSnapshot";
import type { Snapshot } from "../data/chain";

export type SrcKind = "live" | "stale" | "recorded";

export const srcKind = (snap: Snapshot | null, freshness: Freshness): SrcKind => (!snap ? "recorded" : freshness === "live" ? "live" : "stale");

/** Short badge text for the protection headline. */
export function protectionWord(p: Protection): string {
  switch (p.id) {
    case "active":
      return "Update path protected";
    case "last-verified":
      return "Last verified protected";
    case "recorded":
      return "Recorded as protected";
    case "checking":
      return "Checking…";
    default:
      return "Not verified";
  }
}

/** Security Approver (guardian) key state, as shown on Overview and Contracts. */
export function approverState(snap: Snapshot | null, freshness: Freshness, error: string | null): { word: string; tone: Tone; ok: boolean } {
  if (!snap) return { word: "Not checked now", tone: "neutral", ok: false };
  const g = snap.guardian;
  const ok = !error && g.registered && g.algorithmId === 1 && g.possessionProven && snap.lock.keyMatchesPin;
  if (!ok) return { word: error ? "Not verified now" : "Not verified", tone: "bad", ok: false };
  return freshness === "live" ? { word: "Verified", tone: "ok", ok } : { word: "Last verified", tone: "warn", ok };
}

/** Completed updates: the live UpgradeExecuted count when it was read, otherwise the recorded one. */
export function completedUpdates(snap: Snapshot | null): { n: number; live: boolean; confirmed: boolean } {
  const live = !!(snap && snap.upgrades);
  const n = live ? snap!.upgrades!.length : counts.upgrades;
  const tx = upgrade?.actual.txHash?.toLowerCase();
  const confirmed = !!(live && tx && snap!.upgrades!.some((u) => u.txHash.toLowerCase() === tx));
  return { n, live, confirmed };
}
