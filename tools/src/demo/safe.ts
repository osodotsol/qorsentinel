// Allow-listed formatting for everything the demonstration sender prints, journals or writes about an error.
//
// An error message is safe only if it was BUILT safe: the `msg` template below is the only way to make the text the
// sender's own errors carry (DemoError and SafeError require it). It keeps the template's literal text and admits as
// values only numbers, identifiers from a fixed list and text that is already safe. Hex data is never shown as it is:
// it is reduced to its length and a digest, because a credential can be valid hex (review round 4). Only a hex value
// this tool produced itself (an address of its plan or record, the keccak of bytes it signed) is shown verbatim, and
// only when the call site says so with `ours`. Every other string becomes "[redacted]", whatever it looks like.
// Errors of other modules are reduced to fixed texts, error names, system codes and an HTTP status.
import { keccak256, type Hex } from "viem";
import { ArmingError } from "../arming.js";
import { K2Error } from "../k2/error.js";
import { KeyFileError } from "../keyfile.js";

/** Text that was composed only from allow-listed parts. Construct it with `msg`. */
export class SafeText {
  /** Not for general use: `msg` is the way in. */
  constructor(readonly text: string) {}
  toString(): string {
    return this.text;
  }
}

/** Strings that may appear as values: names the sender itself uses, never data from outside. */
export const IDENTIFIERS: ReadonlySet<string> = new Set([
  // steps and phases
  ...["v1", "v2", "malicious", "proxy", "lock", "arm", "lv08", "deploy", "scenarios"],
  ...["deposit", "lv02", "lv03", "lv04", "lv05", "lv06", "lv07", "lv10"],
  ...["D0", "LV-01", "LV-01-offline", "LV-02", "LV-03", "LV-04", "LV-05", "LV-06", "LV-07"],
  ...["LV-08", "LV-09", "LV-10"],
  // command-line options
  ...["rpc", "rest", "plan", "out", "journal", "record", "approval", "fingerprint", "phase"],
  ...["deployer", "guardian", "key-file", "max-fee-gwei", "priority-fee-gwei"],
  // approval fields; signed-transaction fields
  ...["implementation", "codehash", "nonce", "guardianKeyHash"],
  ...[
    "chainId",
    "to",
    "data",
    "value",
    "gas",
    "maxFeePerGas",
    "maxPriorityFeePerGas",
    "accessList",
  ],
  // view functions
  ...["version", "owner", "totalDeposits", "depositCap"],
  // reads (retry.ts)
  ...["eth_chainId", "eth_blockNumber", "eth_getBlockByNumber", "eth_call", "eth_getStorageAt"],
  ...["eth_getCode", "eth_getBalance", "eth_getTransactionByHash", "eth_getTransactionReceipt"],
  ...["eth_getLogs", "eth_getTransactionCount", "eth_gasPrice", "eth_sendRawTransaction"],
  ...["GET node_info", "GET auth/accounts", "GET evm_window", "GET bank/balances"],
  ...["eth_call (simulation)", "receipt cost"],
  ...["not-transient", "attempts-exhausted", "time-budget", "plan-expiry"],
  // outcomes, window refusal kinds and states
  ...["success", "reverted", "signing", "the hand-over"],
  ...["recipient-not-allowed", "creation-not-allowed", "no-window", "no-pq-key"],
  ...["invalid-window", "sender-not-established", "window-refused", "not-a-window-rejection"],
  ...["none", "live", "expired", "tx-limit", "value-exhausted", "not-live"],
]);

const HEX = /^0x[0-9a-fA-F]*$/;
const DECIMAL = /^[0-9]{1,80}$/;
const MAX_HEX = 200;
const REDACTED = "[redacted]";

/**
 * How hex data from outside is shown: its length and the first 8 bytes of its keccak256, never the bytes. Enough to
 * tell two answers apart or match one against a known value; a secret cannot be read back from it.
 */
