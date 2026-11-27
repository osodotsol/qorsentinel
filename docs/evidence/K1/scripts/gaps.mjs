// For each genuine survivor from the systematic run, apply exactly that mutation and require its proposed test to fail.
import fs from "node:fs";
import cp from "node:child_process";

const L = "src/UpgradeLock.sol";
const P = "src/libraries/PqcPrecompiles.sol";
const cases = [
  [5, L, "block.chainid != expectedChainId_)", "block.chainid < expectedChainId_)", "test_Gap05"],
  [8, L, "registered != guardianKeyHash_)", "registered > guardianKeyHash_)", "test_Gap08"],
  [14, L, "currentNonce = nonce;", "currentNonce = 0;", "test_Gap14"],
  [25, L, "keccak256(ks.pubkey) == guardianKeyHash;", "keccak256(ks.pubkey) >= guardianKeyHash;", "test_Gap25"],
  [26, L, "if (block.chainid != expectedChainId) revert WrongChain(expectedChainId, block.chainid);\n        if (implementation", "if (block.chainid < expectedChainId) revert WrongChain(expectedChainId, block.chainid);\n        if (implementation", "test_Gap26"],
  [28, L, "!ok || ret.length != 32", "!ok && ret.length != 32", "test_Gap28_30"],
  [29, L, "!ok || ret.length != 32", "!ok || ret.length < 32", "test_Gap28_30"],
  [30, L, "!ok || ret.length != 32", "!ok || ret.length > 32", "test_Gap28_30"],
  [32, L, "return address(uint160(word)) == address(this);", "return address(uint160(word)) <= address(this);", "test_Gap32"],
  [36, P, "if (pubkey.length != ML_DSA_87_PUBKEY_LENGTH) revert", "if (pubkey.length < ML_DSA_87_PUBKEY_LENGTH) revert", "test_Gap36"],
  [44, P, "wRegistered > 1 || wAlgorithm > type(uint8).max", "wRegistered > 1 != wAlgorithm > type(uint8).max", "test_Gap44_45"],
  [45, P, "wOffset != KEY_STATUS_BYTES_OFFSET || wProven > 1", "wOffset != KEY_STATUS_BYTES_OFFSET != wProven > 1", "test_Gap44_45"],
];

const run = (match) => cp.spawnSync("forge", ["test", "--match-contract", "GapTest", "--match-test", match], { encoding: "utf8", maxBuffer: 1 << 26 });
const baseline = run("test_Gap");
console.log("baseline on real sources:", (baseline.stdout.match(/Suite result: [^;]*; \d+ passed; \d+ failed/) ?? ["?"])[0]);
if (baseline.status !== 0) console.log(baseline.stdout.slice(-3000));
for (const [n, file, from, to, test] of cases) {
  const src = fs.readFileSync(file, "utf8");
  if (src.split(from).length !== 2) {
    console.log(`#${n} INVALID pattern`);
    continue;
  }
  fs.writeFileSync(file, src.replace(from, () => to));
  const r = run(test);
  fs.writeFileSync(file, src);
  const compiled = !/Compiler run failed|Compiler error/.test(r.stdout + r.stderr);
  console.log(`#${n} ${!compiled ? "COMPILE-ERROR" : r.status === 0 ? "NOT KILLED" : "KILLED by proposed test"}`);
}
