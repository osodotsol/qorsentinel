// Arming checks (ARCHITECTURE §5.3, INV-20; SG2-M04). Read-only: this module never signs or sends anything. It
// decides whether `ProxyAdmin.transferOwnership(lock)` may be sent. That transfer is irreversible, so every check
// fails closed and every check of one decision runs against ONE pinned block.
//
// Why a rehearsal twin: before the transfer the real lock answers `AdminNotOwnedByLock` before any precompile call
// (its owner pre-check, kept on purpose), so an invalid-signature call cannot prove that it reaches `pqcVerify`. The
// twin R is a second lock with the same build, guardian and key pin, bound to a THROWAWAY proxy that is armed first.
// R proves the code, key and precompiles in the armed state; the real lock's own bindings are proven by reads. After
// the real transfer the same invalid-signature call is repeated against the real lock (ARM-11).
//
// The RPC endpoint is untrusted (T-31): the record lists the block of every read for an independent cross-check.
import {
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  keccak256,
  parseAbi,
  toFunctionSelector,
  type Address,
  type Hex,
} from "viem";
import { DIANA_EVM_CHAIN_ID, PQC_KEY_STATUS_ADDRESS } from "./chain.js";
import { boundedFetch } from "./window/native.js";

export const IMPLEMENTATION_SLOT: Hex =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
export const ADMIN_SLOT: Hex = "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";
/** ERC-7201 slot of OpenZeppelin `Initializable` (ARM-6). */
export const INITIALIZABLE_SLOT: Hex =
  "0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00";
const UINT64_MAX = (1n << 64n) - 1n;
const ML_DSA_87_PUBLIC_KEY_BYTES = 2592;
const ML_DSA_87_SIGNATURE_BYTES = 4627;
/** Never expires, so the probe call cannot stop at the deadline check. */
const FAR_DEADLINE = 1n << 255n;

export const ADMIN_NOT_OWNED_BY_LOCK = toFunctionSelector("AdminNotOwnedByLock()");
export const INVALID_PQC_SIGNATURE = toFunctionSelector("InvalidPqcSignature()");

const LOCK_ABI = parseAbi([
  "function guardian() view returns (address)",
  "function guardianKeyHash() view returns (bytes32)",
  "function proxy() view returns (address)",
  "function proxyAdmin() view returns (address)",
  "function expectedChainId() view returns (uint256)",
  "function nonce() view returns (uint256)",
  "function status() view returns (bool adminOwnedByLock, bool precompileLive, bool keyRegistered, uint8 algorithmId, bool keyProven, uint256 keyLength, bool keyMatchesPin, uint256 currentNonce)",
  "function executeUpgrade(address implementation, bytes data, uint256 deadline, bytes mldsaSignature)",
]);
const OTHER_ABI = parseAbi([
  "function owner() view returns (address)",
  "function UPGRADE_INTERFACE_VERSION() view returns (string)",
  "function version() view returns (string)",
  "function pqcKeyStatus(address account) view returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)",
]);

export class ArmingError extends Error {
  override name = "ArmingError";
  constructor(
    /** The failed check, e.g. "ARM-4". */
    readonly check: string,
    message: string,
  ) {
    super(`${check}: ${message}. Do NOT transfer ownership`);
  }
}

export type CallResult = { reverted: false; data: Hex } | { reverted: true; data: Hex | undefined };

export interface ArmingReader {
  chainId(): Promise<bigint>;
  blockNumber(): Promise<bigint>;
  /** eth_call at `block`. A revert returns its revert data, or undefined if the node gave none. */
  call(from: Address, to: Address, data: Hex, block: bigint): Promise<CallResult>;
  storageAt(address: Address, slot: Hex, block: bigint): Promise<Hex>;
  code(address: Address, block: bigint): Promise<Hex>;
}

