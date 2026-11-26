// qorsentinel fingerprint
//   Guardian:  npm run fingerprint -- --key-file <outside repo> [--out fingerprint.json]
//   Deployer:  npm run fingerprint -- --verify fingerprint.json --rpc <url>     (reads no secret)
// Output is public data only.
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { DIANA_EVM_CHAIN_ID, rpcReader } from "../chain.js";
import { assertRegistryMatches, fingerprintOf, parseFingerprint } from "../fingerprint.js";
import { loadGuardianKey } from "../keyfile.js";

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      "key-file": { type: "string" },
      out: { type: "string" },
      verify: { type: "string" },
      rpc: { type: "string" },
    },
    strict: true,
  });

  if (values.verify !== undefined) {
    if (values["key-file"] !== undefined) throw new Error("--verify takes no key file");
    if (values.rpc === undefined) throw new Error("--verify needs --rpc");
    // parse the file before any network access, so a wrong file is rejected without contacting the RPC
    const fp = parseFingerprint(readFileSync(values.verify, "utf8"));
    const reader = rpcReader(values.rpc);
    if ((await reader.chainId()) !== DIANA_EVM_CHAIN_ID) throw new Error("RPC is not diana (9800)");
    await assertRegistryMatches(reader, fp);
    console.log(`MATCH: registry key of ${fp.guardianEvm} equals ${fp.publicKeyKeccak256}`);
    return;
  }

  if (values["key-file"] === undefined) throw new Error("need --key-file or --verify");
  const key = loadGuardianKey(values["key-file"]);
  let text: string;
  try {
    text = JSON.stringify(fingerprintOf(key, new Date().toISOString()), null, 2) + "\n";
  } finally {
    key.destroy();
  }
  // "wx": never overwrite an existing file (in particular, never a key file).
  if (values.out !== undefined) writeFileSync(values.out, text, { flag: "wx" });
  process.stdout.write(text);
}

main().catch((e: unknown) => {
  console.error(`error: ${e instanceof Error ? e.message : "unknown failure"}`);
  process.exitCode = 1;
});
