// H6 set (13): fuzz and invariant suites only. Run by run.sh in a throwaway copy of contracts/ (cwd).
import fs from "node:fs";
import cp from "node:child_process";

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
const originals = new Map();
for (const [, file] of mutants) if (!originals.has(file)) originals.set(file, fs.readFileSync(file, "utf8"));

for (const [name, file, from, to] of mutants) {
  const src = originals.get(file);
  if (src.split(from).length !== 2) {
    console.log(`${name} | INVALID (pattern matched ${src.split(from).length - 1} times)`);
    continue;
  }
  fs.writeFileSync(file, src.replace(from, to));
  const out = [];
  for (const [label, glob] of Object.entries(suites)) {
    const r = cp.spawnSync("forge", ["test", "--match-path", glob, "--fuzz-seed", "1"], {
      encoding: "utf8",
      maxBuffer: 1 << 28,
    });
    const text = r.stdout + r.stderr;
    if (/Compiler run failed|Compiler error/.test(text)) out.push(`${label}: COMPILE-ERROR ${text.match(/Error[^\n]*/)?.[0]}`);
    else if (r.status === 0) out.push(`${label}: survived`);
    else {
      const failed = [...new Set([...text.matchAll(/^\[FAIL[^\n]*?\]\s+((?:test|invariant)\w*)/gm)].map((m) => m[1]))];
      const invariantNames = [...new Set([...text.matchAll(/^\[FAIL\]\s+(invariant\w+)/gm)].map((m) => m[1]))];
      const all = [...new Set([...failed, ...invariantNames])];
      out.push(`${label}: KILLED (${all.slice(0, 4).join(", ")}${all.length > 4 ? ` +${all.length - 4}` : ""})`);
    }
  }
  fs.writeFileSync(file, src);
  console.log(`${name} | ${out.join(" | ")}`);
}
