// qorsentinel approve
//   npm run approve -- --rpc <url> --lock 0x.. --proxy 0x.. --implementation 0x.. [--data 0x..]
//                      (--ttl <seconds> | --deadline <unix>) --expect-codehash 0x.. --expect-nonce N --key-file <outside repo>
//                      [--out approval.json] [--yes]
// --expect-codehash is mandatory. Compute it from your own build of the reviewed commit, not from the RPC:
//   cast keccak $(forge inspect <Contract> deployedBytecode)        (implementations without immutables)
// --expect-nonce is mandatory: the number of upgrades this lock has executed according to YOUR record (0 for the
// first). The deadline is set from this machine's clock; an RPC whose block time is off by more than 120 s is refused.
// Reads the chain with eth_call only, shows the exact text, asks for confirmation, then signs offline. It never sends
// a transaction and never prints secret material. The text and prompts go to stderr; the public approval record
// (JSON) goes to stdout.
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { type ApprovalRequest, prepareApproval, signApproval } from "../approve.js";
import { rpcReader } from "../chain.js";
import { loadGuardianKey } from "../keyfile.js";

const CONFIRM_WORD = "APPROVE";

function uint(name: string, value: string): bigint {
  if (!/^[0-9]+$/.test(value)) throw new Error(`--${name} must be a whole number`);
  return BigInt(value);
}

function required(name: string, value: string | undefined): string {
  if (value === undefined) throw new Error(`missing --${name}`);
  return value;
}

async function confirm(assumeYes: boolean): Promise<void> {
  if (assumeYes) return;
  if (!process.stdin.isTTY) throw new Error("not a terminal: review the text, then pass --yes");
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await rl.question(`Type ${CONFIRM_WORD} to sign exactly this text: `);
    if (answer.trim() !== CONFIRM_WORD) throw new Error("not confirmed; nothing was signed");
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      rpc: { type: "string" },
      lock: { type: "string" },
      proxy: { type: "string" },
      implementation: { type: "string" },
      data: { type: "string", default: "0x" },
      ttl: { type: "string" },
      deadline: { type: "string" },
      "expect-codehash": { type: "string" },
      "expect-nonce": { type: "string" },
      "key-file": { type: "string" },
      out: { type: "string" },
      yes: { type: "boolean", default: false },
    },
    strict: true,
  });
  const keyFile = required("key-file", values["key-file"]);
  const request: ApprovalRequest = {
    lock: required("lock", values.lock),
    proxy: required("proxy", values.proxy),
    implementation: required("implementation", values.implementation),
    calldata: values.data,
    ...(values.ttl !== undefined && { ttlSeconds: uint("ttl", values.ttl) }),
    ...(values.deadline !== undefined && { deadline: uint("deadline", values.deadline) }),
    expectedCodehash: required("expect-codehash", values["expect-codehash"]),
    expectedNonce: uint("expect-nonce", required("expect-nonce", values["expect-nonce"])),
  };

  const prepared = await prepareApproval(rpcReader(required("rpc", values.rpc)), request);
  console.error("----- you are about to authorise exactly this -----");
  console.error(prepared.text);
  console.error("---------------------------------------------------");
  console.error(`calldata: ${prepared.calldata}`);
  console.error(
    `deadline (UTC): ${new Date(Number(prepared.fields.deadline) * 1000).toISOString()}`,
  );
  await confirm(values.yes);

  const key = loadGuardianKey(keyFile);
  let record;
  try {
    record = signApproval(prepared, key);
  } finally {
    key.destroy();
  }
  const text = JSON.stringify(record, null, 2) + "\n";
  if (values.out !== undefined) writeFileSync(values.out, text, { flag: "wx" });
  process.stdout.write(text);
  console.error("signed and self-verified. This record contains no secret.");
}

main().catch((e: unknown) => {
  console.error(`error: ${e instanceof Error ? e.message : "unknown failure"}`);
  process.exitCode = 1;
});
