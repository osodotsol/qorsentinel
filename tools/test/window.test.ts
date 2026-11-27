// Milestone J: window policy, budget, state, rejection classification, lifecycle and CLI. Everything here is offline:
// an in-memory chain or a local fake REST/RPC server. NOTHING is broadcast to any network. Real SDK signing is
// exercised with a throwaway account whose "transport" only captures the bytes.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, describe, test } from "node:test";
import { BroadcastTxError } from "@cosmjs/stargate";
import {
  classifyEvmWindowRejection,
  EthNativeSigner,
  generatePqcRecoveryCode,
  unifiedAccountFromSeed,
  type EvmWindow,
} from "@qorechain/sdk";
import { getAddress, parseGwei, type Address } from "viem";
import { loadRelayerAccount } from "../src/window/account.js";
import {
  type Accounts,
  broadcastClose,
  broadcastOpen,
  openMessage,
  planOpen,
  type Readers,
  type Signer,
  type Transport,
  UnknownOutcomeError,
  BroadcastError,
  type BroadcastState,
  txHashOf,
  type Wire,
} from "../src/window/lifecycle.js";
import {
  type Budget,
  checkScope,
  checkTargets,
  LIMITS,
  planBudget,
  type PlannedTx,
  txCostUqor,
  weiToUqorCeil,
} from "../src/window/policy.js";
import { classifyRejection, remedy } from "../src/window/rejection.js";
import { windowProblems, windowState } from "../src/window/state.js";
import { TOOLS_DIR } from "./helpers.js";

const PROBE = getAddress("0x55368af1c12589083a036d8f9b85d7b89da369bf");
const SENDER: Accounts = {
  evm: getAddress("0x6807A9109DD5092926a6F67b7B7d08b9F1c95Df8"),
  cosmos: "qor1dqr6jyya65yjjf4x7eahklggh8cujh0cx53jdy",
};
const GWEI_255 = parseGwei("255");
const tx = (gasLimit: bigint, value = 0n, maxFeePerGas = GWEI_255): PlannedTx => ({
  gasLimit,
  value,
  maxFeePerGas,
});
const addr = (n: number): Address =>
  getAddress("0x" + (0x1000000000n + BigInt(n)).toString(16).padStart(40, "0"));

const NONE: EvmWindow = {
  found: false,
  live: false,
  openedHeight: 0n,
  expiryHeight: 0n,
  maxTxs: 0n,
  usedTxs: 0n,
  maxValue: 0n,
  usedValue: 0n,
  remainingBlocks: 0n,
  remainingTxs: 0n,
  remainingValue: 0n,
  nativeOnly: false,
  allowedTargets: [],
};
function liveWindow(over: Partial<EvmWindow> = {}): EvmWindow {
  return {
    found: true,
    live: true,
    openedHeight: 100n,
    expiryHeight: 400n,
    maxTxs: 5n,
    usedTxs: 0n,
    maxValue: 2_000_000n,
    usedValue: 0n,
    remainingBlocks: 295n,
    remainingTxs: 5n,
    remainingValue: 2_000_000n,
    nativeOnly: false,
    allowedTargets: [PROBE.toLowerCase()],
    ...over,
  };
}

// =============================================================================================
// Fee budgeting
// =============================================================================================

describe("budget", () => {
  test("matches the amounts the chain actually consumed in Phase 0C (F-2) and the SDK's example", () => {
    assert.equal(txCostUqor(tx(1_500_000n)), 382_500n); // deployment
    assert.equal(txCostUqor(tx(300_000n)), 76_500n); // ping
    assert.equal(txCostUqor(tx(100_000n)), 25_500n); // boom
    assert.equal(planBudget([tx(300_000n), tx(100_000n)]).maxValueUqor, 102_000n);
    // SDK documentation: 1,000 uqor value, 21,000 gas at 112.5 gwei consumes 3,363 uqor
    assert.equal(txCostUqor(tx(21_000n, 1_000n * 10n ** 12n, parseGwei("112.5"))), 3_363n);
  });

  test("rounds up, per transaction", () => {
    assert.equal(weiToUqorCeil(0n), 0n);
    assert.equal(weiToUqorCeil(1n), 1n);
    assert.equal(weiToUqorCeil(10n ** 12n), 1n);
    assert.equal(weiToUqorCeil(10n ** 12n + 1n), 2n);
    // two transactions each just over 1 uqor of fee cost 2 + 2, not ceil of the sum
    const t: PlannedTx = { gasLimit: 21_000n, maxFeePerGas: 47_619_048n, value: 0n };
    assert.equal(txCostUqor(t), 2n);
    assert.equal(planBudget([t, t]).maxValueUqor, 4n);
    assert.throws(() => weiToUqorCeil(-1n), /amount must not be negative/);
  });

  test("slots equal the planned transactions plus explicit spares priced at the largest", () => {
    const b = planBudget([tx(300_000n), tx(100_000n)], 2);
    assert.equal(b.maxTxs, 4n);
    assert.equal(b.maxValueUqor, 76_500n + 25_500n + 2n * 76_500n);
  });

  test("boundaries: gas limit, fee, value, spare, empty plan", () => {
    assert.ok(txCostUqor(tx(LIMITS.minGasLimit)) > 0n);
    assert.ok(txCostUqor(tx(LIMITS.maxGasLimit)) > 0n);
    assert.throws(() => txCostUqor(tx(LIMITS.minGasLimit - 1n)), /gas limit/);
    assert.throws(() => txCostUqor(tx(LIMITS.maxGasLimit + 1n)), /gas limit/);
    assert.throws(() => txCostUqor(tx(21_000n, 0n, 0n)), /maxFeePerGas/);
    assert.throws(() => txCostUqor(tx(21_000n, -1n)), /value/);
    assert.throws(() => planBudget([]), /at least one/);
    assert.throws(() => planBudget([tx(21_000n)], -1), /spare/);
    assert.throws(() => planBudget([tx(21_000n)], 6), /spare/);
    assert.throws(() => planBudget([tx(21_000n)], 1.5), /spare/);
  });
});

// =============================================================================================
// Target restrictions and limits
// =============================================================================================

