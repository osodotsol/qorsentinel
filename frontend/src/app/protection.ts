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
      return { id: "checking", label: "Verifying protection…", tone: "neutral", brief: "Checking the Vault Contract now.", detail: "Reading the Vault Contract from the Diana testnet." };
    // Recorded fallback: no live read has ever succeeded in this session.
    return {
      id: "recorded",
      label: "Recorded protection status",
      tone: "warn",
      brief: `Showing saved records from ${fmtUtc(evidence.utc).slice(0, 10)}. Live data is unavailable.`,
      detail: `${armed ? "Recorded: the Security Lock owned the upgrade administrator and every check matched" : "Recorded evidence"} on ${fmtUtc(evidence.utc)}. This is history, not a current guarantee.`,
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
    brief: `Software updates need Security Approver sign-off (checked ${fmtAge(ageSec)}). This covers unauthorized updates through the protected path, not other contract vulnerabilities.`,
    detail: `Every live check passed at ${where}: the Security Lock controls updates, the Security Approver key is registered and trusted, and the signature verifier responds.`,
  };
}

export interface Check {
  label: string;
  /** What is checked, in technical terms. */
  tech: string;
  /** null = not verified (no live data) */
  ok: boolean | null;
}

export function healthChecks(snap: Snapshot | null): Check[] {
  const s = snap;
  const v = <T,>(f: (x: Snapshot) => T): T | null => (s ? f(s) : null);
  return [
    { label: "Upgrade authority secured", tech: "ProxyAdmin.owner() == UpgradeLock (lock.status adminOwnedByLock)", ok: v((x) => x.lock.adminOwnedByLock) },
    { label: "Signature verifier responding", tech: "pqcVerify precompile 0x…0a01 live (lock.status precompileLive)", ok: v((x) => x.lock.precompileLive) },
    { label: "Approver key registered", tech: "pqcKeyStatus(guardian).registered", ok: v((x) => x.guardian.registered) },
    { label: "Post-quantum algorithm verified", tech: "pqcKeyStatus algorithmId == 1 (ML-DSA-87)", ok: v((x) => x.guardian.algorithmId === 1) },
    { label: "Key ownership verified", tech: "pqcKeyStatus possessionProven", ok: v((x) => x.guardian.possessionProven) },
    { label: "Key size verified", tech: "Public key length == 2,592 bytes", ok: v((x) => x.guardian.keyLength === 2592) },
    { label: "Trusted key matches", tech: "keccak256(key) == lock.guardianKeyHash (keyMatchesPin)", ok: v((x) => x.lock.keyMatchesPin) },
    { label: "Testnet deployment matches recorded configuration", tech: "Addresses equal the committed evidence stack", ok: v((x) => x.addressesMatchEvidence) },
  ];
}
