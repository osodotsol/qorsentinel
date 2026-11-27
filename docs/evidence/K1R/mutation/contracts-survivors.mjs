// Preserved survivors M10, M14, U01a, U11 and their duplicates. Run by run.sh in a throwaway copy of contracts/ (cwd). For each combination of removals it runs the
// whole forge suite and reports whether any test fails.
import fs from "node:fs";
import cp from "node:child_process";

const PQC = "src/libraries/PqcPrecompiles.sol";
const LOCK = "src/UpgradeLock.sol";
export const REMOVALS = {
  M10: [PQC, "        if (size > maxOut) return (Status.MALFORMED, new bytes(0));\n", ""],
  M14: [PQC, " || size % 32 != 0", ""],
  DB: [PQC, " || size > KEY_STATUS_RETURN_BOUND", ""],
  DV: [PQC, "        if (raw.length != 32) return (Status.MALFORMED, false);\n", ""],
  DE: [PQC, "        if (size != KEY_STATUS_HEAD_SIZE + paddedLength) return (Status.MALFORMED, ks);\n", ""],
  U01a: [LOCK, "        if (block.chainid != expectedChainId) revert WrongChain(expectedChainId, block.chainid);\n        // 2.", "        // 2."],
  U01b: [LOCK, "        if (block.chainid != expectedChainId) revert WrongChain(expectedChainId, block.chainid);\n        if (implementation.code.length == 0)", "        if (implementation.code.length == 0)"],
  U11: [LOCK, "        if (mldsaSignature.length != PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH) {\n            revert BadSignatureLength(mldsaSignature.length);\n        }\n", ""],
  U11b: [PQC, "        if (signature.length != ML_DSA_87_SIGNATURE_LENGTH) {\n            revert IUpgradeLock.BadSignatureLength(signature.length);\n        }\n", ""],
};

export function apply(names, read, write) {
  for (const name of names) {
    const [file, from, to] = REMOVALS[name];
    const src = read(file);
    if (src.split(from).length !== 2) throw new Error(`${name}: pattern matched ${src.split(from).length - 1} times`);
    write(file, src.replace(from, to));
  }
}

const SETS = [
  ["M10"], ["M14"], ["U01a"], ["U11"],
  ["DB"], ["DV"], ["DE"], ["U01b"], ["U11b"],
  ["M10", "DB"], ["M10", "DV"], ["M14", "DE"], ["U01a", "U01b"], ["U11", "U11b"],
  ["M10", "M14"], ["U01a", "U11"], ["M10", "M14", "U01a", "U11"],
];

if (process.argv[2] === "run") {
  const originals = { [PQC]: fs.readFileSync(PQC, "utf8"), [LOCK]: fs.readFileSync(LOCK, "utf8") };
  const restore = () => Object.entries(originals).forEach(([f, s]) => fs.writeFileSync(f, s));
  for (const set of SETS) {
    restore();
    apply(set, (f) => fs.readFileSync(f, "utf8"), (f, s) => fs.writeFileSync(f, s));
    const r = cp.spawnSync("forge", ["test", "--fuzz-seed", "1"], { encoding: "utf8", maxBuffer: 1 << 28, timeout: 400_000 });
    const text = r.stdout + r.stderr;
    let verdict;
    if (/Compiler run failed|Compiler error/.test(text)) verdict = "COMPILE ERROR " + (text.match(/Error[^\n]*/) ?? [""])[0];
    else if (r.status === 0) verdict = "SURVIVED";
    else {
      const failed = [...new Set([...text.matchAll(/^\[FAIL[^\n]*?\]\s+((?:test|invariant)\w*)/gm)].map((m) => m[1]))];
      verdict = `KILLED by ${failed.length} test(s): ${failed.slice(0, 3).join(", ")}`;
    }
    console.log(`{${set.join("+")}} ${verdict}`);
  }
  restore();
}