describe("scope policy", () => {
  const budget = (maxTxs: bigint, maxValueUqor: bigint): Budget => ({
    maxTxs,
    maxValueUqor,
    perTxUqor: [],
    spareTxs: 0,
  });
  const scope = (over: Partial<Parameters<typeof checkScope>[0]> = {}) =>
    checkScope({
      sender: SENDER.evm,
      targets: [PROBE],
      unscopedForDeployment: false,
      blocks: 300n,
      budget: budget(3n, 100_000n),
      ...over,
    });

  test("accepts a scoped window and keeps the exact list", () => {
    const s = scope({ targets: [PROBE, addr(1), addr(2)] });
    assert.deepEqual(s.targets, [PROBE, addr(1), addr(2)]);
    assert.equal(s.unscoped, false);
  });

  test("never opens an unscoped window by omission", () => {
    assert.throws(() => scope({ targets: [] }), /UNSCOPED/);
    assert.throws(() => scope({ unscopedForDeployment: true }), /takes no targets/);
    const s = scope({ unscopedForDeployment: true, targets: [] });
    assert.deepEqual(s.targets, []);
    assert.equal(s.unscoped, true);
  });

  test("rejects suspicious targets", () => {
    const many = Array.from({ length: 16 }, (_, i) => addr(i + 1));
    assert.equal(checkTargets(many, SENDER.evm).length, 16);
    assert.throws(() => checkTargets([...many, addr(99)], SENDER.evm), /at most 16/);
    assert.throws(() => checkTargets([PROBE, PROBE.toLowerCase()], SENDER.evm), /twice/);
    for (const bad of [
      "0x0000000000000000000000000000000000000000",
      "0x0000000000000000000000000000000000000a01",
      "0x0000000000000000000000000000000000000800",
    ]) {
      assert.throws(() => checkTargets([bad], SENDER.evm), /zero address or a precompile/);
    }
    assert.throws(() => checkTargets([SENDER.evm], SENDER.evm), /sender/);
    assert.throws(() => checkTargets(["0x1234"], SENDER.evm), /not a valid address/);
    assert.throws(
      () => checkTargets(["0x55368AF1c12589083a036d8f9b85d7b89da369bf"], SENDER.evm),
      /checksum/,
    );
  });

  test("block, transaction and value boundaries, scoped and unscoped", () => {
    for (const [unscoped, limit] of [
      [false, LIMITS.scoped],
      [true, LIMITS.unscopedDeploy],
    ] as const) {
      const base = unscoped ? { unscopedForDeployment: true, targets: [] } : {};
      scope({ ...base, blocks: 1n });
      scope({ ...base, blocks: limit.maxBlocks, budget: budget(limit.maxTxs, limit.maxValueUqor) });
      assert.throws(() => scope({ ...base, blocks: 0n }), /positive/);
      assert.throws(() => scope({ ...base, blocks: limit.maxBlocks + 1n }), /exceeds/);
      assert.throws(() => scope({ ...base, budget: budget(0n, 1n) }), /positive/);
      assert.throws(() => scope({ ...base, budget: budget(limit.maxTxs + 1n, 1n) }), /exceeds/);
      assert.throws(() => scope({ ...base, budget: budget(1n, 0n) }), /positive/);
      assert.throws(
        () => scope({ ...base, budget: budget(1n, limit.maxValueUqor + 1n) }),
        /exceeds/,
      );
    }
  });
});

// =============================================================================================
// State and expiry
// =============================================================================================

describe("window state", () => {
  const expect = { targets: [PROBE], txs: 2n, valueUqor: 100_000n, minBlocks: 30n };

  test("names each state", () => {
    assert.equal(windowState(NONE), "none");
    assert.equal(windowState(liveWindow()), "live");
    assert.equal(windowState(liveWindow({ live: false, remainingBlocks: 0n })), "expired");
    assert.equal(windowState(liveWindow({ remainingBlocks: 0n })), "expired");
    assert.equal(windowState(liveWindow({ live: false, remainingTxs: 0n })), "tx-limit");
    assert.equal(windowState(liveWindow({ live: false, remainingValue: 0n })), "value-exhausted");
    assert.equal(windowState(liveWindow({ live: false })), "not-live");
  });

  test("ready only when scope, slots, value and remaining blocks all fit", () => {
    assert.deepEqual(windowProblems(liveWindow(), expect), []);
    const problems = (w: Partial<EvmWindow>, e = expect): string =>
      windowProblems(liveWindow(w), e).join(";");
    assert.match(problems({ allowedTargets: [] }), /UNSCOPED/);
    assert.match(problems({ allowedTargets: [PROBE, addr(1)] }), /scope differs/);
    assert.match(problems({ allowedTargets: [addr(1)] }), /scope differs/);
    assert.match(problems({ nativeOnly: true }), /native transfers only/);
    assert.match(problems({ remainingTxs: 1n }), /transactions left/);
    assert.match(problems({ remainingValue: 99_999n }), /uqor left/);
    assert.equal(
      problems({ remainingTxs: 2n, remainingValue: 100_000n, remainingBlocks: 30n }),
      "",
    );
    assert.match(problems({ remainingBlocks: 29n }), /blocks left/);
    assert.match(windowProblems(NONE, expect).join(), /window is none/);
    // case does not matter in the read-back (F-7)
    assert.deepEqual(windowProblems(liveWindow({ allowedTargets: [PROBE] }), expect), []);
  });
});

// =============================================================================================
// Rejection classification, on the verbatim live messages
// =============================================================================================

describe("rejection classification", () => {
  const evidence = (name: string): Record<string, unknown> =>
    JSON.parse(
      readFileSync(resolve(TOOLS_DIR, `../docs/evidence/0C/accounts/${name}`), "utf8"),
    ) as Record<string, unknown>;
  const scoped = (evidence("1795644837665-scoped-window-calls.json")["results"] ?? []) as {
    label: string;
    details?: string;
    status?: string;
    classified?: string;
  }[];
  const refused = scoped.filter((r) => r.details !== undefined);
  const postClose = String(evidence("1795644865926-post-close-call.json")["details"]);

  test("the live scope refusals are told apart, where the SDK says only 'exhausted' (F-3)", () => {
    assert.equal(refused.length, 2);
    const [transfer, creation] = refused;
    assert.deepEqual(classifyRejection({ details: transfer!.details }), {
      kind: "recipient-not-allowed",
      recipient: "0x9E2BCF6f82F65CaCe4A68B5EabF764dC154B989e",
    });
    assert.deepEqual(classifyRejection({ details: creation!.details }), {
      kind: "creation-not-allowed",
    });
    assert.equal(classifyEvmWindowRejection({ details: transfer!.details }), "exhausted");
    assert.equal(classifyEvmWindowRejection({ details: creation!.details }), "exhausted");
  });

  test("the live post-close refusal, also wrapped the way viem reports it", () => {
    assert.deepEqual(classifyRejection(postClose), { kind: "no-window" });
    const viemLike = {
      message:
        "Missing or invalid parameters.\nDouble check you have provided the correct parameters.",
      shortMessage: "Missing or invalid parameters.",
      cause: { details: postClose },
    };
    assert.deepEqual(classifyRejection(viemLike), { kind: "no-window" });
  });

  test("other refusal classes and unrelated errors", () => {
    const kind = (s: string): string => classifyRejection(s).kind;
    assert.equal(kind("account qor1x has no registered post-quantum key"), "no-pq-key");
    assert.equal(kind("invalid EVM authorisation window: x"), "invalid-window");
    assert.equal(kind("EVM sender is not established"), "sender-not-established");
    assert.equal(kind("EVM authorisation window exhausted"), "window-refused");
    assert.equal(
      kind("the window for q does not admit this transaction: something new"),
      "window-refused",
    );
    for (const other of ["insufficient funds", "nonce too low", "fetch failed", ""]) {
      assert.equal(kind(other), "not-a-window-rejection");
    }
    assert.equal(classifyRejection(undefined).kind, "not-a-window-rejection");
    assert.equal(classifyRejection({ code: 27 }).kind, "not-a-window-rejection");
  });

  test("a contract revert reason that imitates the chain is not a window rejection", () => {
    const spoof = `execution reverted: ${postClose}`;
    assert.equal(classifyRejection({ details: spoof }).kind, "not-a-window-rejection");
    assert.equal(
      classifyRejection({ message: "x", cause: { message: spoof } }).kind,
      "not-a-window-rejection",
    );
  });

  test("every class has a remedy", () => {
    for (const r of [postClose, refused[0]!.details!, refused[1]!.details!, "nonsense"]) {
      assert.ok(remedy(classifyRejection(r)).length > 5);
    }
  });
});

// =============================================================================================
// Lifecycle against an in-memory chain
// =============================================================================================

interface World {
  network: string;
  evmChainId: bigint;
  sequence: bigint;
  pending: bigint;
  window: EvmWindow;
  balance: bigint;
  code: string;
  broadcasts: unknown[];
}

function world(over: Partial<World> = {}): World {
  return {
    network: "qorechain-diana",
    evmChainId: 9800n,
    sequence: 7n,
    pending: 7n,
    window: NONE,
    balance: 90_000_000n,
    code: "0x6000",
    broadcasts: [],
    ...over,
  };
}