/** A local build artifact: runtime bytecode and where its immutables sit (forge `deployedBytecode`). */
export interface Artifact {
  runtime: Hex;
  immutableReferences?: Record<string, { start: number; length: number }[]>;
}

export interface Build {
  lock: Artifact;
  proxy: Artifact;
  proxyAdmin: Artifact;
}

export interface ArmingPlan {
  /** Where the lock address came from: the deployment record, never typed in (INV-20, TC-D04). */
  lock: Address;
  guardian: Address;
  /** From the guardian's fingerprint file (INV-19e), not from the chain. */
  guardianKeyHash: Hex;
  proxy: Address;
  proxyAdmin: Address;
  /** The account that owns the ProxyAdmin until the transfer. */
  deployer: Address;
  /** The implementation installed in the proxy now, and its local build. */
  implementation: Address;
  implementation_runtime: Hex;
  /** `version()` through the proxy, and the business owner after initialisation (ARM-6). */
  version: string;
  /** ARM-6: the proxy's `Initializable` version (1 after V1's initializer; 2 after V2's reinitializer). */
  initializedVersion: bigint;
  vaultOwner: Address;
  /** ARM-5b: the preflight hazard scan of the installed implementation (CI-1…CI-4). Absent means not done. */
  preflight?: { passed: true; reference: string };
}

export interface CheckRecord {
  check: string;
  detail: string;
}

export interface ArmingRecord {
  chainId: string;
  block: string;
  /** Raw words of the slots that must not change across the transfer (ARM-10). */
  slots: { admin: Hex; implementation: Hex; initializable: Hex };
  checks: CheckRecord[];
}

// ------------------------------------------------------------------------------------------------- reader

/** JSON-RPC reader with bounded requests. http is accepted only for localhost. */
export function rpcArmingReader(rpcUrl: string, timeoutMs = 60_000): ArmingReader {
  const url = new URL(rpcUrl);
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol !== "https:" && !local) throw new Error("RPC URL must be https");
  const f = boundedFetch(timeoutMs);
  let id = 0;
  const rpc = async (
    method: string,
    params: unknown[],
  ): Promise<{ result?: unknown; error?: unknown }> => {
    const res = await f(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
      redirect: "error", // a redirect could silently turn one source into another
    });
    if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
    return (await res.json()) as { result?: unknown; error?: unknown };
  };
  const hexResult = async (method: string, params: unknown[]): Promise<Hex> => {
    const { result, error } = await rpc(method, params);
    if (error !== undefined || typeof result !== "string" || !/^0x[0-9a-fA-F]*$/.test(result)) {
      throw new Error(`${method}: no valid result`);
    }
    return result as Hex;
  };
  const tag = (block: bigint): string => `0x${block.toString(16)}`;
  return {
    chainId: async () => BigInt(await hexResult("eth_chainId", [])),
    blockNumber: async () => BigInt(await hexResult("eth_blockNumber", [])),
    storageAt: (address, slot, block) => hexResult("eth_getStorageAt", [address, slot, tag(block)]),
    code: (address, block) => hexResult("eth_getCode", [address, tag(block)]),
    call: async (from, to, data, block) => {
      const { result, error } = await rpc("eth_call", [{ from, to, data }, tag(block)]);
      if (error === undefined) {
        if (typeof result !== "string" || !/^0x[0-9a-fA-F]*$/.test(result)) {
          throw new Error("eth_call: no valid result");
        }
        return { reverted: false, data: result as Hex };
      }
      const raw = (error as { data?: unknown }).data;
      const revert =
        typeof raw === "string" && /^0x[0-9a-fA-F]*$/.test(raw) ? (raw as Hex) : undefined;
      return { reverted: true, data: revert };
    },
  };
}

// ------------------------------------------------------------------------------------------------- helpers

