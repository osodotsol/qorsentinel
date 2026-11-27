// The six curated mutants that did not compile (warnings are errors) or matched twice, rewritten to compile.
import fs from "node:fs";
import cp from "node:child_process";

const L = "src/UpgradeLock.sol";
const P = "src/libraries/PqcPrecompiles.sol";
const A = "src/libraries/ApprovalMessage.sol";
const mutants = [
  ["L36 approvalData ignores calldata", L, "return ApprovalMessage.upgradeData(_approvalFields(implementation, keccak256(data), nonce_, deadline));", "return ApprovalMessage.upgradeData(_approvalFields(implementation, keccak256(data) & bytes32(0), nonce_, deadline));"],
  ["L37 status liveness ignores the probe answer", L, "precompileLive = verifyStatus == PqcPrecompiles.Status.OK && !probeAccepted;", "precompileLive = verifyStatus == PqcPrecompiles.Status.OK && (probeAccepted || !probeAccepted);"],
  ["P08 invalid signature accepted", P, "if (!valid) revert IUpgradeLock.InvalidPqcSignature();", "if (!valid && pubkey.length == 0) revert IUpgradeLock.InvalidPqcSignature();"],
  ["P22 gas precheck disabled", P, "if (gasleft() < innerGas + innerGas / 63 + CALL_OVERHEAD_GAS) return (Status.UNAVAILABLE, out);", "if (gasleft() < innerGas * 0) return (Status.UNAVAILABLE, out);"],
  ["P23 wrong verify address", P, "address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;", "address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000902;"],
  ["A01 prefix chain", A, "QORESIGN_PREFIX = \"qorechain-msg-v1|qorechain-diana|\"", "QORESIGN_PREFIX = \"qorechain-msg-v1|qorechain-vladi|\""],
];

for (const [name, file, from, to] of mutants) {
  const src = fs.readFileSync(file, "utf8");
  if (src.split(from).length !== 2) {
    console.log(`${name} | INVALID`);
    continue;
  }
  fs.writeFileSync(file, src.replace(from, () => to));
  const r = cp.spawnSync("forge", ["test", "--fuzz-seed", "1", "--fail-fast"], { encoding: "utf8", maxBuffer: 1 << 28, timeout: 400_000 });
  fs.writeFileSync(file, src);
  const text = r.stdout + r.stderr;
  if (/Compiler run failed|Compiler error/.test(text)) console.log(`${name} | COMPILE-ERROR ${text.replace(/\s+/g, " ").slice(0, 200)}`);
  else if (r.status === 0) console.log(`${name} | SURVIVED`);
  else console.log(`${name} | KILLED (${(text.match(/^\[FAIL[^\n]*?\]\s+((?:test|invariant)\w*)/m) ?? [])[1] ?? "?"})`);
}
