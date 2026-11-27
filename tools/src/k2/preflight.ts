// ARM-5b / FR-26: static hazard scan of an implementation's runtime code, bound to the exact code scanned.
//
// What it covers: CI-1 (UUPS / upgradeTo selectors), CI-3 (DELEGATECALL, CALLCODE), CI-4 (SELFDESTRUCT), contract
// creation, and a CI-2 heuristic (the ERC-1967 implementation or beacon slot constant appears in the code). Reading
// the ADMIN slot is allowed (INV-13/14), so that constant is not flagged.
// What it does NOT cover: CI-5, CI-6 and CI-7 (initializer guards, storage layout, other upgrade paths) and any slot
// computed at run time. A clean result is not proof of compatibility; the guardian's approval and review are.
import { keccak256, type Hex } from "viem";

const IMPLEMENTATION_SLOT = "360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const BEACON_SLOT = "a3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50";
const UPGRADE_SELECTORS = new Set([
  "4f1ef286", // upgradeToAndCall(address,bytes)
  "52d1902d", // proxiableUUID()
  "3659cfe6", // upgradeTo(address)
]);

export interface PreflightResult {
  codeKeccak256: Hex;
  passed: boolean;
  findings: string[];
}

export function preflight(runtime: Hex): PreflightResult {
  const hex = runtime.toLowerCase().slice(2);
  if (!/^([0-9a-f]{2})*$/.test(hex)) {
    return { codeKeccak256: keccak256("0x"), passed: false, findings: ["code is not hex bytes"] };
  }
  const findings = new Set<string>();
  if (hex.length === 0) findings.add("no code");
  const n = hex.length / 2;
  for (let i = 0; i < n; i++) {
    const op = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
    if (op === 0xf4) findings.add("DELEGATECALL (CI-3)");
    else if (op === 0xf2) findings.add("CALLCODE (CI-3)");
    else if (op === 0xff) findings.add("SELFDESTRUCT (CI-4)");
    else if (op === 0xf0 || op === 0xf5) findings.add("CREATE/CREATE2");
    if (op >= 0x60 && op <= 0x7f) {
      const size = op - 0x5f;
      const data = hex.slice(2 * (i + 1), 2 * (i + 1 + size));
      if (size === 4 && UPGRADE_SELECTORS.has(data)) findings.add("upgrade selector (CI-1)");
      if (size === 32 && data === IMPLEMENTATION_SLOT) {
        findings.add("ERC-1967 implementation slot constant (CI-2)");
      }
      if (size === 32 && data === BEACON_SLOT) findings.add("ERC-1967 beacon slot constant (CI-2)");
      i += size; // PUSH data is not code
    }
  }
  return {
    codeKeccak256: keccak256(runtime),
    passed: findings.size === 0,
    findings: [...findings],
  };
}
