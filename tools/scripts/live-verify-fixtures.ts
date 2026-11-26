// T3, READ-ONLY: asks diana's real pqcVerify precompile about every FX-2 triple and compares its verdict with the
// SDK's. Only eth_call is used; no key, account or transaction is involved. Evidence records public hashes only.
//   npm run live:verify -- [--rpc <url>] [--out <evidence.json>]
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createPublicClient, encodeFunctionData, http, keccak256, parseAbi, type Hex } from "viem";
import { DIANA_EVM_CHAIN_ID, PQC_VERIFY_ADDRESS } from "../src/chain.js";
import { FIXTURE_PATH, type Triple } from "../fixtures/gen.js";

const ABI = parseAbi([
  "function pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool)",
]);
const TRUE_WORD = "0x" + "0".repeat(63) + "1";
const FALSE_WORD = "0x" + "0".repeat(64);

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      rpc: { type: "string", default: "https://evm-testnet.qore.host" },
      out: { type: "string" },
    },
    strict: true,
  });
  const client = createPublicClient({
    transport: http(values.rpc, { timeout: 90_000, retryCount: 2 }),
  });
  const chainId = BigInt(await client.getChainId());
  if (chainId !== DIANA_EVM_CHAIN_ID) throw new Error(`chain ${chainId} is not diana (9800)`);
  const blockNumber = await client.getBlockNumber();

  const raw = readFileSync(FIXTURE_PATH, "utf8");
  const fixture = JSON.parse(raw) as { tripleNames: string[]; triples: Record<string, Triple> };

  const ask = async (publicKey: Hex, signature: Hex, message: Hex): Promise<Hex> => {
    // precompile order: (pubkey, signature, message)
    const data = encodeFunctionData({
      abi: ABI,
      functionName: "pqcVerify",
      args: [publicKey, signature, message],
    });
    return (await client.call({ to: PQC_VERIFY_ADDRESS, data, blockNumber })).data ?? "0x";
  };

  const results = [];
  let mismatches = 0;
  for (const name of fixture.tripleNames) {
    const t = fixture.triples[name]!;
    const live = await ask(t.publicKey, t.signature, t.message);
    const agrees = live === (t.valid ? TRUE_WORD : FALSE_WORD);
    if (!agrees) mismatches++;
    results.push({
      name,
      publicKeyKeccak256: keccak256(t.publicKey),
      messageKeccak256: keccak256(t.message),
      signatureKeccak256: keccak256(t.signature),
      sdkVerdict: t.valid,
      liveReturn: live,
      agrees,
    });
    console.log(
      `${agrees ? "ok  " : "FAIL"} ${name}: sdk=${t.valid} live=${live === TRUE_WORD ? "true" : live === FALSE_WORD ? "false" : live}`,
    );
  }

  // Argument-order control: the SDK's order (pubkey, message, signature) must not verify on chain.
  const good = fixture.triples["upgrade"]!;
  const swapped = await ask(good.publicKey, good.message, good.signature);
  const swappedRejected = swapped !== TRUE_WORD;
  console.log(`${swappedRejected ? "ok  " : "FAIL"} sdkArgumentOrderRejected: live=${swapped}`);

  const evidence = {
    tier: "T3",
    method: "eth_call to pqcVerify (read-only; no transaction)",
    utc: new Date().toISOString(),
    rpc: values.rpc,
    evmChainId: Number(chainId),
    blockNumber: blockNumber.toString(),
    precompile: PQC_VERIFY_ADDRESS,
    fixtureKeccak256: keccak256(new TextEncoder().encode(raw)),
    triples: results.length,
    mismatches,
    sdkArgumentOrder: { liveReturn: swapped, rejected: swappedRejected },
    results,
  };
  if (values.out !== undefined)
    writeFileSync(values.out, JSON.stringify(evidence, null, 2) + "\n", { flag: "wx" });
  console.log(
    `block ${blockNumber}: ${results.length - mismatches}/${results.length} agree, ${mismatches} mismatches`,
  );
  if (mismatches !== 0 || !swappedRejected) process.exitCode = 1;
}

main().catch((e: unknown) => {
  console.error(`error: ${e instanceof Error ? e.message.split("\n")[0] : "unknown failure"}`);
  process.exitCode = 1;
});
