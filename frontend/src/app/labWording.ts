// Console wording for the recorded scenarios. No imports, so the Node tests can check it against the evidence file.

/** Who enforced the recorded result. Kept separate so no result is credited to the wrong layer. */
export type Layer = "lock" | "vault" | "network" | "none";
export const LAYER: Record<Layer, string> = {
  lock: "Security Lock (UpgradeLock and ProxyAdmin)",
  vault: "Vault Contract (one-time setup protection)",
  network: "QoreChain network (transaction restrictions)",
  none: "No protection needed (ordinary deposit)",
};

/**
 * Console wording for each recorded scenario: title, one-line explanation and the enforcing layer. Outcomes, errors and
 * state always come from the evidence file. LV-03: the evidence says "former classical admin key"; nothing was stolen.
 */
export const LAB: Record<string, { title: string; why: string; layer: Layer }> = {
  "LV-03": {
    title: "Unauthorized administrator update",
    why: "The upgrade administrator (ProxyAdmin) is owned by the Security Lock, so the former administrator key no longer has authority to install software.",
    layer: "lock",
  },
  "LV-04": {
    title: "Fake security approval",
    why: "Security approval verification checked the signature against the Security Approver's registered post-quantum key. The fake approval did not match.",
    layer: "lock",
  },
  "LV-05": {
    title: "Unauthorized software substitution",
    why: "An approval names one exact piece of software. Using it for different software changes what was signed, so verification failed.",
    layer: "lock",
  },
  "LV-06": {
    title: "Tampered update instructions",
    why: "An approval covers the exact installation instructions. Changing them invalidated it.",
    layer: "lock",
  },
  "LV-07": {
    title: "Reused security approval",
    why: "Each approval works once. After the first update the lock's approval counter moved on, so the old approval no longer matched.",
    layer: "lock",
  },
  "LV-02": {
    title: "Authorized software update",
    why: "The approval matched this exact update, so the Security Lock installed version 2. The transaction sender did not need to be trusted: the approval is the authority.",
    layer: "lock",
  },
  D0: {
    title: "Normal deposit",
    why: "An ordinary deposit needs no approval. It gave the vault a test balance for the other scenarios.",
    layer: "none",
  },
  "LV-10": {
    title: "Repeated initialization",
    why: "The Vault Contract's one-time setup protection refused it, because that setup already ran during the authorized update. This is the vault's own protection, not the Security Lock.",
    layer: "vault",
  },
  "LV-08": {
    title: "Network-restricted transfer",
    why: "QoreChain's network transaction restrictions refused it before it was mined. This is a network feature, not the Security Lock.",
    layer: "network",
  },
};
/** Display order: six core scenarios, then three additional tests. Recorded (chronological) order stays in the evidence. */
export const CORE_IDS = ["LV-03", "LV-04", "LV-05", "LV-06", "LV-07", "LV-02"];
export const EXTRA_IDS = ["D0", "LV-10", "LV-08"];
