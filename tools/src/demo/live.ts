// The approval gates and the deployer key for LIVE sending. Nothing is read from a key file until every gate has
// passed. The key is used only to sign the planned transactions and is never printed or written.
import { privateKeyToAccount } from "viem/accounts";
import { keccak256, toHex, type Address, type Hex } from "viem";
import { KeyFileError, type LoadOptions, readKeyRecord } from "../keyfile.js";
import { DemoError, type DemoPlan } from "./plan.js";
import type { DemoSigner } from "./execute.js";
import { msg, type SafeText } from "./safe.js";

export function planDigest(plan: DemoPlan): Hex {
  return keccak256(toHex(JSON.stringify(plan)));
}

export function confirmationPhrase(plan: DemoPlan): string {
  return `SEND ${plan.phase} ${planDigest(plan).slice(2, 10)}`;
}

export interface Gate {
  broadcast: boolean;
  /** An interactive terminal: there is no non-interactive way to confirm. */
  isTTY: boolean;
  ask: (question: string) => Promise<string>;
  /** Output of `git status --porcelain`; live runs only from committed code. */
  dirty: () => string;
}

/** Every gate must pass; the typed phrase is bound to this exact plan. */
export async function approvalGate(plan: DemoPlan, gate: Gate): Promise<void> {
  const refuse = (why: SafeText): never => {
    throw new DemoError("not-sent", msg`live sending refused: ${why}`);
  };
  if (!gate.broadcast) refuse(msg`--broadcast was not given`);
  if (!gate.isTTY) refuse(msg`confirmation needs an interactive terminal`);
  if (gate.dirty().trim() !== "") refuse(msg`the working tree is not clean (commit first)`);
  const phrase = confirmationPhrase(plan);
  const answer = await gate.ask(
    `About to send ${plan.txs.length} transaction(s) on diana testnet (${plan.phase}); maximum ${plan.window.valueUqor} uqor. Type "${phrase}" to proceed: `,
  );
  if (answer.trim() !== phrase) refuse(msg`the confirmation phrase does not match`);
}

/**
 * The deployer's classical EVM key only (the window is opened separately, with its own tool). Refuses the guardian's
 * file, a file inside the repository or readable by others, another network and a different account.
 */
export function loadDemoSigner(
  path: string,
  expected: Address,
  opts: LoadOptions = {},
): DemoSigner {
  const record = readKeyRecord(path, opts);
  const role = record["role"];
  if (typeof role === "string" && role.toLowerCase().includes("guardian")) {
    throw new KeyFileError("refusing the guardian's key file: the guardian must not deploy");
  }
  const key = record["privateKey"];
  if (typeof key !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new KeyFileError("key file has no usable privateKey");
  }
  let account: ReturnType<typeof privateKeyToAccount>;
  try {
    account = privateKeyToAccount(key as Hex);
  } catch {
    throw new KeyFileError("key file has no usable privateKey");
  }
  if (account.address.toLowerCase() !== expected.toLowerCase()) {
    throw new KeyFileError("the key file belongs to another account than the plan's deployer");
  }
  return { address: account.address, sign: (tx) => account.signTransaction(tx) };
}
