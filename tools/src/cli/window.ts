// qorsentinel window — FR-24
//   status   --address 0x..                                      read-only
//   open     --address 0x.. --target 0x.. [--target ..] --blocks N --max-fee-gwei G --tx GAS[:VALUE_WEI] [--tx ..]
//            [--spare N] [--replace] [--unscoped-for-deployment]  DRY RUN unless --broadcast
//   check    --address 0x.. --target 0x.. --max-fee-gwei G --tx .. [--min-blocks N]   is the open window ready?
//   close    --address 0x..                                      DRY RUN unless --broadcast
//   classify --message "<chain error text>"
// Exit codes: 0 ok; 1 refused or failed with a definite answer; 2 `check` found the window not ready;
// 3 a transaction was handed over and must be checked on chain before anything else is sent.
// Broadcasting needs --broadcast --key-file <outside repo> and typing BROADCAST (or --yes). Each broadcast sends one
// Native-lane transaction and pays its fee. Endpoints default to diana testnet; no other chain is accepted.
import { parseArgs } from "node:util";
import { createInterface } from "node:readline/promises";
import { EthNativeSigner, evmToQor } from "@qorechain/sdk";
import { StargateClient } from "@cosmjs/stargate";
import { getAddress, isAddress, parseGwei } from "viem";
import { loadRelayerAccount } from "../window/account.js";
import {
  type Accounts,
  assertEndpoint,
  BroadcastError,
  broadcastClose,
  broadcastOpen,
  NATIVE_FEE,
  openMessage,
  planOpen,
  assertTestnet,
  type Readers,
  type Wire,
} from "../window/lifecycle.js";
import {
  boundedFetch,
  boundGlobalFetch,
  readTimeoutMs,
  evmReader,
  NETWORK,
  requireHttps,
  restReader,
} from "../window/native.js";
import { checkScope, checkTargets, planBudget, type PlannedTx } from "../window/policy.js";
import { classifyRejection, remedy } from "../window/rejection.js";
import { windowProblems, windowView } from "../window/state.js";

const CONFIRM_WORD = "BROADCAST";

function required(name: string, value: string | undefined): string {
  if (value === undefined) throw new Error(`missing --${name}`);
  return value;
}

function whole(name: string, value: string): bigint {
  if (!/^[0-9]+$/.test(value)) throw new Error(`--${name} must be a whole number`);
  return BigInt(value);
}

function plannedTxs(specs: string[] | undefined, maxFeeGwei: string | undefined): PlannedTx[] {
  const fee = required("max-fee-gwei", maxFeeGwei);
  if (!/^[0-9]+(\.[0-9]{1,9})?$/.test(fee)) throw new Error("--max-fee-gwei must be a number");
  if (specs === undefined) throw new Error("missing --tx GAS[:VALUE_WEI]");
  return specs.map((spec) => {
    const m = /^([0-9]+)(?::([0-9]+))?$/.exec(spec);
    if (!m) throw new Error("--tx must be GAS or GAS:VALUE_WEI");
    return { gasLimit: BigInt(m[1]!), value: BigInt(m[2] ?? "0"), maxFeePerGas: parseGwei(fee) };
  });
}

function sender(address: string | undefined): Accounts {
  const a = required("address", address);
  if (!isAddress(a)) throw new Error("--address is not a valid address (check the checksum)");
  const evm = getAddress(a);
  return { evm, cosmos: evmToQor(evm) };
}

function show(value: unknown): void {
  process.stdout.write(
    JSON.stringify(value, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v), 2) + "\n",
  );
}

async function confirm(assumeYes: boolean, what: string): Promise<void> {
  console.error(`About to BROADCAST on ${NETWORK.cosmosChainId}: ${what}`);
  if (assumeYes) return;
  if (!process.stdin.isTTY)
    throw new Error("not a terminal: nothing was sent (pass --yes to send)");
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await rl.question(`Type ${CONFIRM_WORD} to send it: `);
    if (answer.trim() !== CONFIRM_WORD) throw new Error("not confirmed; nothing was sent");
  } finally {
    rl.close();
  }
}

