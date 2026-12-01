// Turns the read result into the one headline the console may show about protection.
// Rule: stale, recorded or failed data is never presented as a current security guarantee.
import type { Snapshot } from "../data/chain";
import { armed, evidence, fmtUtc } from "../data/evidence";
import type { Freshness } from "./useSnapshot";

export type ProtectionId = "checking" | "active" | "last-verified" | "recorded" | "unverified";
export type Tone = "ok" | "warn" | "bad" | "neutral";

export interface Protection {
  id: ProtectionId;
  /** Exact headline text. */
  label: string;
  tone: Tone;
  /** One sentence under the headline. */
  detail: string;
  /** Plain one-line version for the Overview. */
  brief: string;
  /** Extra line shown when the current state is not verified. */
  caution?: string;
}

interface In {
  freshness: Freshness;
  snap: Snapshot | null;
  error: string | null;
  ageSec: number | null;
}

export const fmtAge = (s: number | null) => {
  if (s === null) return "";
  if (s < 5) return "just now";
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s ` : ""}ago`;
  return `${Math.floor(s / 3600)} h ago`;
};

export function deriveProtection({ freshness, snap, error: rawError, ageSec }: In): Protection {
  const error = rawError ? rawError.replace(/[.\s]+$/, "") : rawError;
  if (!snap) {
    if (freshness === "loading")
      return { id: "checking", label: "Verifying protection…", tone: "neutral", brief: "Checking the vault now.", detail: "Reading the demonstration vault from the Diana testnet." };
    // Recorded fallback: no live read has ever succeeded in this session.
    return {
      id: "recorded",
      label: "Recorded protection status",
      tone: "warn",
      brief: `Showing saved records from ${fmtUtc(evidence.utc).slice(0, 10)}. Live data is unavailable.`,
      detail: `${armed ? "Recorded: the lock owned the upgrade admin and every check matched" : "Recorded evidence"} on ${fmtUtc(evidence.utc)}. This is history, not a current guarantee.`,
      caution: `Current protection not verified: live reads are unavailable${error ? ` (${error})` : ""}.`,
    };
  }
  const where = `block ${Number(snap.block).toLocaleString("en-US")}, ${fmtAge(ageSec)}`;
  if (error)
    return {
      id: "unverified",
      label: "Current protection not verified",
      tone: "bad",
      brief: "The latest update did not complete, so protection cannot be confirmed.",
      detail: `The latest read failed (${error}). The last successful read (${where}) ${snap.protection === "active" ? "passed every check" : "did not pass every check"}.`,
    };
  if (snap.protection !== "active")
    return {
      id: "unverified",
      label: "Current protection not verified",
      tone: "bad",
      brief: "At least one security check did not pass.",
      detail: `At least one check failed at ${where}. The console does not claim protection.`,
    };
  if (freshness === "stale")
    return {
      id: "last-verified",
      label: "Last verified active",
      tone: "warn",
      brief: `All checks passed ${fmtAge(ageSec)}. That is too old to count as current.`,
      detail: `Every check passed at ${where}. That read is older than the freshness window, so this is not a current confirmation.`,
    };
  return {
    id: "active",
    label: "Upgrade protection active",
    tone: "ok",
    brief: `All upgrade-protection checks passed ${fmtAge(ageSec)}. This covers who can change the contract's software, not other kinds of bugs.`,
    detail: `Every live check passed at ${where}: the lock controls upgrades, the guardian key is registered and pinned, and the verifier responds.`,
  };
}

export interface Check {
  label: string;
  /** null = not verified (no live data) */
  ok: boolean | null;
}

export function healthChecks(snap: Snapshot | null): Check[] {
  const s = snap;
  const v = <T,>(f: (x: Snapshot) => T): T | null => (s ? f(s) : null);
  return [
    { label: "Upgrade admin owned by the lock", ok: v((x) => x.lock.adminOwnedByLock) },
    { label: "Verifier (pqcVerify) responding", ok: v((x) => x.lock.precompileLive) },
    { label: "Guardian key registered", ok: v((x) => x.guardian.registered) },
    { label: "Algorithm is ML-DSA-87", ok: v((x) => x.guardian.algorithmId === 1) },
    { label: "Key ownership proven", ok: v((x) => x.guardian.possessionProven) },
    { label: "Key size is 2,592 bytes", ok: v((x) => x.guardian.keyLength === 2592) },
    { label: "Key matches the lock's pinned hash", ok: v((x) => x.lock.keyMatchesPin) },
    { label: "Matches the recorded demonstration stack", ok: v((x) => x.addressesMatchEvidence) },
  ];
}