/** Runtime equality with the immutable positions (and only those) masked. Fails closed on any malformed input. */
export function maskedRuntimeEqual(onChain: Hex, build: Artifact): boolean {
  const a = onChain.toLowerCase().slice(2);
  const b = build.runtime.toLowerCase().slice(2);
  if (a.length !== b.length || a.length === 0) return false;
  const masked = new Uint8Array(b.length / 2);
  for (const refs of Object.values(build.immutableReferences ?? {})) {
    for (const { start, length } of refs) {
      if (start < 0 || length <= 0 || start + length > masked.length) return false;
      masked.fill(1, start, start + length);
    }
  }
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] === 0 && a.slice(2 * i, 2 * i + 2) !== b.slice(2 * i, 2 * i + 2)) return false;
  }
  return true;
}

/**
 * The value of each immutable in on-chain code, read at the build's immutable positions (every reference of one
 * immutable must hold the same 32-byte word). Undefined on any malformed or inconsistent input: fail closed.
 */
export function immutableValues(onChain: Hex, build: Artifact): Map<string, Hex> | undefined {
  const code = onChain.toLowerCase().slice(2);
  if (code.length !== build.runtime.length - 2) return undefined;
  const values = new Map<string, Hex>();
  for (const [id, refs] of Object.entries(build.immutableReferences ?? {})) {
    let value: string | undefined;
    for (const { start, length } of refs) {
      if (length !== 32 || start < 0 || 2 * (start + length) > code.length) return undefined;
      const v = code.slice(2 * start, 2 * (start + length));
      if (value !== undefined && v !== value) return undefined;
      value = v;
    }
    if (value === undefined) return undefined;
    values.set(id, `0x${value}`);
  }
  return values;
}

function word(hex: Hex): bigint {
  if (!/^0x[0-9a-fA-F]{1,64}$/.test(hex)) throw new Error("not a storage word");
  return BigInt(hex);
}