export function hexDigest(v: string): string {
  if (!HEX.test(v) || v.length % 2 !== 0) return "[malformed hex]";
  const bytes = (v.length - 2) / 2;
  return bytes === 0
    ? "[0 bytes]"
    : `[${bytes} bytes, keccak256 ${keccak256(v as Hex).slice(0, 18)}…]`;
}

/**
 * A hex value this tool produced itself: an address from its own plan or record, or the keccak of bytes it signed.
 * Shown verbatim. NEVER for a field of an endpoint's answer (call data, revert data, a hash or address it reported):
 * those go into `msg` as they are and are shown as a digest.
 */
export function ours(v: string): SafeText {
  return new SafeText(HEX.test(v) && v.length <= MAX_HEX ? v : REDACTED);
}

function value(v: unknown): string {
  if (v instanceof SafeText) return v.text;
  if (v === undefined || v === null) return "";
  if (typeof v === "bigint" || typeof v === "boolean") return String(v);
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : REDACTED;
  if (Array.isArray(v)) return v.map(value).join(", ");
  if (typeof v === "string") {
    if (HEX.test(v)) return hexDigest(v);
    if (DECIMAL.test(v) || IDENTIFIERS.has(v)) return v;
  }
  return REDACTED;
}

/** The only way to build an error message: literal text plus allow-listed values. */
export function msg(strings: TemplateStringsArray, ...values: unknown[]): SafeText {
  let out = strings[0]!;
  values.forEach((v, i) => {
    out += value(v) + strings[i + 1]!;
  });
  return new SafeText(out);
}

/** A message composed by this tool. */
export class SafeError extends Error {
  override name = "SafeError";
  readonly safe: SafeText;
  constructor(message: SafeText, options?: ErrorOptions) {
    super(message.text, options);
    this.safe = message;
  }
}

export class ReadError extends SafeError {
  override name = "ReadError";
}

const NAMES = new Set([
  "AbortError",
  "AggregateError",
  "Error",
  "HttpRequestError",
  "InvalidAddressError",
  "RangeError",
  "RpcRequestError",
  "SocketError",
  "SyntaxError",
  "TimeoutError",
  "TypeError",
]);
const CODE =
  /^(E(ACCES|AI_AGAIN|ADDR[A-Z]+|CONN[A-Z]+|EXIST|HOSTUNREACH|ISDIR|MFILE|NET[A-Z]+|NOENT|NOSPC|NOTFOUND|PERM|PIPE|PROTO|TIMEDOUT)|UND_ERR_[A-Z_]{1,30}|ERR_(TLS|SSL|INVALID|PARSE_ARGS|HTTP|STREAM)_[A-Z0-9_]{1,40}|CERT_[A-Z_]{1,30}|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_[A-Z_]{1,40})$/;

interface ErrorLink {
  name?: unknown;
  message?: unknown;
  code?: unknown;
  status?: unknown;
  cause?: unknown;
}

export function chainOf(e: unknown): ErrorLink[] {
  const out: ErrorLink[] = [];
  let at = e;
  while (typeof at === "object" && at !== null && out.length < 6) {
    out.push(at as ErrorLink);
    at = (at as ErrorLink).cause;
  }
  return out;
}

export function httpStatus(links: ErrorLink[]): number | undefined {
  for (const l of links) {
    if (typeof l.status === "number" && Number.isInteger(l.status)) {
      if (l.status >= 100 && l.status <= 599) return l.status;
    }
    const m = /\bHTTP (\d{3})\b/.exec(typeof l.message === "string" ? l.message : "");
    if (m) return Number(m[1]);
  }
  return undefined;
}

/** What failed, from allow-listed parts only. Never a message. */
export function describeCause(e: unknown): SafeText {
  const parts = chainOf(e).map((l) => {
    const name = typeof l.name === "string" && NAMES.has(l.name) ? l.name : "Error";
    return typeof l.code === "string" && CODE.test(l.code) ? `${name}/${l.code}` : name;
  });
  const status = httpStatus(chainOf(e));
  return new SafeText(
    `${parts.join(" <- ") || "unknown"}${status === undefined ? "" : ` (HTTP ${status})`}`,
  );
}

