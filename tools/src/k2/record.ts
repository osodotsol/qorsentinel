// The two inputs of the K2 gate. The PLAN is what the owner intends (never read from the chain); the RECORD is what
// the orchestrator wrote while deploying. Neither is trusted: every item is verified against the chain, the pinned
// build and the guardian's fingerprint. Parsing is strict: an unknown or missing field aborts.
// TC-D04 / INV-20: the plan cannot name a lock; the lock address comes only from the deployment record.
import { getAddress, isAddress, type Address, type Hex } from "viem";
import type { SignedApproval } from "../approve.js";
import { K2Error } from "./error.js";

/**
 * The vault owner that marks a DISPOSABLE demonstration stack on chain (ADR-22). The demonstration sender requires
 * it; the K2 gate refuses it, so neither tool can take the other's stack.
 */
export const DEMO_MARKER_OWNER: Address = "0x00000000000000000000000000000000de300001";
export const PLAN_SCHEMA = "qorsentinel.k2-plan/v1";
export const RECORD_SCHEMA = "qorsentinel.k2-record/v1";

export interface K2Plan {
  schema: typeof PLAN_SCHEMA;
  deployer: Address;
  guardian: Address;
  vaultOwner: Address;
  /** The cap the rehearsal's `initializeV2` sets, in wei, decimal. */
  depositCap: string;
}

export const CREATED = ["v1", "v2", "proxy", "lock", "twinProxy", "twinLock"] as const;
export type Created = (typeof CREATED)[number];

export interface Creation {
  address: Address;
  txHash: Hex;
}

/** The twin's state recorded BEFORE the rehearsal upgrade was submitted (K2-4). */
export interface TwinV1Snapshot {
  block: string;
  nonce: string;
  version: string;
  initializedVersion: string;
  implementation: Address;
  owner: Address;
  totalDeposits: string;
  balance: string;
}

export interface K2Record {
  schema: typeof RECORD_SCHEMA;
  creations: Record<Created, Creation>;
  proxyAdmin: Address;
  twinProxyAdmin: Address;
  twinV1: TwinV1Snapshot;
  approval: SignedApproval;
  rehearsalTxHash: Hex;
}

const DECIMAL = /^(0|[1-9][0-9]{0,77})$/;

function exact(name: string, v: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) {
    throw new K2Error("K2-X", `${name}: missing or not an object`);
  }
  const got = Object.keys(v).sort().join();
  if (got !== [...keys].sort().join()) {
    throw new K2Error(
      "K2-X",
      `${name}: unexpected or missing fields (expected ${keys.join(", ")})`,
    );
  }
  return v as Record<string, unknown>;
}
function address(name: string, v: unknown): Address {
  if (typeof v !== "string" || !isAddress(v, { strict: false }) || BigInt(v) === 0n) {
    throw new K2Error("K2-X", `${name}: not a non-zero address`);
  }
  return getAddress(v.toLowerCase());
}
function hash(name: string, v: unknown): Hex {
  if (typeof v !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(v)) {
    throw new K2Error("K2-X", `${name}: not a transaction hash`);
  }
  return v.toLowerCase() as Hex;
}
function decimal(name: string, v: unknown): string {
  if (typeof v !== "string" || !DECIMAL.test(v)) {
    throw new K2Error("K2-X", `${name}: not a canonical decimal`);
  }
  return v;
}

export function parsePlan(value: unknown): K2Plan {
  const p = exact("plan", value, ["schema", "deployer", "guardian", "vaultOwner", "depositCap"]);
  if (p["schema"] !== PLAN_SCHEMA) throw new K2Error("K2-X", "plan: unknown schema");
  const plan: K2Plan = {
    schema: PLAN_SCHEMA,
    deployer: address("plan.deployer", p["deployer"]),
    guardian: address("plan.guardian", p["guardian"]),
    vaultOwner: address("plan.vaultOwner", p["vaultOwner"]),
    depositCap: decimal("plan.depositCap", p["depositCap"]),
  };
  if (plan.vaultOwner.toLowerCase() === DEMO_MARKER_OWNER.toLowerCase()) {
    throw new K2Error("K2-X", "plan: the vault owner is the demonstration marker (ADR-22)");
  }
  if (plan.deployer === plan.guardian) {
    throw new K2Error("K2-X", "plan: the guardian must not be the deployer");
  }
  return plan;
}

export function parseRecord(value: unknown): K2Record {
  const r = exact("record", value, [
    "schema",
    "creations",
    "proxyAdmin",
    "twinProxyAdmin",
    "twinV1",
    "approval",
    "rehearsalTxHash",
  ]);
  if (r["schema"] !== RECORD_SCHEMA) throw new K2Error("K2-X", "record: unknown schema");
  const created = exact("record.creations", r["creations"], CREATED);
  const creations = Object.fromEntries(
    CREATED.map((k) => {
      const c = exact(`record.creations.${k}`, created[k], ["address", "txHash"]);
      return [k, { address: address(k, c["address"]), txHash: hash(`${k}.txHash`, c["txHash"]) }];
    }),
  ) as Record<Created, Creation>;
  const s = exact("record.twinV1", r["twinV1"], [
    "block",
    "nonce",
    "version",
    "initializedVersion",
    "implementation",
    "owner",
    "totalDeposits",
    "balance",
  ]);
  if (typeof s["version"] !== "string") throw new K2Error("K2-X", "twinV1.version missing");
  if (typeof r["approval"] !== "object" || r["approval"] === null) {
    throw new K2Error("K2-X", "record.approval: the signed rehearsal approval is missing");
  }
  const record: K2Record = {
    schema: RECORD_SCHEMA,
    creations,
    proxyAdmin: address("record.proxyAdmin", r["proxyAdmin"]),
    twinProxyAdmin: address("record.twinProxyAdmin", r["twinProxyAdmin"]),
    twinV1: {
      block: decimal("twinV1.block", s["block"]),
      nonce: decimal("twinV1.nonce", s["nonce"]),
      version: s["version"],
      initializedVersion: decimal("twinV1.initializedVersion", s["initializedVersion"]),
      implementation: address("twinV1.implementation", s["implementation"]),
      owner: address("twinV1.owner", s["owner"]),
      totalDeposits: decimal("twinV1.totalDeposits", s["totalDeposits"]),
      balance: decimal("twinV1.balance", s["balance"]),
    },
    approval: r["approval"] as SignedApproval,
    rehearsalTxHash: hash("record.rehearsalTxHash", r["rehearsalTxHash"]),
  };
  const all = [
    ...CREATED.map((k) => record.creations[k].address),
    record.proxyAdmin,
    record.twinProxyAdmin,
  ];
  if (new Set(all).size !== all.length) {
    throw new K2Error("K2-X", "record: two roles share one address");
  }
  return record;
}