function slotAddress(hex: Hex): Address | undefined {
  const w = word(hex);
  if (w >> 160n !== 0n) return undefined;
  return getAddress(`0x${w.toString(16).padStart(40, "0")}`);
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** A deterministic, non-zero 4627-byte "signature" that no guardian produced. */
function junkSignature(seed: Hex): Hex {
  let out = "";
  let h = keccak256(seed);
  while (out.length < ML_DSA_87_SIGNATURE_BYTES * 2) {
    out += h.slice(2);
    h = keccak256(h);
  }
  return `0x${out.slice(0, ML_DSA_87_SIGNATURE_BYTES * 2)}`;
}

class Run {
  readonly checks: CheckRecord[] = [];
  constructor(
    readonly r: ArmingReader,
    readonly block: bigint,
    readonly label: string,
  ) {}

  pass(check: string, detail: string): void {
    this.checks.push({ check: `${check} (${this.label})`, detail });
  }

  fail(check: string, message: string): never {
    throw new ArmingError(`${check} (${this.label})`, message);
  }

  async view<T>(
    abi: typeof LOCK_ABI | typeof OTHER_ABI,
    to: Address,
    fn: string,
    args: unknown[] = [],
  ): Promise<T> {
    const data = encodeFunctionData({ abi, functionName: fn, args } as never);
    const res = await this.r.call(to, to, data, this.block);
    if (res.reverted) this.fail("read", `${fn}() reverted on ${to}`);
    if (res.data === "0x") this.fail("read", `${fn}() returned nothing on ${to}`);
    return decodeFunctionResult({ abi, functionName: fn, data: res.data } as never) as T;
  }

  /** eth_call of executeUpgrade with a junk signature; returns the complete revert data (lower case). */
  async probeExecute(lock: Address, from: Address, implementation: Address): Promise<Hex> {
    const data = encodeFunctionData({
      abi: LOCK_ABI,
      functionName: "executeUpgrade",
      args: [
        implementation,
        "0x",
        FAR_DEADLINE,
        junkSignature(`${lock}${this.block.toString(16)}`),
      ],
    });
    const res = await this.r.call(from, lock, data, this.block);
    if (!res.reverted) this.fail("probe", "executeUpgrade with a junk signature did NOT revert");
    if (res.data === undefined || res.data.length < 10) {
      this.fail("probe", "executeUpgrade reverted without a readable reason");
    }
    return res.data.toLowerCase() as Hex;
  }
}

/**
 * True only if revert data is EXACTLY the given argument-free custom error: its 4-byte selector and nothing else
 * (SG2R R-M04-C). The lock's errors probed here take no arguments, so anything longer is not that error.
 */
export function isExactError(data: Hex, selector: Hex): boolean {
  return data.toLowerCase() === selector.toLowerCase();
}

/** Revert data for a message, bounded. */
const shown = (data: Hex): string => (data.length > 74 ? `${data.slice(0, 74)}…` : data);

type Status = readonly [boolean, boolean, boolean, number, boolean, bigint, boolean, bigint];

// ------------------------------------------------------------------------------------------------- checks

/** ARM-1…ARM-7 for one lock/proxy pair. `expectedOwner` is the ProxyAdmin owner the state must show. */
async function bindings(
  run: Run,
  plan: ArmingPlan,
  build: Build,
  expectedOwner: Address,
): Promise<ArmingRecord["slots"]> {
  const r = run.r;
  // ARM-1
  if ((await r.chainId()) !== DIANA_EVM_CHAIN_ID) run.fail("ARM-1", "the node is not chain 9800");
  if ((await run.view<bigint>(LOCK_ABI, plan.lock, "expectedChainId")) !== DIANA_EVM_CHAIN_ID) {
    run.fail("ARM-1", "the lock's expectedChainId is not 9800");
  }
  run.pass("ARM-1", "eth_chainId and expectedChainId are 9800");

  // ARM-2: the lock's bindings equal the PLAN, not merely each other
  const got = {
    guardian: await run.view<Address>(LOCK_ABI, plan.lock, "guardian"),
    guardianKeyHash: await run.view<Hex>(LOCK_ABI, plan.lock, "guardianKeyHash"),
    proxy: await run.view<Address>(LOCK_ABI, plan.lock, "proxy"),
    proxyAdmin: await run.view<Address>(LOCK_ABI, plan.lock, "proxyAdmin"),
  };
  for (const k of ["guardian", "guardianKeyHash", "proxy", "proxyAdmin"] as const) {
    if (!same(got[k], plan[k]))
      run.fail("ARM-2", `lock.${k}() is ${got[k]}, the plan says ${plan[k]}`);
  }
  if (same(plan.guardian, plan.deployer)) run.fail("ARM-2", "the guardian is the deployer");
  run.pass("ARM-2", "guardian, key hash, proxy and ProxyAdmin equal the plan");

  // ARM-3: the lock, proxy and ProxyAdmin run the local build
  if (!maskedRuntimeEqual(await r.code(plan.lock, run.block), build.lock)) {
    run.fail("ARM-3", "the lock's runtime code differs from the local build");
  }
  run.pass("ARM-3", "lock runtime equals the local build (immutables masked)");

  // ARM-4: the proxy's real admin is the bound ProxyAdmin, both are the pinned OZ build, owner as expected
  const adminWord = await r.storageAt(plan.proxy, ADMIN_SLOT, run.block);
  const admin = slotAddress(adminWord);
  if (admin === undefined || !same(admin, plan.proxyAdmin)) {
    run.fail("ARM-4", `the proxy's admin slot holds ${adminWord}, not the bound ProxyAdmin`);
  }
  const proxyCode = await r.code(plan.proxy, run.block);
  if (!maskedRuntimeEqual(proxyCode, build.proxy)) {
    run.fail("ARM-4", "the proxy's runtime code differs from the pinned OpenZeppelin build");
  }
  // SG2R R-M04-A: OZ v5's proxy obeys its IMMUTABLE admin (set at construction), not the slot, which an earlier
  // implementation could have rewritten. The pinned build has exactly one immutable: that admin.
  const immutables = immutableValues(proxyCode, build.proxy);
  const effective = immutables?.size === 1 ? [...immutables.values()][0] : undefined;
  if (effective === undefined || slotAddress(effective) === undefined) {
    run.fail("ARM-4", "cannot read the proxy's immutable admin from its code and the pinned build");
  }
  if (!same(slotAddress(effective)!, plan.proxyAdmin)) {
    run.fail(
      "ARM-4",
      `the proxy's immutable admin is ${slotAddress(effective)}, not the bound ProxyAdmin`,
    );
  }
  if (!maskedRuntimeEqual(await r.code(plan.proxyAdmin, run.block), build.proxyAdmin)) {
    run.fail("ARM-4", "the ProxyAdmin's runtime code differs from the pinned OpenZeppelin build");
  }
  const owner = await run.view<Address>(OTHER_ABI, plan.proxyAdmin, "owner");
  if (!same(owner, expectedOwner))
    run.fail("ARM-4", `ProxyAdmin.owner() is ${owner}, expected ${expectedOwner}`);
  if (
    (await run.view<string>(OTHER_ABI, plan.proxyAdmin, "UPGRADE_INTERFACE_VERSION")) !== "5.0.0"
  ) {
    run.fail("ARM-4", "ProxyAdmin.UPGRADE_INTERFACE_VERSION() is not 5.0.0");
  }
  run.pass("ARM-4", `admin slot = immutable admin = ProxyAdmin; OZ builds match; owner ${owner}`);

  // ARM-5: installed implementation
  const implWord = await r.storageAt(plan.proxy, IMPLEMENTATION_SLOT, run.block);
  const impl = slotAddress(implWord);
  if (impl === undefined || !same(impl, plan.implementation)) {
    run.fail(
      "ARM-5",
      `the proxy's implementation slot holds ${implWord}, not ${plan.implementation}`,
    );
  }
  if (
    keccak256(await r.code(plan.implementation, run.block)) !==
    keccak256(plan.implementation_runtime)
  ) {
    run.fail("ARM-5", "the installed implementation's code differs from the local build");
  }
  if ((await run.view<string>(OTHER_ABI, plan.proxy, "version")) !== plan.version) {
    run.fail("ARM-5", "version() through the proxy differs from the plan");
  }
  if (plan.preflight?.passed !== true) {
    run.fail(
      "ARM-5b",
      "no passing preflight hazard scan (CI-1…CI-4) is recorded for the installed implementation",
    );
  }
  run.pass(
    "ARM-5",
    `implementation ${impl} matches the local build; ARM-5b: ${plan.preflight.reference}`,
  );

  // ARM-6: initialisation state of the proxy and of the implementation itself
  const initWord = await r.storageAt(plan.proxy, INITIALIZABLE_SLOT, run.block);
  const init = word(initWord);
  if (
    plan.initializedVersion < 1n ||
    (init & UINT64_MAX) !== plan.initializedVersion ||
    init >> 64n !== 0n
  ) {
    run.fail(
      "ARM-6",
      `the proxy's Initializable slot is ${initWord}: expected version ${plan.initializedVersion}, not initialising`,
    );
  }
  const implInit = word(await r.storageAt(plan.implementation, INITIALIZABLE_SLOT, run.block));
  if ((implInit & UINT64_MAX) !== UINT64_MAX || implInit >> 64n !== 0n) {
    run.fail("ARM-6", "the implementation's own initializers are not disabled");
  }
  const vaultOwner = await run.view<Address>(OTHER_ABI, plan.proxy, "owner");
  if (!same(vaultOwner, plan.vaultOwner))
    run.fail("ARM-6", `the vault's owner is ${vaultOwner}, not the plan's`);
  run.pass(
    "ARM-6",
    `proxy initialised (version ${plan.initializedVersion}); implementation initializers disabled; owner as planned`,
  );

  // ARM-7: the registry holds exactly the fingerprinted key for the guardian
  const ks = await run.view<readonly [boolean, number, Hex, boolean]>(
    OTHER_ABI,
    PQC_KEY_STATUS_ADDRESS,
    "pqcKeyStatus",
    [plan.guardian],
  );
  if (!ks[0] || ks[1] !== 1 || !ks[3])
    run.fail("ARM-7", "the guardian's key is not registered, ML-DSA-87 and proven");
  if ((ks[2].length - 2) / 2 !== ML_DSA_87_PUBLIC_KEY_BYTES)
    run.fail("ARM-7", "the registered key is not 2592 bytes");
  if (!same(keccak256(ks[2]), plan.guardianKeyHash)) {
    run.fail("ARM-7", "the registered key's hash differs from the guardian's fingerprint");
  }
  run.pass("ARM-7", "registry key = fingerprint, registered, ML-DSA-87, proven");
  return { admin: adminWord, implementation: implWord, initializable: initWord };
}

async function statusCheck(run: Run, plan: ArmingPlan, armed: boolean): Promise<void> {
  const s = await run.view<Status>(LOCK_ABI, plan.lock, "status");
  const [adminOwnedByLock, live, registered, alg, proven, len, matches] = s;
  if (!live || !registered || alg !== 1 || !proven || len !== 2592n || !matches) {
    run.fail(
      "ARM-8",
      "status() is not green (live, registered, ML-DSA-87, proven, 2592 bytes, matches pin)",
    );
  }
  if (adminOwnedByLock !== armed) {
    run.fail("ARM-8", `status().adminOwnedByLock is ${adminOwnedByLock}, expected ${armed}`);
  }
  run.pass("ARM-8", `status() green; adminOwnedByLock ${armed}`);
}

/**
 * Before the transfer, for the REAL lock: ARM-1…ARM-8, and ARM-8b (the lock is unarmed and stops at its owner
 * pre-check). ARM-8b deliberately does not claim that the signature path was reached: that is ARM-9 (twin).
 */
export async function checkBeforeTransfer(
  r: ArmingReader,
  plan: ArmingPlan,
  build: Build,
  block?: bigint,
): Promise<ArmingRecord> {
  const run = new Run(r, block ?? (await r.blockNumber()), "deployment");
  const slots = await bindings(run, plan, build, plan.deployer);
  await statusCheck(run, plan, false);
  const sel = await run.probeExecute(plan.lock, plan.deployer, plan.implementation);
  if (!isExactError(sel, ADMIN_NOT_OWNED_BY_LOCK))
    run.fail(
      "ARM-8b",
      `a junk approval reverted with ${shown(sel)}, not exactly AdminNotOwnedByLock()`,
    );
  run.pass("ARM-8b", "unarmed: a junk approval stops at the owner pre-check (AdminNotOwnedByLock)");
  return {
    chainId: DIANA_EVM_CHAIN_ID.toString(),
    block: run.block.toString(),
    slots,
    checks: run.checks,
  };
}

/**
 * ARM-9, the rehearsal twin: same build, guardian and key pin as the real lock, bound to a different, throwaway
 * proxy whose ProxyAdmin it already owns. A junk approval must reach `pqcVerify` and be refused there
 * (InvalidPqcSignature), and a genuine guardian approval of a rehearsal upgrade must have been executed (nonce 1,
 * implementation changed): the full signature path with the real key, in a mined transaction, before the real
 * transfer. Its approval is bound to the twin's address and cannot be used on the real lock (INV-05).
 */
export async function checkRehearsal(
  r: ArmingReader,
  twin: ArmingPlan,
  real: ArmingPlan,
  build: Build,
  block?: bigint,
): Promise<ArmingRecord> {
  const run = new Run(r, block ?? (await r.blockNumber()), "rehearsal twin");
  if (!same(twin.guardian, real.guardian) || !same(twin.guardianKeyHash, real.guardianKeyHash)) {
    run.fail("ARM-9", "the twin must use the real guardian and key pin");
  }
  for (const k of ["lock", "proxy", "proxyAdmin"] as const) {
    if (same(twin[k], real[k]))
      run.fail(
        "ARM-9",
        `the twin must not share the real ${k}: rehearse on throwaway contracts only`,
      );
  }
  const slots = await bindings(run, twin, build, twin.lock);
  await statusCheck(run, twin, true);
  const sel = await run.probeExecute(twin.lock, twin.deployer, twin.implementation);
  if (!isExactError(sel, INVALID_PQC_SIGNATURE)) {
    run.fail(
      "ARM-9",
      `a junk approval reverted with ${shown(sel)}, not exactly InvalidPqcSignature(): the signature path is not proven`,
    );
  }
  run.pass(
    "ARM-9",
    "armed twin: a junk approval reaches pqcVerify and is refused (InvalidPqcSignature)",
  );
  if ((await run.view<bigint>(LOCK_ABI, twin.lock, "nonce")) !== 1n) {
    run.fail(
      "ARM-9c",
      "no genuine rehearsal approval has been executed through the twin (nonce is not 1)",
    );
  }
  run.pass(
    "ARM-9c",
    `a guardian approval was executed through the twin; its proxy now runs ${twin.implementation}`,
  );
  return {
    chainId: DIANA_EVM_CHAIN_ID.toString(),
    block: run.block.toString(),
    slots,
    checks: run.checks,
  };
}

/**
 * The gate: returns only if the real lock and the twin pass at the same block. The caller may then send
 * `transferOwnership(lock)` from the deployer, and must run `checkAfterTransfer` next.
 */
export async function armingGate(
  r: ArmingReader,
  plan: ArmingPlan,
  twin: ArmingPlan,
  build: Build,
): Promise<{ deployment: ArmingRecord; rehearsal: ArmingRecord }> {
  const block = await r.blockNumber();
  const rehearsal = await checkRehearsal(r, twin, plan, build, block);
  const deployment = await checkBeforeTransfer(r, plan, build, block);
  return { deployment, rehearsal };
}

/**
 * After the transfer: ARM-10 (owner is the lock, slots unchanged, status green and armed) and ARM-11 (the deployed
 * lock's own signature path: a junk approval is refused by pqcVerify). A failure here comes AFTER the irreversible
 * step: record it as a failed arming; it cannot be undone (ARCHITECTURE §5.3, residual risks).
 */
export async function checkAfterTransfer(
  r: ArmingReader,
  plan: ArmingPlan,
  build: Build,
  before: ArmingRecord,
): Promise<ArmingRecord> {
  const run = new Run(r, await r.blockNumber(), "after transfer");
  if (run.block <= BigInt(before.block))
    run.fail("ARM-10", "the read block is not after the pre-transfer run");
  const slots = await bindings(run, plan, build, plan.lock);
  for (const k of ["admin", "implementation", "initializable"] as const) {
    if (slots[k].toLowerCase() !== before.slots[k].toLowerCase())
      run.fail("ARM-10", `the ${k} slot changed`);
  }
  await statusCheck(run, plan, true);
  run.pass("ARM-10", "ProxyAdmin owned by the lock; slots unchanged");
  const sel = await run.probeExecute(plan.lock, plan.deployer, plan.implementation);
  if (!isExactError(sel, INVALID_PQC_SIGNATURE))
    run.fail(
      "ARM-11",
      `a junk approval reverted with ${shown(sel)}, not exactly InvalidPqcSignature()`,
    );
  run.pass(
    "ARM-11",
    "the deployed lock refuses a junk approval at pqcVerify (InvalidPqcSignature)",
  );
  return {
    chainId: DIANA_EVM_CHAIN_ID.toString(),
    block: run.block.toString(),
    slots,
    checks: run.checks,
  };
}