/** Hosts whose names may be shown; any other endpoint is named only by its role. */
const KNOWN_HOSTS = new Set([
  "evm-testnet.qore.host",
  "api-testnet.qore.host",
  "rpc-testnet.qore.host",
  "127.0.0.1",
  "localhost",
]);

export function endpointLabel(url: string, role: "rpc" | "rest"): SafeText {
  try {
    const u = new URL(url);
    if (KNOWN_HOSTS.has(u.hostname) && /^(https?:)$/.test(u.protocol) && /^[0-9]*$/.test(u.port)) {
      return new SafeText(`${u.protocol}//${u.hostname}${u.port ? `:${u.port}` : ""}`);
    }
  } catch {
    // an unparsable URL is named by its role too
  }
  return new SafeText(`the --${role} endpoint`);
}

/** Reduces every URL in a text to its origin: a second line of defence for whatever is written out. */
export function scrubUrls(text: string): string {
  return text.replace(/[a-z][a-z0-9+.-]*:\/\/[^\s"'<>\\]+/gi, (url) => {
    try {
      const origin = new URL(url).origin;
      return origin === "null" ? "[url]" : origin;
    } catch {
      return "[url]";
    }
  });
}

/**
 * The fixed messages of the key-file loaders (keyfile.ts, demo/live.ts), shown verbatim. A test compares this list
 * with the sources; any other key-file message is shown as a fixed text.
 */
export const KEY_FILE_MESSAGES: ReadonlySet<string> = new Set([
  "key file not found",
  "refusing a key file inside the repository; keep keys outside it",
  "key file path is not a regular file",
  "key file is readable or writable by group or others; run chmod 600",
  "key file is not a readable JSON object",
  'key file network must be "qorechain-diana" (testnet only)',
  "refusing the guardian's key file: the guardian must not deploy",
  "key file has no usable privateKey",
  "the key file belongs to another account than the plan's deployer",
]);

/** Shown verbatim: the K2 network-identity refusals the sender relies on (k2/gate.ts). */
const K2_MESSAGES: ReadonlySet<string> = new Set([
  "K2-X: the node is not chain 9800. Do NOT transfer ownership",
  "K2-X: the diana anchor block 10752329 is not available from the sources. Do NOT transfer ownership",
  "K2-X: the sources are not on diana (anchor block hash differs). Do NOT transfer ownership",
]);

function armingText(e: ArmingError): SafeText {
  const m =
    /^(ARM-[0-9]{1,2}[a-z]?|read|probe) \((deployment|rehearsal twin|after transfer)\)$/.exec(
      e.check,
    );
  return new SafeText(
    `arming check ${m ? `${m[1]} (${m[2]})` : "[unrecognised]"} failed (detail not shown). Do NOT transfer ownership`,
  );
}

/** The one way an error becomes text. */
export function safeError(e: unknown): SafeText {
  if (e instanceof SafeError) return e.safe;
  if (typeof e === "object" && e !== null && (e as { safe?: unknown }).safe instanceof SafeText) {
    return (e as { safe: SafeText }).safe; // DemoError (plan.ts), which cannot import this class's subclasses
  }
  if (e instanceof KeyFileError) {
    return new SafeText(
      KEY_FILE_MESSAGES.has(e.message) ? e.message : "the key file was refused (detail not shown)",
    );
  }
  if (e instanceof ArmingError) return armingText(e);
  if (e instanceof K2Error) {
    if (K2_MESSAGES.has(e.message)) return new SafeText(e.message);
    const gate = /^K2-[0-9A-Z]{1,3}$/.test(e.gate) ? e.gate : "K2";
    return new SafeText(
      `${gate}: a check of the network, the build or a read failed (detail not shown)`,
    );
  }
  return describeCause(e);
}

/** JSON replacer for journal and result files. */
export const scrubbed = (_key: string, value: unknown): unknown =>
  typeof value === "string" ? scrubUrls(value) : value;