/**
 * Order matters: the broadcast endpoint is checked FIRST, so a wrong network is refused before the confirmation prompt,
 * before the key file is opened and before anything is signed. The lifecycle checks it again just before signing.
 */
async function withWire<T>(
  keyFile: string,
  who: Accounts,
  urls: { rest: string; rpc: string },
  confirmation: { what: string; assumeYes: boolean },
  run: (wire: Wire) => Promise<T>,
): Promise<T> {
  const transport = await StargateClient.connect(requireHttps(urls.rpc));
  try {
    const endpointNetwork = (): Promise<string> => transport.getChainId();
    await assertEndpoint(endpointNetwork);
    await confirm(confirmation.assumeYes, confirmation.what);
    const key = loadRelayerAccount(keyFile);
    try {
      if (key.evmAddress !== who.evm) throw new Error("the key file is not for --address");
      // Resolve the hybrid sign-bytes form first and pin it. With the SDK's "auto" it may re-sign and resend after a
      // rejection; a pinned form guarantees at most one broadcast per confirmation.
      // Both signers get a bounded fetch: the SDK's REST lookups must not hang (SG-2).
      const signBytesVersion = await new EthNativeSigner(key.account, {
        rest: urls.rest,
        fetch: boundedFetch(readTimeoutMs()),
      }).resolveSignBytesVersion(NETWORK.cosmosChainId);
      const signer = new EthNativeSigner(key.account, {
        signMode: "hybrid",
        rest: urls.rest,
        signBytesVersion,
        fetch: boundedFetch(readTimeoutMs()),
      });
      const onSubmit = (txHash: string): void => {
        // printed before the node answers, so the hash survives even if this process is interrupted
        console.error(`SUBMITTING tx ${txHash} (do not resend; check this hash if anything fails)`);
      };
      return await run({ signer, transport, endpointNetwork, onSubmit });
    } finally {
      key.destroy();
    }
  } finally {
    try {
      transport.disconnect();
    } catch {
      // a cleanup error must not replace the result or the error of the broadcast
    }
  }
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    strict: true,
    options: {
      address: { type: "string" },
      target: { type: "string", multiple: true },
      tx: { type: "string", multiple: true },
      "max-fee-gwei": { type: "string" },
      blocks: { type: "string" },
      "min-blocks": { type: "string", default: "30" },
      spare: { type: "string", default: "0" },
      replace: { type: "boolean", default: false },
      "unscoped-for-deployment": { type: "boolean", default: false },
      broadcast: { type: "boolean", default: false },
      "key-file": { type: "string" },
      yes: { type: "boolean", default: false },
      message: { type: "string" },
      rest: { type: "string", default: NETWORK.rest },
      rpc: { type: "string", default: NETWORK.rpc },
      "evm-rpc": { type: "string", default: NETWORK.evmRpc },
    },
  });
  const [command, ...extra] = positionals;
  if (extra.length !== 0) throw new Error("unexpected argument");

  if (command === "classify") {
    const r = classifyRejection(required("message", values.message));
    show({ ...r, remedy: remedy(r) });
    return;
  }
  if (!["status", "open", "check", "close"].includes(command ?? "")) {
    throw new Error("command must be one of: status, open, check, close, classify");
  }
  if (!values.broadcast && (values["key-file"] !== undefined || values.yes)) {
    throw new Error("--key-file and --yes are only for --broadcast (a dry run reads no key)");
  }
  if (values.broadcast && command !== "open" && command !== "close") {
    throw new Error("--broadcast applies to open and close only");
  }

  const who = sender(values.address);
  const readers: Readers = {
    native: restReader(values.rest),
    evm: evmReader(values["evm-rpc"]),
  };

  if (command === "status") {
    await assertTestnet(readers);
    show({ account: who, window: windowView(await readers.native.window(who.cosmos)) });
    return;
  }

  if (command === "check") {
    const budget = planBudget(plannedTxs(values.tx, values["max-fee-gwei"]));
    const targets = values["unscoped-for-deployment"]
      ? []
      : checkTargets(values.target ?? [], who.evm);
    await assertTestnet(readers);
    const window = await readers.native.window(who.cosmos);
    const problems = windowProblems(window, {
      targets,
      txs: budget.maxTxs,
      valueUqor: budget.maxValueUqor,
      minBlocks: whole("min-blocks", values["min-blocks"]),
    });
    show({ ready: problems.length === 0, problems, window: windowView(window) });
    if (problems.length !== 0) process.exitCode = 2;
    return;
  }

  if (command === "close") {
    if (!values.broadcast) {
      await assertTestnet(readers);
      const window = await readers.native.window(who.cosmos);
      show({
        dryRun: true,
        account: who,
        window: windowView(window),
        wouldSend: window.found ? "MsgCloseEVMWindow" : "nothing (no window)",
        nativeFee: NATIVE_FEE,
      });
      return;
    }
    const keyFile = required("key-file", values["key-file"]);
    const result = await withWire(
      keyFile,
      who,
      values,
      { what: `close the EVM window of ${who.evm} (fee 100000 uqor)`, assumeYes: values.yes },
      (wire) => broadcastClose(readers, wire, who),
    );
    show(
      result === undefined
        ? { sent: false, reason: "no window to close" }
        : { sent: true, ...result, window: windowView(result.window) },
    );
    return;
  }

  // open
  const budget = planBudget(
    plannedTxs(values.tx, values["max-fee-gwei"]),
    Number(whole("spare", values.spare)),
  );
  const scope = checkScope({
    sender: who.evm,
    targets: values.target ?? [],
    unscopedForDeployment: values["unscoped-for-deployment"],
    blocks: whole("blocks", required("blocks", values.blocks)),
    budget,
  });
  const plan = await planOpen(readers, who, scope, { replace: values.replace });
  const gasPrice = await readers.evm.gasPrice();
  if (parseGwei(values["max-fee-gwei"]!) < gasPrice) {
    plan.warnings.push(
      "the fee cap is below the current gas price: transactions would not be mined",
    );
  }
  const summary = {
    account: who,
    message: openMessage(plan),
    budget,
    scope,
    sequence: plan.sequence,
    nonceAfterOpen: plan.sequence + 1n,
    balanceUqor: plan.balanceUqor,
    currentGasPriceWei: gasPrice,
    previousWindow: windowView(plan.previous),
    nativeFee: NATIVE_FEE,
    warnings: plan.warnings,
  };
  if (!values.broadcast) {
    show({ dryRun: true, ...summary });
    return;
  }
  const keyFile = required("key-file", values["key-file"]);
  console.error(
    JSON.stringify(summary, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v), 2),
  );
  const result = await withWire(
    keyFile,
    who,
    values,
    { what: `open this window for ${who.evm} (fee 100000 uqor)`, assumeYes: values.yes },
    (wire) => broadcastOpen(readers, wire, plan),
  );
  show({ sent: true, ...result, window: windowView(result.window) });
}

// No read in this process may hang (SG-2): covers libraries that call the global fetch without a deadline.
boundGlobalFetch(readTimeoutMs());

main().catch((e: unknown) => {
  console.error(`error: ${e instanceof Error ? e.message : "unknown failure"}`);
  process.exitCode = 1;
  if (e instanceof BroadcastError) {
    // machine-readable, for evidence and scripts. Exit 3 means "check the chain before doing anything".
    show({
      sent: e.state !== "not-sent",
      state: e.state,
      txHash: e.txHash ?? null,
      ...(e.responseHash === undefined ? {} : { endpointReportedHash: e.responseHash }),
      message: e.message,
    });
    if (e.state === "outcome-unknown" || e.state === "applied-unconfirmed") process.exitCode = 3;
  }
});