function readers(w: World): Readers {
  return {
    native: {
      network: async () => w.network,
      account: async () => ({ accountNumber: 3n, sequence: w.sequence }),
      window: async () => w.window,
      balanceUqor: async () => w.balance,
    },
    evm: {
      chainId: async () => w.evmChainId,
      pendingNonce: async () => w.pending,
      code: async () => w.code as `0x${string}`,
      gasPrice: async () => parseGwei("112.5"),
    },
  };
}

/**
 * A signer that behaves like the SDK's: it "signs" (here: serialises) the message, hands the bytes to the transport
 * once, and the in-memory chain applies it. Like `EthNativeSigner.signAndBroadcast`, a non-zero result becomes an
 * error carrying the hash the ENDPOINT reported, whatever it is. `behave` lets a test break each step.
 */
function wire(
  w: World,
  behave: {
    beforeSubmit?: () => never;
    atSubmit?: () => never;
    apply?: (value: Record<string, unknown>) => void;
    code?: number;
    nonceStep?: bigint;
    reportHash?: unknown;
    /** Return the failed result instead of throwing (the SDK normally throws). */
    returnFailures?: boolean;
  } = {},
): Wire {
  const signer: Signer = {
    address: SENDER.cosmos,
    signAndBroadcast: async (transport, params) => {
      behave.beforeSubmit?.();
      w.broadcasts.push(params);
      const message = params.messages[0]!;
      const bytes = new TextEncoder().encode(
        JSON.stringify([message.typeUrl, String(params.sequence)]),
      );
      const response = await transport.broadcastTx(bytes);
      const value = message.value as Record<string, unknown>;
      w.sequence += behave.nonceStep ?? 1n;
      w.pending += behave.nonceStep ?? 1n;
      if (behave.apply) behave.apply(value);
      else if (message.typeUrl.endsWith("MsgOpenEVMWindow")) {
        const blocks = BigInt(value["blocks"] as string);
        w.window = liveWindow({
          openedHeight: 1000n,
          expiryHeight: 1000n + blocks,
          maxTxs: BigInt(value["maxTxs"] as string),
          maxValue: BigInt(value["maxValue"] as string),
          allowedTargets: (value["allowedTargets"] as string[]).map((a) => a.toLowerCase()),
        });
      } else w.window = NONE;
      if (response.code !== 0 && !behave.returnFailures) {
        throw Object.assign(new Error(`delivery failed with code ${response.code}`), {
          transactionHash: response.transactionHash,
        });
      }
      return response;
    },
  };
  const transport = {
    broadcastTx: async (bytes: Uint8Array) => {
      behave.atSubmit?.();
      return {
        transactionHash: "reportHash" in behave ? behave.reportHash : txHashOf(bytes),
        code: behave.code ?? 0,
        height: 1001,
      };
    },
  } as unknown as Transport;
  return { signer, transport, endpointNetwork: async () => "qorechain-diana", pollMs: 0 };
}

/** The hash the in-memory chain would see for the first broadcast of `typeUrl` at `sequence`. */
const hashFor = (typeUrl: string, sequence: bigint): string =>
  txHashOf(new TextEncoder().encode(JSON.stringify([typeUrl, String(sequence)])));
const OPEN_URL = "/qorechain.pqc.v1.MsgOpenEVMWindow";
const CLOSE_URL = "/qorechain.pqc.v1.MsgCloseEVMWindow";

/** Asserts the failure carries the right broadcast state and hash. */
function broadcastFailure(
  state: BroadcastState,
  hash: string | undefined,
  pattern: RegExp,
): (e: unknown) => boolean {
  return (e) => {
    assert.ok(e instanceof BroadcastError, `not a BroadcastError: ${String(e)}`);
    assert.equal(e.state, state);
    assert.equal(e.txHash, hash);
    if (hash !== undefined) assert.ok(e.message.includes(hash), "message names the hash");
    assert.match(e.message, pattern);
    return true;
  };
}

const goodScope = () =>
  checkScope({
    sender: SENDER.evm,
    targets: [PROBE],
    unscopedForDeployment: false,
    blocks: 300n,
    budget: planBudget([tx(21_000n, 1n)]),
  });

