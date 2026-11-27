// H6 set (13): fuzz and invariant suites only. Run by run.sh in a throwaway copy of contracts/ (cwd).
// Strict verdicts and bounded children (SG2-M03): see runner.mjs.
import fs from "node:fs";
import { applyOnce, forgeBaseline, forgeVerdict, runChild, Tally, timeoutMs, withSources } from "./runner.mjs";

const mutants = [
  ["H6-01 nonce not incremented", "src/UpgradeLock.sol", "nonce = usedNonce + 1;", "nonce = usedNonce;"],
  ["H6-02 deadline check removed", "src/UpgradeLock.sol", "if (block.timestamp > deadline) revert ApprovalExpired(deadline, block.timestamp);", ""],
  ["H6-03 key pin check removed", "src/UpgradeLock.sol", "if (actual != guardianKeyHash) revert GuardianKeyMismatch(guardianKeyHash, actual);", "actual;"],
  ["H6-04 signature result ignored", "src/UpgradeLock.sol", "PqcPrecompiles.requireValidSignature(pubkey, mldsaSignature, ApprovalMessage.upgradeMessage(a));", "PqcPrecompiles.tryVerify(pubkey, mldsaSignature, ApprovalMessage.upgradeMessage(a));"],
  ["H6-05 nonce not bound in message", "src/UpgradeLock.sol", "nonce: nonce_,", "nonce: nonce_ * 0,"],
  ["H6-06 calldata not bound", "src/UpgradeLock.sol", "calldataHash: calldataHash,", "calldataHash: calldataHash & bytes32(0),"],
  ["H6-07 deadline not bound", "src/UpgradeLock.sol", "deadline: deadline\n", "deadline: deadline * 0\n"],
  ["H6-08 implementation not bound", "src/UpgradeLock.sol", "implementation: implementation,\n            implementationCodehash: implementation.codehash,", "implementation: address(0),\n            implementationCodehash: bytes32(0),"],
  ["H6-09 nonReentrant removed", "src/UpgradeLock.sol", ") external nonReentrant {", ") external {"],
  ["H6-10 failed upgrade swallowed", "src/UpgradeLock.sol", "ProxyAdmin(proxyAdmin).upgradeAndCall(ITransparentUpgradeableProxy(proxy), implementation, data);", "try ProxyAdmin(proxyAdmin).upgradeAndCall(ITransparentUpgradeableProxy(proxy), implementation, data) {} catch {}"],
  ["H6-11 key flags not required", "src/UpgradeLock.sol", "bytes memory pubkey = PqcPrecompiles.requireGuardianKey(guardian);\n        bytes32 actual", "(, PqcPrecompiles.KeyStatus memory ks_) = PqcPrecompiles.tryKeyStatus(guardian);\n        bytes memory pubkey = ks_.pubkey;\n        bytes32 actual"],
  ["H6-12 V2 deposit cap ignored", "src/demo/DemoVaultV2.sol", "if (newTotal > depositCap) revert DepositCapExceeded(depositCap, newTotal);", ""],
  ["H6-13 withdraw keeps totalDeposits", "src/demo/DemoVaultV1.sol", "totalDeposits -= amount;", ""],
];

const suites = { fuzz: "test/fuzz/*", invariant: "test/invariant/*" };
const limit = timeoutMs(900_000);
const args = (glob) => ["test", "--match-path", glob, "--fuzz-seed", "1"];
const baselines = Object.fromEntries(Object.entries(suites).map(([k, g]) => [k, forgeBaseline(args(g), limit)]));
const files = [...new Set(mutants.map(([, f]) => f))];
const tally = new Tally();

withSources(files, (original, restore) => {
  for (const [name, file, from, to] of mutants) {
    restore();
    const m = applyOnce(original(file), from, to);
    if (m.error) {
      tally.record(name, { verdict: "INVALID", detail: m.error });
      continue;
    }
    fs.writeFileSync(file, m.out);
    const parts = Object.entries(suites).map(([label, glob]) => {
      const r = runChild("forge", args(glob), limit);
      return [label, forgeVerdict(r, baselines[label]), r.seconds];
    });
    restore();
    const verdicts = parts.map(([, v]) => v.verdict);
    const bad = verdicts.find((v) => v === "BROKEN" || v === "TIMEOUT" || v === "INVALID");
    const verdict = bad ?? (verdicts.includes("KILLED") ? "KILLED" : "SURVIVED");
    const detail = parts.map(([label, v]) => `${label}: ${v.verdict} ${v.detail}`).join(" | ");
    tally.record(name, { verdict, detail }, parts.reduce((a, [, , sec]) => a + sec, 0));
  }
});
tally.finish();
