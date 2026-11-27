// Shared helpers for the milestone-I tests: throwaway key files, a fake chain, a local JSON-RPC server and a CLI
// runner. Every key here is generated for one test run, lives in a private temp directory and is deleted after it.
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  evmToQor,
  generatePqcRecoveryCode,
  pqcKeyFromRecoveryCode,
  pqcRecoveryCodeFromSecret,
} from "@qorechain/sdk";
import {
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionResult,
  getAddress,
  keccak256,
  parseAbiParameters,
  type Address,
  type Hex,
} from "viem";
import { upgradeMessage, toHexBytes } from "../src/approval-message.js";
import { LOCK_ABI } from "../src/approve.js";
import { type ChainReader, PQC_KEY_STATUS_ADDRESS } from "../src/chain.js";

export const TOOLS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export interface TestKey {
  dir: string;
  path: string;
  code: string;
  fakeClassicalKey: string;
  cosmos: string;
  evm: Address;
  publicKey: Uint8Array;
  secretKey: Uint8Array;
  cleanup(): void;
}

/**
 * @param fixedLabel derive the throwaway key from this public label instead of randomness, for deterministic local-node
 *        runs. Such a key is public by construction: use it only against a local node, never on any network.
 */
export function makeTestKey(overrides: Record<string, unknown> = {}, fixedLabel?: string): TestKey {
  const bytes = (purpose: string, length: number): Buffer =>
    fixedLabel === undefined
      ? randomBytes(length)
      : createHash("sha256").update(`${fixedLabel}|${purpose}`).digest().subarray(0, length);
  const dir = mkdtempSync(join(tmpdir(), "qs-testkey-"));
  const path = join(dir, "guardian-test.json");
  const evm = getAddress("0x" + bytes("address", 20).toString("hex"));
  const cosmos = evmToQor(evm);
  const code =
    fixedLabel === undefined
      ? generatePqcRecoveryCode()
      : pqcRecoveryCodeFromSecret(Uint8Array.from(bytes("recovery", 32)));
  const { publicKey, secretKey } = pqcKeyFromRecoveryCode(code, cosmos);
  // A random stand-in for the classical key field, only to prove the tools never read it out.
  const fakeClassicalKey = "0x" + bytes("classical-stand-in", 32).toString("hex");
  const record = {
    role: "guardian-test",
    network: "qorechain-diana",
    privateKey: fakeClassicalKey,
    pqcRecoveryCode: code,
    cosmos,
    evm,
    ...overrides,
  };
  writeFileSync(path, JSON.stringify(record, null, 2), { mode: 0o600 });
  return {
    dir,
    path,
    code,
    fakeClassicalKey,
    cosmos,
    evm,
    publicKey,
    secretKey,
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

/** Every spelling of the secrets that must never appear in output. */
export function secretStrings(k: TestKey): string[] {
  const codeBare = k.code.replace(/[-\s]/g, "");
  const groups = k.code.split("-").slice(1);
  const sk = Buffer.from(k.secretKey);
  return [
    k.code,
    codeBare,
    codeBare.slice(4),
    ...groups.slice(0, 3).map((_, i) => groups.slice(i, i + 3).join("-")),
    k.fakeClassicalKey.slice(2),
    sk.subarray(32, 64).toString("hex"),
    sk.subarray(32, 64).toString("base64").slice(0, 40),
    sk.subarray(128, 160).toString("hex"),
  ].filter((s) => s.length >= 12);
}

export interface FakeChain {
  chainId: bigint;
  now: bigint;
  lock: Address;
  proxy: Address;
  implementation: Address;
  implementationCode: Hex;
  guardian: Address;
  guardianKeyHash: Hex;
  nonce: bigint;
  /** If true, the lock reports a message that differs from the canonical one. */
  tamperMessage?: boolean;
  keyStatusRaw?: Hex;
}

export function fakeChain(key: TestKey, overrides: Partial<FakeChain> = {}): FakeChain {
  return {
    chainId: 9800n,
    now: BigInt(Math.floor(Date.now() / 1000)),
    lock: getAddress("0x1000000000000000000000000000000000000001"),
    proxy: getAddress("0x1000000000000000000000000000000000000002"),
    implementation: getAddress("0x1000000000000000000000000000000000000004"),
    implementationCode: "0x60006000fd",
    guardian: key.evm,
    guardianKeyHash: keccak256(key.publicKey),
    nonce: 0n,
    ...overrides,
  };
}

export function keyStatusReturn(
  registered: boolean,
  algorithmId: number,
  publicKey: Hex,
  proven: boolean,
): Hex {
  return encodeAbiParameters(parseAbiParameters("bool, uint8, bytes, bool"), [
    registered,
    algorithmId,
    publicKey,
    proven,
  ]);
}

function ethCall(c: FakeChain, to: Address, data: Hex): Hex {
  if (to.toLowerCase() === PQC_KEY_STATUS_ADDRESS) return c.keyStatusRaw ?? "0x";
  if (to.toLowerCase() !== c.lock.toLowerCase()) return "0x";
  const { functionName, args } = decodeFunctionData({ abi: LOCK_ABI, data });
  switch (functionName) {
    case "guardian":
      return encodeFunctionResult({ abi: LOCK_ABI, functionName, result: c.guardian });
    case "guardianKeyHash":
      return encodeFunctionResult({ abi: LOCK_ABI, functionName, result: c.guardianKeyHash });
    case "proxy":
      return encodeFunctionResult({ abi: LOCK_ABI, functionName, result: c.proxy });
    case "expectedChainId":
      return encodeFunctionResult({ abi: LOCK_ABI, functionName, result: 9800n });
    case "nonce":
      return encodeFunctionResult({ abi: LOCK_ABI, functionName, result: c.nonce });
    case "approvalMessage": {
      const [implementation, calldata, nonce, deadline] = args as [Address, Hex, bigint, bigint];
      const message = upgradeMessage({
        evmChainId: c.chainId,
        lock: c.lock,
        proxy: c.proxy,
        implementation,
        implementationCodehash: keccak256(c.implementationCode),
        calldataHash: keccak256(calldata),
        nonce: c.tamperMessage ? nonce + 1n : nonce,
        deadline,
      });
      return encodeFunctionResult({
        abi: LOCK_ABI,
        functionName,
        result: toHexBytes(message) as Hex,
      });
    }
  }
}

export function fakeReader(c: FakeChain): ChainReader {
  return {
    chainId: async () => c.chainId,
    call: async (to, data) => ethCall(c, to, data),
    code: async (a) =>
      a.toLowerCase() === c.implementation.toLowerCase()
        ? c.implementationCode
        : a.toLowerCase() === c.lock.toLowerCase()
          ? "0x00"
          : "0x",
    latestTimestamp: async () => c.now,
  };
}

/** A minimal read-only JSON-RPC server over a FakeChain, bound to localhost. Records the methods used. */
export async function startRpc(
  c: FakeChain,
): Promise<{ url: string; methods: string[]; close: () => Promise<void> }> {
  const reader = fakeReader(c);
  const methods: string[] = [];
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (d: Buffer) => (body += d.toString()));
    req.on("end", () => {
      void (async () => {
        const { id, method, params } = JSON.parse(body) as {
          id: number;
          method: string;
          params?: unknown[];
        };
        methods.push(method);
        let result: unknown;
        if (method === "eth_chainId") result = "0x" + c.chainId.toString(16);
        else if (method === "eth_call") {
          const tx = params?.[0] as { to: Address; data: Hex };
          result = await reader.call(tx.to, tx.data);
        } else if (method === "eth_getCode") result = await reader.code(params?.[0] as Address);
        else if (method === "eth_getBlockByNumber") {
          result = { number: "0x1", timestamp: "0x" + c.now.toString(16), transactions: [] };
        }
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify(
            result === undefined
              ? { jsonrpc: "2.0", id, error: { code: -32601, message: "method not supported" } }
              : { jsonrpc: "2.0", id, result },
          ),
        );
      })();
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  return {
    url: `http://127.0.0.1:${address.port}`,
    methods,
    close: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}

export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

export function runCli(script: "approve" | "fingerprint", args: string[]): Promise<CliResult> {
  return new Promise((done) => {
    execFile(
      process.execPath,
      ["--import", "tsx", `src/cli/${script}.ts`, ...args],
      { cwd: TOOLS_DIR, timeout: 120_000, maxBuffer: 1 << 24 },
      (error, stdout, stderr) => {
        const code = error === null ? 0 : typeof error.code === "number" ? error.code : 1;
        done({ code, stdout, stderr });
      },
    );
  });
}