describe("lifecycle", () => {
  test("plan is read-only; open sends one message with the exact scope and advances the nonce", async () => {
    const w = world();
    const plan = await planOpen(readers(w), SENDER, goodScope(), { replace: false });
    assert.equal(w.broadcasts.length, 0);
    assert.equal(plan.sequence, 7n);
    const value = openMessage(plan).value as Record<string, unknown>;
    assert.deepEqual(value["allowedTargets"], [PROBE]);
    assert.equal(value["nativeOnly"], false);
    assert.equal(value["blocks"], "300");
    assert.equal(value["maxTxs"], "1");
    assert.equal(value["maxValue"], "5356"); // ceil((1 wei + 21000 * 255 gwei) / 1e12)

    const result = await broadcastOpen(readers(w), wire(w), plan);
    assert.equal(w.broadcasts.length, 1);
    assert.equal(result.nextNonce, 8n);
    assert.equal(result.hash, hashFor(OPEN_URL, 7n));
    const sent = w.broadcasts[0] as { chainId: string; sequence: bigint; fee: unknown };
    assert.equal(sent.chainId, "qorechain-diana");
    assert.equal(sent.sequence, 7n);
  });

  test("refuses before sending: wrong network, wrong EVM chain, live window, in-flight nonce, dead target, no fee", async () => {
    const refuses = async (over: Partial<World>, pattern: RegExp): Promise<void> => {
      const w = world(over);
      await assert.rejects(planOpen(readers(w), SENDER, goodScope(), { replace: false }), pattern);
      assert.equal(w.broadcasts.length, 0);
    };
    await refuses({ network: "qorechain-vladi" }, /only qorechain-diana/);
    await refuses({ evmChainId: 9801n }, /only 9800/);
    await refuses({ window: liveWindow() }, /already open/);
    await refuses({ pending: 8n }, /in flight/);
    await refuses({ code: "0x" }, /no contract code/);
    await refuses({ balance: 99_999n }, /cannot pay/);
    // replacing a live window requires saying so
    const w = world({ window: liveWindow() });
    await planOpen(readers(w), SENDER, goodScope(), { replace: true });
  });

  test("refuses to send if the nonce moved after the plan, or the key is not the sender", async () => {
    const w = world();
    const plan = await planOpen(readers(w), SENDER, goodScope(), { replace: false });
    w.sequence = 8n;
    w.pending = 8n;
    await assert.rejects(broadcastOpen(readers(w), wire(w), plan), /sequence changed/);
    const other = wire(w);
    other.signer = { ...other.signer, address: "qor1other" };
    await assert.rejects(broadcastOpen(readers(w), other, plan), /not the planned sender/);
    await assert.rejects(broadcastClose(readers(w), other, SENDER), /not the named account/);
    assert.equal(w.broadcasts.length, 0);
  });

  test("a broadcast endpoint on another network is refused before signing, for open and close", async () => {
    const answers: (() => Promise<string>)[] = [
      async () => "qorechain-vladi",
      async () => "",
      async () => "qorechain-diana-2",
      async () => {
        throw new Error("connection refused");
      },
    ];
    for (const endpointNetwork of answers) {
      const w = world();
      const plan = await planOpen(readers(w), SENDER, goodScope(), { replace: false });
      const wrong = { ...wire(w), endpointNetwork };
      await assert.rejects(broadcastOpen(readers(w), wrong, plan), /nothing was signed or sent/);
      assert.equal(w.broadcasts.length, 0, "the signer was never called for open");

      const open = world({ window: liveWindow() });
      await assert.rejects(
        broadcastClose(readers(open), { ...wire(open), endpointNetwork }, SENDER),
        /nothing was signed or sent/,
      );
      assert.equal(open.broadcasts.length, 0, "the signer was never called for close");
      assert.equal(open.window.found, true);
    }
  });

  test("the endpoint is checked before the signer is called", async () => {
    const w = world();
    const plan = await planOpen(readers(w), SENDER, goodScope(), { replace: false });
    const order: string[] = [];
    const inner = wire(w);
    await broadcastOpen(
      readers(w),
      {
        ...inner,
        endpointNetwork: async () => {
          order.push("endpoint");
          return "qorechain-diana";
        },
        signer: {
          ...inner.signer,
          signAndBroadcast: (t, p) => {
            order.push("sign");
            return inner.signer.signAndBroadcast(t, p);
          },
        },
      },
      plan,
    );
    assert.deepEqual(order, ["endpoint", "sign"]);
  });

  const planned = async (w: World) => planOpen(readers(w), SENDER, goodScope(), { replace: false });

  test("an unknown broadcast outcome keeps the hash, is reported and never resent", async () => {
    const w = world();
    const plan = await planned(w);
    const timeout = wire(w, {
      atSubmit: () => {
        throw new TypeError("fetch failed");
      },
    });
    await assert.rejects(broadcastOpen(readers(w), timeout, plan), (e) => {
      assert.ok(e instanceof UnknownOutcomeError);
      return broadcastFailure("outcome-unknown", hashFor(OPEN_URL, 7n), /Do NOT resend/)(e);
    });
    assert.equal(w.broadcasts.length, 1);
  });

  test("a CheckTx refusal is reported as the endpoint's claim, not as proof, and is not retried", async () => {
    const w = world();
    const plan = await planned(w);
    const refused = wire(w, {
      atSubmit: () => {
        throw new BroadcastTxError(32, "sdk", "account sequence mismatch");
      },
    });
    await assert.rejects(
      broadcastOpen(readers(w), refused, plan),
      broadcastFailure(
        "refused-before-execution",
        hashFor(OPEN_URL, 7n),
        /endpoint reported that it refused .* \(code 32\).* This is the endpoint's claim: .* sequence is still 7/,
      ),
    );
    assert.equal(w.broadcasts.length, 1);
  });

  test("a failed execution reported for exactly our hash is a rejection (SG2-M01 control)", async () => {
    // the SDK path: the endpoint answers code 28 for our hash and the signer throws
    const thrown = world();
    await assert.rejects(
      broadcastOpen(readers(thrown), wire(thrown, { code: 28 }), await planned(thrown)),
      broadcastFailure(
        "rejected-by-chain",
        hashFor(OPEN_URL, 7n),
        /chain rejected .*code 28: delivery failed/,
      ),
    );
    // the same answer returned instead of thrown, with a lower-case hash for the same bytes
    const returned = world();
    await assert.rejects(
      broadcastOpen(
        readers(returned),
        wire(returned, {
          code: 28,
          returnFailures: true,
          reportHash: hashFor(OPEN_URL, 7n).toLowerCase(),
        }),
        await planned(returned),
      ),
      broadcastFailure("rejected-by-chain", hashFor(OPEN_URL, 7n), /code 28\)$/),
    );
    assert.equal(thrown.broadcasts.length + returned.broadcasts.length, 2);
  });

  // ------------------------------------------------------------ SG2-M01 regressions

  test("SG2-M01: a failure reported for another, missing or malformed hash is unknown, never a rejection", async () => {
    const other = "AB".repeat(32);
    const cases: [unknown, string][] = [
      [other, other],
      [undefined, "none"],
      ["", "malformed"],
      ["ZZ", "ZZ"],
      [`${hashFor(OPEN_URL, 7n)}00`, `${hashFor(OPEN_URL, 7n)}00`],
      ["<script>", "malformed"],
      [42, "none"],
    ];
    for (const returnFailures of [false, true]) {
      for (const [reportHash, shown] of cases) {
        const w = world();
        const plan = await planned(w);
        await assert.rejects(
          broadcastOpen(readers(w), wire(w, { code: 5, reportHash, returnFailures }), plan),
          (e) => {
            assert.ok(e instanceof UnknownOutcomeError, String(e));
            assert.equal(e.responseHash, shown);
            return broadcastFailure(
              "outcome-unknown",
              hashFor(OPEN_URL, 7n),
              /answered with hash .* not .* Do NOT resend/,
            )(e);
          },
        );
        // the endpoint reported a failure while the chain applied the transaction: only "unknown" is safe
        assert.equal(w.sequence, 8n, "the fake chain did apply it");
        assert.equal(w.broadcasts.length, 1, "handed over exactly once");
      }
    }
  });

  test("SG2-M01: an endpoint reporting success for another hash is unknown too", async () => {
    const w = world();
    await assert.rejects(
      broadcastOpen(readers(w), wire(w, { reportHash: "ABCD" }), await planned(w)),
      (e) => {
        assert.ok(e instanceof UnknownOutcomeError);
        assert.equal(e.responseHash, "ABCD");
        return broadcastFailure("outcome-unknown", hashFor(OPEN_URL, 7n), /hash ABCD, not/)(e);
      },
    );
  });

  test("SG2R R-M01: a malformed answer after the hand-over is unknown (exit 3), never a crash, rejection or success", async () => {
    // Synthetic shapes: the pinned Stargate type promises an object with a numeric code and height, but the endpoint
    // is untrusted (T-31). Once the bytes are handed over, anything we cannot read is "unknown", with our hash.
    const answers: [string, (hash: string) => unknown, RegExp][] = [
      ["null", () => null, /no readable answer/],
      ["undefined", () => undefined, /no readable answer/],
      ["a number", () => 7, /no readable answer/],
      [
        "code NaN",
        (h) => ({ transactionHash: h, code: Number.NaN, height: 10 }),
        /without a valid result code/,
      ],
      [
        "code -1",
        (h) => ({ transactionHash: h, code: -1, height: 10 }),
        /without a valid result code/,
      ],
      [
        "code 1.5",
        (h) => ({ transactionHash: h, code: 1.5, height: 10 }),
        /without a valid result code/,
      ],
      [
        "failure without height",
        (h) => ({ transactionHash: h, code: 5 }),
        /without a valid block height/,
      ],
      [
        "failure at height 0",
        (h) => ({ transactionHash: h, code: 5, height: 0 }),
        /without a valid block height/,
      ],
      [
        "success without height",
        (h) => ({ transactionHash: h, code: 0 }),
        /without a valid block height/,
      ],
      [
        "success, height as text",
        (h) => ({ transactionHash: h, code: 0, height: "10" }),
        /without a valid block height/,
      ],
    ];
    const wrong: string[] = [];
    for (const [label, answer, why] of answers) {
      const w = world();
      const plan = await planned(w);
      let handed = 0;
      let outcome: string;
      try {
        const r = await broadcastOpen(
          readers(w),
          {
            ...wire(w),
            transport: {
              broadcastTx: async (bytes: Uint8Array) => {
                handed += 1;
                return answer(txHashOf(bytes));
              },
            } as unknown as Transport,
          },
          plan,
        );
        outcome = `returned success (height ${String(r.height)})`;
      } catch (e) {
        outcome =
          e instanceof UnknownOutcomeError &&
          e.txHash === hashFor(OPEN_URL, 7n) &&
          why.test(e.message) &&
          /Do NOT resend/.test(e.message)
            ? "ok"
            : e instanceof BroadcastError
              ? `${e.state}: ${e.message.slice(0, 80)}`
              : `unstructured ${String(e).slice(0, 80)}`;
      }
      if (handed !== 1) outcome += ` (handed over ${handed} times)`;
      if (outcome !== "ok") wrong.push(`${label} -> ${outcome}`);
    }
    assert.deepEqual(wrong, [], wrong.join("\n"));
  });

  test("SG2R R-M01 control: well-formed failure and success answers for our hash are still classified", async () => {
    const failed = world();
    const plan = await planned(failed);
    await assert.rejects(
      broadcastOpen(
        readers(failed),
        {
          ...wire(failed),
          transport: {
            broadcastTx: async (bytes: Uint8Array) => ({
              transactionHash: txHashOf(bytes),
              code: 5,
              height: 10,
            }),
          } as unknown as Transport,
        },
        plan,
      ),
      broadcastFailure("rejected-by-chain", hashFor(OPEN_URL, 7n), /code 5/),
    );
    // success: the existing fake wire answers with code 0 and a height, and the open settles normally
    const ok = world();
    const sent = await broadcastOpen(readers(ok), wire(ok), await planned(ok));
    assert.equal(sent.hash, hashFor(OPEN_URL, 7n));
    assert.ok(Number.isSafeInteger(sent.height) && (sent.height ?? 0) > 0);
  });

  test("SG2-M01: thrown errors and odd answers are never taken as proof", async () => {
    // a transport error that names our exact hash is still not an answer about it
    const named = world();
    await assert.rejects(
      broadcastOpen(
        readers(named),
        wire(named, {
          atSubmit: () => {
            throw Object.assign(new Error("pqc: invalid window"), {
              transactionHash: hashFor(OPEN_URL, 7n),
            });
          },
        }),
        await planned(named),
      ),
      broadcastFailure("outcome-unknown", hashFor(OPEN_URL, 7n), /pqc: invalid window/),
    );
    // an answer without a numeric result code
    const noCode = world();
    const plan = await planned(noCode);
    await assert.rejects(
      broadcastOpen(
        readers(noCode),
        {
          ...wire(noCode),
          transport: {
            broadcastTx: async (bytes: Uint8Array) => ({
              transactionHash: txHashOf(bytes),
              code: "0",
            }),
          } as unknown as Transport,
        },
        plan,
      ),
      broadcastFailure("outcome-unknown", hashFor(OPEN_URL, 7n), /without a valid result code/),
    );
    // a signer that reports a result the endpoint did not give
    const forged = world();
    const plan2 = await planned(forged);
    const base = wire(forged);
    await assert.rejects(
      broadcastOpen(
        readers(forged),
        {
          ...base,
          signer: {
            address: SENDER.cosmos,
            signAndBroadcast: async (t, p) => ({ ...(await base.signer.signAndBroadcast(t, p)) }),
          },
        },
        plan2,
      ),
      broadcastFailure("outcome-unknown", hashFor(OPEN_URL, 7n), /did not give/),
    );
    // a signer that fails after a successful answer
    const late = world();
    const plan3 = await planned(late);
    const base3 = wire(late);
    await assert.rejects(
      broadcastOpen(
        readers(late),
        {
          ...base3,
          signer: {
            address: SENDER.cosmos,
            signAndBroadcast: async (t, p) => {
              await base3.signer.signAndBroadcast(t, p);
              throw new Error("codespace lookup failed");
            },
          },
        },
        plan3,
      ),
      broadcastFailure("outcome-unknown", hashFor(OPEN_URL, 7n), /after a successful answer/),
    );
    // a signer that never waits for the endpoint
    const early = world();
    const plan4 = await planned(early);
    let release: () => void = () => undefined;
    await assert.rejects(
      broadcastOpen(
        readers(early),
        {
          ...wire(early),
          transport: {
            broadcastTx: () => new Promise((ok) => (release = () => ok({ code: 0 }))),
          } as unknown as Transport,
          signer: {
            address: SENDER.cosmos,
            signAndBroadcast: async (t) => {
              void t.broadcastTx(new Uint8Array([9]));
              return { code: 0, transactionHash: txHashOf(new Uint8Array([9])) } as never;
            },
          },
        },
        plan4,
      ),
      broadcastFailure("outcome-unknown", txHashOf(new Uint8Array([9])), /never answered/),
    );
    release();
  });

  test("read-back must match the requested window exactly", async () => {
    const variants: Partial<EvmWindow>[] = [
      { allowedTargets: [] },
      { allowedTargets: [PROBE.toLowerCase(), addr(1).toLowerCase()] },
      { maxTxs: 2n },
      { maxValue: 5357n },
      { expiryHeight: 1301n },
      { nativeOnly: true },
      { live: false },
    ];
    for (const variant of variants) {
      const w = world();
      const plan = await planned(w);
      const broken = wire(w, {
        apply: () => {
          w.window = liveWindow({
            openedHeight: 1000n,
            expiryHeight: 1300n,
            maxTxs: 1n,
            maxValue: 5356n,
            ...variant,
          });
        },
      });
      await assert.rejects(
        broadcastOpen(readers(w), broken, plan),
        broadcastFailure(
          "applied-unconfirmed",
          hashFor(OPEN_URL, 7n),
          /was SENT .* the read-back did not match .* Do NOT resend/,
        ),
      );
      assert.equal(w.broadcasts.length, 1);
    }
  });

  test("an unexpected extra nonce means someone else is sending from the account", async () => {
    const w = world();
    const plan = await planned(w);
    await assert.rejects(
      broadcastOpen(readers(w), wire(w, { nonceStep: 2n }), plan),
      broadcastFailure(
        "applied-unconfirmed",
        hashFor(OPEN_URL, 7n),
        /advanced further than expected/,
      ),
    );
  });

  // ------------------------------------------------------------ K1-F01 regressions

  /** Readers whose window query fails `failures` times once a broadcast has happened. */
  function flaky(w: World, failures: number): Readers {
    const base = readers(w);
    let left = failures;
    return {
      ...base,
      native: {
        ...base.native,
        window: async (address) => {
          if (w.broadcasts.length > 0 && left > 0) {
            left--;
            throw new TypeError("fetch failed");
          }
          return base.native.window(address);
        },
      },
    };
  }

  test("K1-F01: a read failure after sending keeps the hash and says it was sent", async () => {
    const w = world();
    const plan = await planned(w);
    await assert.rejects(
      broadcastOpen(flaky(w, 1_000), wire(w), plan),
      broadcastFailure(
        "applied-unconfirmed",
        hashFor(OPEN_URL, 7n),
        /was SENT and the chain reported success, but reading it back failed \(fetch failed\)\. Do NOT resend/,
      ),
    );
    assert.equal(w.broadcasts.length, 1);

    const open = world({ window: liveWindow() });
    await assert.rejects(
      broadcastClose(flaky(open, 1_000), wire(open), SENDER),
      broadcastFailure("applied-unconfirmed", hashFor(CLOSE_URL, 7n), /Do NOT resend/),
    );
    assert.equal(open.broadcasts.length, 1);
  });

  test("K1-F01: transient read failures are retried (reads only), the send is not", async () => {
    const w = world();
    const plan = await planned(w);
    const result = await broadcastOpen(flaky(w, 3), wire(w), plan);
    assert.equal(result.hash, hashFor(OPEN_URL, 7n));
    assert.equal(w.broadcasts.length, 1);
  });

  test("K1-F01: a failure before the hand-over says nothing was sent", async () => {
    const w = world();
    const plan = await planned(w);
    const broken = wire(w, {
      beforeSubmit: () => {
        throw new Error("signing failed");
      },
    });
    await assert.rejects(
      broadcastOpen(readers(w), broken, plan),
      broadcastFailure("not-sent", undefined, /^nothing was sent: signing failed/),
    );
  });

  test("K1-F01: the hash is announced before the node is contacted, and a failing reporter changes nothing", async () => {
    const w = world();
    const plan = await planned(w);
    const order: string[] = [];
    const inner = wire(w);
    const result = await broadcastOpen(
      readers(w),
      {
        ...inner,
        transport: {
          broadcastTx: async (bytes: Uint8Array) => {
            order.push("node");
            return inner.transport.broadcastTx(bytes);
          },
        } as unknown as Transport,
        onSubmit: (hash) => {
          order.push(`announced ${hash}`);
          throw new Error("stderr closed");
        },
      },
      plan,
    );
    assert.deepEqual(order, [`announced ${result.hash}`, "node"]);
  });

  test("K1-F01: a signer can never hand over a second transaction", async () => {
    const w = world();
    const plan = await planned(w);
    let nodeCalls = 0;
    const greedy = wire(w);
    greedy.transport = {
      broadcastTx: async (bytes: Uint8Array) => {
        nodeCalls++;
        return { transactionHash: txHashOf(bytes), code: 4, height: 1 };
      },
    } as unknown as Transport;
    greedy.signer = {
      address: SENDER.cosmos,
      signAndBroadcast: async (transport) => {
        await transport.broadcastTx(new Uint8Array([1]));
        return transport.broadcastTx(new Uint8Array([2]));
      },
    };
    await assert.rejects(
      broadcastOpen(readers(w), greedy, plan),
      broadcastFailure(
        "outcome-unknown",
        txHashOf(new Uint8Array([1])),
        /second transaction, which was refused/,
      ),
    );
    assert.equal(nodeCalls, 1);
  });

  test("close sends nothing when there is no window; otherwise closes and advances the nonce", async () => {
    const none = world();
    assert.equal(await broadcastClose(readers(none), wire(none), SENDER), undefined);
    assert.equal(none.broadcasts.length, 0);

    const open = world({ window: liveWindow() });
    const result = await broadcastClose(readers(open), wire(open), SENDER);
    assert.equal(result?.nextNonce, 8n);
    assert.equal(open.window.found, false);

    const stuck = world({ window: liveWindow() });
    await assert.rejects(
      broadcastClose(readers(stuck), wire(stuck, { apply: () => undefined }), SENDER),
      broadcastFailure("applied-unconfirmed", hashFor(CLOSE_URL, 7n), /read-back did not match/),
    );
  });
});

