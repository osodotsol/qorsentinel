// Reading a window and deciding whether it is safe to send under it (T-33). Pure functions over the SDK's view.
import { type EvmWindow } from "@qorechain/sdk";
import { type Address } from "viem";

export type WindowState = "none" | "live" | "expired" | "tx-limit" | "value-exhausted" | "not-live";

export function windowState(w: EvmWindow): WindowState {
  if (!w.found) return "none";
  if (w.live && w.remainingBlocks > 0n && w.remainingTxs > 0n) return "live";
  if (w.remainingBlocks <= 0n) return "expired";
  if (w.remainingTxs <= 0n) return "tx-limit";
  if (w.remainingValue <= 0n) return "value-exhausted";
  return "not-live";
}

export function sameTargets(a: readonly string[], b: readonly string[]): boolean {
  const norm = (list: readonly string[]): string =>
    [...list]
      .map((x) => x.toLowerCase())
      .sort()
      .join(",");
  return a.length === b.length && norm(a) === norm(b);
}

export interface Expectation {
  /** Exact recipient list; empty means an unscoped window is expected. */
  targets: readonly Address[];
  txs: bigint;
  valueUqor: bigint;
  /** Refuse to start with fewer blocks left than this. */
  minBlocks: bigint;
}

/** Everything that would make sending under this window wrong or likely to fail. Empty means ready. */
export function windowProblems(w: EvmWindow, expect: Expectation): string[] {
  const state = windowState(w);
  if (state !== "live") return [`window is ${state}`];
  const problems: string[] = [];
  if (!sameTargets(w.allowedTargets, expect.targets)) {
    problems.push(
      w.allowedTargets.length === 0
        ? "window is UNSCOPED but a recipient list was expected"
        : `window scope differs from the expected list: ${w.allowedTargets.join(", ")}`,
    );
  }
  if (w.nativeOnly) problems.push("window admits native transfers only");
  if (w.remainingTxs < expect.txs) {
    problems.push(`only ${w.remainingTxs} transactions left, ${expect.txs} needed`);
  }
  if (w.remainingValue < expect.valueUqor) {
    problems.push(`only ${w.remainingValue} uqor left, ${expect.valueUqor} needed`);
  }
  if (w.remainingBlocks < expect.minBlocks) {
    problems.push(`only ${w.remainingBlocks} blocks left, ${expect.minBlocks} required`);
  }
  return problems;
}

/** JSON-safe, allow-listed view for output and evidence. */
export function windowView(w: EvmWindow): Record<string, unknown> {
  return {
    state: windowState(w),
    found: w.found,
    live: w.live,
    openedHeight: w.openedHeight.toString(),
    expiryHeight: w.expiryHeight.toString(),
    remainingBlocks: w.remainingBlocks.toString(),
    maxTxs: w.maxTxs.toString(),
    usedTxs: w.usedTxs.toString(),
    maxValueUqor: w.maxValue.toString(),
    usedValueUqor: w.usedValue.toString(),
    nativeOnly: w.nativeOnly,
    allowedTargets: w.allowedTargets,
  };
}
