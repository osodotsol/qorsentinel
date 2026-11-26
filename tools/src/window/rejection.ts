// Classifies why the chain refused an EVM transaction, from the chain's own message text (X-15, F-3).
//
// The SDK's classifyEvmWindowRejection reports BOTH scope refusals as "exhausted", so it is not used here. Only
// phrases observed live (docs/evidence/0C/accounts) or defined in the SDK are matched; a window refusal for any other
// reason is reported as "window-refused" and the window state must be read to say why. Texts for an expired or
// budget-exhausted window have NOT been observed.
//
// This is a diagnostic aid. No security decision may depend on it: the text comes from an untrusted RPC.

export type Rejection =
  | { kind: "recipient-not-allowed"; recipient: string }
  | { kind: "creation-not-allowed" }
  | { kind: "no-window" }
  | { kind: "no-pq-key" }
  | { kind: "invalid-window" }
  | { kind: "sender-not-established" }
  | { kind: "window-refused" }
  | { kind: "not-a-window-rejection" };

/** All message strings of an error (viem puts the chain's text in `details`), following `cause` a few levels. */
export function errorTexts(x: unknown, depth = 0): string[] {
  if (x === null || x === undefined || depth > 5) return [];
  if (typeof x === "string") return [x];
  if (typeof x !== "object") return [];
  const o = x as Record<string, unknown>;
  const own = ["message", "details", "shortMessage", "rawLog", "log"]
    .map((k) => o[k])
    .filter((v): v is string => typeof v === "string");
  return [...own, ...errorTexts(o["cause"], depth + 1)];
}

export function classifyRejection(error: unknown): Rejection {
  const texts = errorTexts(error);
  // A contract's revert reason is attacker-controlled and could imitate the chain's wording. A revert means the
  // window ADMITTED the transaction, so it is never a window rejection.
  if (texts.some((t) => /execution reverted/i.test(t))) return { kind: "not-a-window-rejection" };
  const all = texts.join("\n");

  if (/does not admit this transaction/i.test(all)) {
    const recipient = /does not list (0x[0-9a-fA-F]{40}) as an allowed recipient/i.exec(all)?.[1];
    if (recipient !== undefined) return { kind: "recipient-not-allowed", recipient };
    if (/admits listed recipients only, not contract creation/i.test(all)) {
      return { kind: "creation-not-allowed" };
    }
    return { kind: "window-refused" };
  }
  if (/no open EVM authorisation window/i.test(all)) return { kind: "no-window" };
  if (/has no registered post-quantum key/i.test(all)) return { kind: "no-pq-key" };
  if (/invalid EVM authorisation window/i.test(all)) return { kind: "invalid-window" };
  if (/EVM sender is not established/i.test(all)) return { kind: "sender-not-established" };
  if (/EVM authorisation window exhausted/i.test(all)) return { kind: "window-refused" };
  return { kind: "not-a-window-rejection" };
}

export function remedy(r: Rejection): string {
  switch (r.kind) {
    case "recipient-not-allowed":
      return `the window does not list ${r.recipient}; this refusal is the scope working. Open a window that lists it only if intended`;
    case "creation-not-allowed":
      return "a scoped window refuses contract creation; deployment needs the short unscoped window";
    case "no-window":
      return "no window is open: open one deliberately";
    case "no-pq-key":
      return "register the account's post-quantum key first";
    case "invalid-window":
    case "sender-not-established":
      return "check the account and the window parameters";
    case "window-refused":
      return "the window refused it for another reason: read the window state (expiry, transactions, value)";
    case "not-a-window-rejection":
      return "not a window refusal";
  }
}
