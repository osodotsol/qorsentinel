// Preserved survivors M10, M14, U01a, U11 and their duplicates. Run by run.sh in a throwaway copy of contracts/ (cwd). For each combination of removals it runs the
// whole forge suite and reports whether any test fails.
import fs from "node:fs";
import { forgeBaseline, forgeVerdict, runChild, Tally, timeoutMs, withSources } from "./runner.mjs";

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
  const limit = timeoutMs(400_000);
  const baseline = forgeBaseline(["test", "--fuzz-seed", "1"], limit);
  const tally = new Tally();
  withSources([PQC, LOCK], (_original, restore) => {
    for (const set of SETS) {
      restore();
      try {
        // read the CURRENT text: a set may remove several checks from the same file
        apply(set, (f) => fs.readFileSync(f, "utf8"), (f, text) => fs.writeFileSync(f, text));
      } catch (e) {
        tally.record(`{${set.join("+")}}`, { verdict: "INVALID", detail: e.message });
        continue;
      }
      const r = runChild("forge", ["test", "--fuzz-seed", "1"], limit);
      restore();
      tally.record(`{${set.join("+")}}`, forgeVerdict(r, baseline), r.seconds);
    }
  });
  tally.finish();
}