// =============================================================================================
// Real SDK signing (offline) and the relayer key file
// =============================================================================================

describe("relayer key and real SDK signing (offline)", () => {
  let dir: string;
  let path: string;
  let privateKey: string;
  let code: string;
  let cosmos: string;
  let evm: Address;

  before(() => {
    dir = mkdtempSync(join(tmpdir(), "qs-testkey-"));
    path = join(dir, "relayer-test.json");
    const seed = randomBytes(32);
    code = generatePqcRecoveryCode();
    const account = unifiedAccountFromSeed(Uint8Array.from(seed), { recoveryCode: code });
    privateKey = account.privateKey;
    cosmos = account.cosmos;
    evm = getAddress(account.evm);
    writeFileSync(
      path,
      JSON.stringify({
        role: "deployer",
        network: "qorechain-diana",
        privateKey,
        pqcRecoveryCode: code,
        cosmos,
        evm: account.evm,
      }),
      { mode: 0o600 },
    );
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  const secrets = (): string[] => [privateKey.slice(2), code, code.replace(/-/g, "")];

  test("loads the account; refuses a guardian key file and bad contents with fixed messages", () => {
    const key = loadRelayerAccount(path);
    assert.equal(key.cosmosAddress, cosmos);
    assert.equal(key.evmAddress, evm);
    key.destroy();
    assert.ok(key.account.pqc.secretKey.every((b) => b === 0));

    const record = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
    const variant = (changes: Record<string, string>): string => {
      const p = join(dir, `v${randomBytes(4).toString("hex")}.json`);
      writeFileSync(p, JSON.stringify({ ...record, ...changes }), { mode: 0o600 });
      return p;
    };
    const fails = (p: string, message: string): void => {
      assert.throws(() => loadRelayerAccount(p), { message });
    };
    fails(
      variant({ role: "guardian" }),
      "refusing the guardian's key file: the guardian must not open windows",
    );
    fails(
      variant({ privateKey: "0x12" }),
      "could not derive the account (bad private key or recovery code)",
    );
    fails(
      variant({ privateKey: "0x" + "00".repeat(32) }),
      "could not derive the account (bad private key or recovery code)",
    );
    fails(variant({ cosmos: SENDER.cosmos }), "derived address differs from the key file");
    fails(
      variant({ network: "qorechain-vladi" }),
      `key file network must be "qorechain-diana" (testnet only)`,
    );
  });

  test("with a pinned sign-bytes form the SDK broadcasts once, even when rejected", async () => {
    const key = loadRelayerAccount(path);
    let calls = 0;
    const rejecting = {
      broadcastTx: async () => {
        calls++;
        return {
          code: 4,
          codespace: "sdk",
          transactionHash: "R",
          rawLog: "signature verification failed",
        };
      },
    } as unknown as Transport;
    const signer = new EthNativeSigner(key.account, { signMode: "hybrid", signBytesVersion: "v2" });
    await assert.rejects(
      signer.signAndBroadcast(rejecting, {
        chainId: "qorechain-diana",
        accountNumber: 3n,
        sequence: 0n,
        fee: { amount: [{ denom: "uqor", amount: "100000" }], gas: "800000" },
        messages: [{ typeUrl: "/qorechain.pqc.v1.MsgCloseEVMWindow", value: { sender: cosmos } }],
      }),
      /signature verification failed/,
    );
    key.destroy();
    assert.equal(calls, 1);
  });

  test("K1-F01 with the real SDK signer: the reported hash is SHA-256 of exactly what was handed over", async () => {
    const key = loadRelayerAccount(path);
    const sender: Accounts = { cosmos, evm };
    const w = world();
    const reads = readers(w);
    const plan = await planOpen(reads, sender, goodScope(), { replace: false });
    const handed: Uint8Array[] = [];
    const announced: string[] = [];
    const transport = {
      broadcastTx: async (bytes: Uint8Array) => {
        handed.push(bytes);
        throw new TypeError("socket hang up");
      },
    } as unknown as Transport;
    const signer = new EthNativeSigner(key.account, { signMode: "hybrid", signBytesVersion: "v2" });
    await assert.rejects(
      broadcastOpen(
        reads,
        {
          signer,
          transport,
          endpointNetwork: async () => "qorechain-diana",
          onSubmit: (h) => announced.push(h),
          pollMs: 0,
        },
        plan,
      ),
      (e: unknown) => {
        assert.ok(e instanceof UnknownOutcomeError);
        assert.equal(handed.length, 1);
        const hash = createHash("sha256").update(handed[0]!).digest("hex").toUpperCase();
        assert.equal(e.txHash, hash);
        assert.deepEqual(announced, [hash]);
        return true;
      },
    );
    key.destroy();
  });

  test("the SDK hybrid-signs the open message; the bytes carry the scope and no secret", async () => {
    const key = loadRelayerAccount(path);
    const captured: Uint8Array[] = [];
    const transport = {
      broadcastTx: async (bytes: Uint8Array) => {
        captured.push(bytes);
        return { code: 0, transactionHash: "OFFLINE", height: 1 };
      },
    } as unknown as Transport;
    const signer = new EthNativeSigner(key.account, { signMode: "hybrid", signBytesVersion: "v2" });
    const message = openMessage({
      sender: { cosmos, evm },
      scope: goodScope(),
      accountNumber: 3n,
      sequence: 0n,
      previous: NONE,
      balanceUqor: 1n,
      warnings: [],
    });
    await signer.signAndBroadcast(transport, {
      chainId: "qorechain-diana",
      accountNumber: 3n,
      sequence: 0n,
      fee: { amount: [{ denom: "uqor", amount: "100000" }], gas: "800000" },
      messages: [message],
    });
    key.destroy();
    assert.equal(captured.length, 1);
    const bytes = Buffer.from(captured[0]!);
    for (const marker of [
      "/qorechain.pqc.v1.MsgOpenEVMWindow",
      "/qorechain.pqc.v1.PQCHybridSignature",
      PROBE,
      cosmos,
    ]) {
      assert.ok(bytes.includes(marker), `signed bytes contain ${marker}`);
    }
    assert.ok(bytes.length > 4627, "carries an ML-DSA-87 signature");
    for (const s of secrets()) assert.ok(!bytes.includes(s));
    assert.ok(!bytes.includes(Buffer.from(privateKey.slice(2), "hex")));
  });
});

// =============================================================================================
// Command line: dry run by default (no key, no write requests)
// =============================================================================================

describe("window command line", () => {
  let url: string;
  let close: () => Promise<void>;
  const requests: string[] = [];
  let windowBody: Record<string, unknown> = { found: false, live: false };
  let endpointChain = "qorechain-diana";
  let broadcastMode: "none" | "network-error" | "checktx-refusal" | "other-hash-failure" = "none";
  const handedToNode: Buffer[] = [];
  const OTHER_HASH = "AB".repeat(32);
  // the shape of a CometBFT /status reply, as diana answers it
  const cometStatus = (): unknown => ({
    node_info: {
      protocol_version: { p2p: "8", block: "11", app: "0" },
      id: "00".repeat(20),
      listen_addr: "127.0.0.1:26656",
      network: endpointChain,
      version: "0.38.26",
      channels: "40202122233038606100",
      moniker: "fake",
      other: { tx_index: "on", rpc_address: "tcp://127.0.0.1:26657" },
    },
    sync_info: {
      latest_block_hash: "AA".repeat(32),
      latest_app_hash: "BB".repeat(32),
      latest_block_height: "100",
      latest_block_time: "2026-11-26T00:00:00.000000000Z",
      earliest_block_hash: "CC".repeat(32),
      earliest_app_hash: "DD".repeat(32),
      earliest_block_height: "1",
      earliest_block_time: "2026-10-25T00:00:00.000000000Z",
      catching_up: false,
    },
    validator_info: {
      address: "EE".repeat(20),
      pub_key: { type: "tendermint/PubKeyEd25519", value: Buffer.alloc(32).toString("base64") },
      voting_power: "0",
    },
  });

  before(async () => {
    const server = createServer((req, res) => {
      let body = "";
      req.on("data", (d: Buffer) => (body += d.toString()));
      req.on("end", () => {
        const reply = (value: unknown): void => {
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(value));
        };
        if (req.method === "GET") {
          requests.push(`GET ${req.url}`);
          if (req.url!.includes("applied_plan")) {
            reply({ height: "1" });
          } else if (req.url!.includes("node_info")) {
            reply({ default_node_info: { network: "qorechain-diana" } });
          } else if (req.url!.includes("/auth/")) {
            reply({ account: { base_account: { account_number: "3", sequence: "7" } } });
          } else if (req.url!.includes("/bank/")) {
            reply({ balance: { amount: "94000000" } });
          } else reply(windowBody);
          return;
        }
        const call = JSON.parse(body) as { id: number; method: string; params?: { tx?: string } };
        if (call.method === "broadcast_tx_sync") {
          requests.push("POST broadcast_tx_sync");
          handedToNode.push(Buffer.from(call.params?.tx ?? "", "base64"));
          if (broadcastMode === "checktx-refusal") {
            reply({
              jsonrpc: "2.0",
              id: call.id,
              result: {
                code: 32,
                data: "",
                log: "account sequence mismatch",
                codespace: "sdk",
                hash: "AA".repeat(32),
              },
            });
          } else if (broadcastMode === "other-hash-failure") {
            // accepted, but the endpoint names another transaction and then reports that one as failed
            reply({
              jsonrpc: "2.0",
              id: call.id,
              result: { code: 0, data: "", log: "", codespace: "", hash: OTHER_HASH },
            });
          } else {
            req.socket.destroy();
          }
          return;
        }
        if (call.method === "tx_search") {
          // what StargateClient.getTx asks for: the endpoint reports ITS hash as a failed transaction
          requests.push("POST tx_search");
          reply({
            jsonrpc: "2.0",
            id: call.id,
            result: {
              total_count: "1",
              txs: [
                {
                  hash: OTHER_HASH,
                  height: "101",
                  index: 0,
                  tx_result: {
                    code: 5,
                    data: "",
                    log: "insufficient funds",
                    info: "",
                    gas_wanted: "800000",
                    gas_used: "50000",
                    events: [],
                    codespace: "sdk",
                  },
                  tx: Buffer.from("other").toString("base64"),
                },
              ],
            },
          });
          return;
        }
        requests.push(`${req.method} ${call.method}`);
        if (call.method === "status") {
          reply({ jsonrpc: "2.0", id: call.id, result: cometStatus() });
          return;
        }
        const results: Record<string, string> = {
          eth_chainId: "0x2648",
          eth_getTransactionCount: "0x7",
          eth_getCode: "0x6000",
          eth_gasPrice: "0x1a31bbdd00",
        };
        reply({ jsonrpc: "2.0", id: call.id, result: results[call.method] });
      });
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    close = () => new Promise<void>((ok) => server.close(() => ok()));
  });
  after(() => close());

  const run = (
    args: string[],
    env: Record<string, string> = {},
    timeout = 120_000,
  ): Promise<{ code: number; stdout: string; stderr: string }> =>
    new Promise((done) => {
      execFile(
        process.execPath,
        ["--import", "tsx", "src/cli/window.ts", ...args],
        { cwd: TOOLS_DIR, timeout, env: { ...process.env, ...env } },
        (error, stdout, stderr) => {
          const code = error === null ? 0 : typeof error.code === "number" ? error.code : 1;
          done({ code, stdout, stderr });
        },
      );
    });
  const endpoints = (): string[] => ["--rest", url, "--rpc", url, "--evm-rpc", url];
  const openArgs = (extra: string[] = []): string[] => [
    "open",
    "--address",
    SENDER.evm,
    "--target",
    PROBE,
    "--blocks",
    "300",
    "--max-fee-gwei",
    "255",
    "--tx",
    "21000:1",
    ...endpoints(),
    ...extra,
  ];

  test("open is a dry run: shows the exact message and budget, reads only, needs no key", async () => {
    requests.length = 0;
    const r = await run(openArgs());
    assert.equal(r.code, 0, r.stderr);
    const out = JSON.parse(r.stdout) as {
      dryRun: boolean;
      message: { typeUrl: string; value: { allowedTargets: string[]; maxValue: string } };
      sequence: string;
      nonceAfterOpen: string;
    };
    assert.equal(out.dryRun, true);
    assert.equal(out.message.typeUrl, "/qorechain.pqc.v1.MsgOpenEVMWindow");
    assert.deepEqual(out.message.value.allowedTargets, [PROBE]);
    assert.equal(out.message.value.maxValue, "5356");
    assert.equal(out.sequence, "7");
    assert.equal(out.nonceAfterOpen, "8");
    const posts = requests.filter((x) => x.startsWith("POST")).map((x) => x.slice(5));
    assert.ok(posts.every((m) => /^eth_(chainId|getTransactionCount|getCode|gasPrice)$/.test(m)));
  });

  test("SG-2 bounded reads: a stalled broadcast endpoint ends the command; nothing is signed or sent", async () => {
    // the CometBFT client behind StargateClient sets no deadline of its own; the process-wide bound must end it
    const stall = createServer(() => undefined);
    await new Promise<void>((ok) => stall.listen(0, "127.0.0.1", ok));
    const stallUrl = `http://127.0.0.1:${(stall.address() as { port: number }).port}`;
    try {
      handedToNode.length = 0;
      const started = Date.now();
      const r = await run(
        openArgs(["--rpc", stallUrl, "--broadcast", "--yes", "--key-file", "/never-read.json"]),
        { QORSENTINEL_READ_TIMEOUT_MS: "500" },
        30_000,
      );
      assert.equal(r.code, 1, r.stderr);
      assert.ok(Date.now() - started < 25_000, "ended by the read deadline, not by the test");
      assert.match(r.stderr, /abort|time ?out/i);
      assert.doesNotMatch(r.stderr, /SUBMITTING/);
      assert.equal(handedToNode.length, 0);
    } finally {
      stall.closeAllConnections();
      await new Promise<void>((ok) => stall.close(() => ok()));
    }
  });

  test("broadcasting needs --broadcast, a key file and confirmation", async () => {
    const noFlag = await run(openArgs(["--key-file", "/nonexistent"]));
    assert.notEqual(noFlag.code, 0);
    assert.match(noFlag.stderr, /only for --broadcast/);
    const noKey = await run(openArgs(["--broadcast"]));
    assert.notEqual(noKey.code, 0);
    assert.match(noKey.stderr, /missing --key-file/);
    const unconfirmed = await run(openArgs(["--broadcast", "--key-file", "/nonexistent"]));
    assert.notEqual(unconfirmed.code, 0);
    assert.match(unconfirmed.stderr, /nothing was sent/);
    assert.ok(!/key file/.test(unconfirmed.stderr), "the key is not touched before confirmation");
    const wrongCommand = await run([
      "status",
      "--address",
      SENDER.evm,
      "--broadcast",
      ...endpoints(),
    ]);
    assert.notEqual(wrongCommand.code, 0);
  });

  test("--broadcast refuses a wrong-network --rpc before confirmation, key and signing", async () => {
    const keyPath = "/nonexistent/qorsentinel-key.json";
    for (const command of [openArgs(), ["close", "--address", SENDER.evm, ...endpoints()]]) {
      endpointChain = "qorechain-vladi";
      requests.length = 0;
      // --yes: nothing but the network check stands between this run and the key file
      const wrong = await run([...command, "--broadcast", "--yes", "--key-file", keyPath]);
      assert.notEqual(wrong.code, 0);
      assert.match(
        wrong.stderr,
        /broadcast endpoint is not qorechain-diana; nothing was signed or sent/,
      );
      assert.ok(!/About to BROADCAST/.test(wrong.stderr), "refused before the confirmation");
      assert.ok(!/key file/.test(wrong.stderr), "refused before the key file is touched");
      assert.ok(requests.includes("POST status"), "the endpoint was asked");
      assert.ok(!requests.some((r) => /broadcast_tx/.test(r)), "nothing was broadcast");

      // control: with the right network the same run gets past the check, to the key file
      endpointChain = "qorechain-diana";
      requests.length = 0;
      const right = await run([...command, "--broadcast", "--yes", "--key-file", keyPath]);
      assert.notEqual(right.code, 0);
      assert.match(right.stderr, /key file not found/);
      assert.ok(!requests.some((r) => /broadcast_tx/.test(r)));
    }
  });

  test("K1-F01 command line: a failed broadcast prints state and hash, on stdout and before the node answers", async () => {
    const dir = mkdtempSync(join(tmpdir(), "qs-testkey-"));
    try {
      const code = generatePqcRecoveryCode();
      const owner = unifiedAccountFromSeed(Uint8Array.from(randomBytes(32)), {
        recoveryCode: code,
      });
      const keyPath = join(dir, "relayer.json");
      writeFileSync(
        keyPath,
        JSON.stringify({
          role: "deployer",
          network: "qorechain-diana",
          privateKey: owner.privateKey,
          pqcRecoveryCode: code,
          cosmos: owner.cosmos,
        }),
        { mode: 0o600 },
      );
      const address = getAddress(owner.evm);
      const args = (command: string[]): string[] => [
        ...command,
        "--broadcast",
        "--yes",
        "--key-file",
        keyPath,
      ];
      const open = [
        "open",
        "--address",
        address,
        "--target",
        PROBE,
        "--blocks",
        "300",
        "--max-fee-gwei",
        "255",
        "--tx",
        "21000:1",
        ...endpoints(),
      ];

      for (const [mode, state, exit] of [
        ["network-error", "outcome-unknown", 3],
        ["checktx-refusal", "refused-before-execution", 1],
        ["other-hash-failure", "outcome-unknown", 3],
      ] as const) {
        broadcastMode = mode;
        handedToNode.length = 0;
        const r = await run(args(open));
        assert.equal(
          handedToNode.length,
          1,
          `${mode}: exactly one transaction reached the node\n${r.stderr}`,
        );
        const hash = createHash("sha256").update(handedToNode[0]!).digest("hex").toUpperCase();
        assert.equal(r.code, exit, r.stderr);
        const report = JSON.parse(r.stdout) as {
          sent: boolean;
          state: string;
          txHash: string;
          endpointReportedHash?: string;
        };
        assert.deepEqual([report.sent, report.state, report.txHash], [true, state, hash]);
        // SG2-M01: the endpoint's other hash is recorded separately and never replaces ours
        assert.equal(
          report.endpointReportedHash,
          mode === "other-hash-failure" ? OTHER_HASH : undefined,
        );
        assert.match(r.stderr, new RegExp(`SUBMITTING tx ${hash}`));
        assert.ok(!(r.stdout + r.stderr).includes(owner.privateKey.slice(2)));
        assert.ok(!(r.stdout + r.stderr).includes(code));
      }
    } finally {
      broadcastMode = "none";
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("check exits 2 when not ready and 0 when ready", async () => {
    const check = [
      "check",
      "--address",
      SENDER.evm,
      "--target",
      PROBE,
      "--max-fee-gwei",
      "255",
      "--tx",
      "21000:1",
      ...endpoints(),
    ];
    const none = await run(check);
    assert.equal(none.code, 2, none.stderr);
    windowBody = {
      found: true,
      live: true,
      opened_height: "100",
      expiry_height: "400",
      max_txs: "5",
      used_txs: "0",
      max_value: "2000000",
      used_value: "0",
      remaining_blocks: "200",
      remaining_txs: "5",
      remaining_value: "2000000",
      native_only: false,
      allowed_targets: [PROBE.toLowerCase()],
    };
    const ready = await run(check);
    windowBody = { found: false, live: false };
    assert.equal(ready.code, 0, ready.stderr);
    assert.match(ready.stdout, /"ready": true/);
  });

  test("close is a dry run; classify explains a message", async () => {
    const r = await run(["close", "--address", SENDER.evm, ...endpoints()]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /nothing \(no window\)/);
    const c = await run([
      "classify",
      "--message",
      "account q has no open EVM authorisation window",
    ]);
    assert.match(c.stdout, /"kind": "no-window"/);
  });
});
