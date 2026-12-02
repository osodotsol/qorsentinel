// Plain-English descriptions of the nine recorded scenarios. The facts (outcome, error, state change,
// hashes, blocks) always come from the evidence file; only the wording lives here.
import { evidence, type Scenario } from "./evidence";

export type Kind = "blocked" | "refused" | "success" | "setup";

export interface Plain {
  title: string;
  attempt: string;
  why: string;
  kind: Kind;
}

export const PLAIN: Record<string, Plain> = {
  D0: {
    title: "Normal deposit",
    kind: "setup",
    attempt: "A user deposits 0.01 test QOR into the demonstration vault.",
    why: "An ordinary deposit needs no special approval. It gives the demonstration a balance to protect.",
  },
  "LV-03": {
    title: "Unauthorized administrator update",
    kind: "blocked",
    attempt: "Someone holding the former administrator key tries to install new software directly.",
    why: "Once QorSentinel controls upgrades, the old administrator key has no authority. The upgrade contract only takes orders from the QorSentinel lock.",
  },
  "LV-04": {
    title: "Fake security approval",
    kind: "blocked",
    attempt: "An attacker submits an upgrade with a made-up approval signature.",
    why: "The blockchain checks the signature against the guardian's registered post-quantum key. A forgery does not match.",
  },
  "LV-05": {
    title: "Unauthorized software substitution",
    kind: "blocked",
    attempt: "An attacker takes the guardian's genuine approval and tries to use it to install different, malicious software.",
    why: "An approval covers one exact piece of software. Swapping it changes what was signed, so verification fails.",
  },
  "LV-06": {
    title: "Tampered update instructions",
    kind: "blocked",
    attempt: "The genuine approval is submitted with the setup instructions altered.",
    why: "The approval also covers the exact setup instructions. Any change, even one byte, invalidates it.",
  },
  "LV-07": {
    title: "Reused security approval",
    kind: "blocked",
    attempt: "The same approval is submitted again after it has already been used.",
    why: "Each approval works once. After the first upgrade the lock's counter moved on, so the old approval no longer matches.",
  },
  "LV-10": {
    title: "Repeated initialization",
    kind: "blocked",
    attempt: "After the upgrade, someone tries to run the new version's one-time setup again.",
    why: "That setup can run only once, and it already ran as part of the approved upgrade.",
  },
  "LV-08": {
    title: "Network-restricted transfer",
    kind: "refused",
    attempt: "The deployer account, under a restricted network window, tries to send funds to an address the window does not allow.",
    why: "This is QoreChain's scoped-window feature, not QorSentinel's lock. The network refused the transaction before it was mined.",
  },
  "LV-02": {
    title: "Authorized software update",
    kind: "success",
    attempt: "A relayer submits the upgrade from version 1 to version 2 together with the guardian's post-quantum approval.",
    why: "The approval matches this exact upgrade, so the blockchain's check accepts it. The relayer need not be trusted: the signature is the authority.",
  },
};

export const OUTCOME_LABEL: Record<Kind, string> = {
  blocked: "Blocked",
  refused: "Refused by network",
  success: "Successful",
  setup: "Successful",
};

/** Understandable name for a raw revert name; the raw name is always kept in the technical details. */
export const ERROR_PLAIN: Record<string, string> = {
  OwnableUnauthorizedAccount: "Caller is not the owner",
  InvalidPqcSignature: "Invalid security approval",
  InvalidInitialization: "Already initialized",
};

export interface View {
  s: Scenario;
  p: Plain;
}

/** Scenarios in the order they ran on the testnet. */
export const chronological: View[] = evidence.scenarios.map((s) => ({
  s,
  p: PLAIN[s.id] ?? {
    title: s.title,
    kind: s.expected.outcome === "success" ? "success" : "blocked",
    attempt: s.title,
    why: "See the technical details.",
  },
}));

/** Landing-page order: attacks first, then the legitimate upgrade. */
const NARRATIVE = ["LV-03", "LV-04", "LV-05", "LV-06", "LV-07", "LV-10", "LV-08", "LV-02"];
export const narrative: View[] = NARRATIVE.map((id) => chronological.find((v) => v.s.id === id)).filter((v): v is View => !!v);

export function whatHappened(v: View): string {
  const { s, p } = v;
  if (p.kind === "refused") return "Refused by the network at broadcast. It was never mined.";
  if (p.kind === "blocked") {
    const e = s.actual.errorName ?? "";
    return `Blocked: ${ERROR_PLAIN[e] ?? "rejected by the contract"}.`;
  }
  return p.kind === "success" && s.id === "LV-02" ? "Upgrade accepted and installed." : "Accepted.";
}

export function stateNote(s: Scenario): string {
  if (s.changed.length === 0) return "No. The software version and the lock's counter are the same before and after.";
  if (s.id === "LV-02")
    return `Yes, as intended: version ${s.stateBefore.version} → ${s.stateAfter.version}, approval counter ${s.stateBefore.lockNonce} → ${s.stateAfter.lockNonce}.`;
  return "Yes: the vault's recorded deposits and balance increased.";
}
