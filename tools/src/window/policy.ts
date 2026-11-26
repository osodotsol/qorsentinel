// Window scope and fee budget rules (FR-24, HR-21, DEPLOYMENT §3 and §10). Pure functions: no network, no keys.
//
// Facts relied on (Phase 0C, docs/evidence/0C):
//  - an EMPTY allowedTargets list means "any recipient, including contract creation" (S-06, G0C-11);
//  - each admitted transaction is charged value + gasLimit x maxFeePerGas, converted to uqor rounding up (F-2);
//  - a mined revert still counts against the transaction budget (G0C-14).
import { MAX_EVM_WINDOW_BLOCKS, MAX_EVM_WINDOW_TXS } from "@qorechain/sdk";
import { getAddress, isAddress, type Address } from "viem";

export const WEI_PER_UQOR = 1_000_000_000_000n;
/** The chain's own limit on listed recipients. */
export const CHAIN_MAX_TARGETS = 16;

/** QorSentinel's own caps, deliberately far below the chain's (T-33, "small budgets opened just in time"). */
export const LIMITS = {
  scoped: { maxBlocks: 1800n, maxTxs: 20n, maxValueUqor: 5_000_000n },
  /** Contract creation needs an unscoped window (D1): shorter and smaller. */
  unscopedDeploy: { maxBlocks: 300n, maxTxs: 8n, maxValueUqor: 5_000_000n },
  minGasLimit: 21_000n,
  maxGasLimit: 10_000_000n,
} as const;

export class WindowPolicyError extends Error {
  override name = "WindowPolicyError";
}

export interface PlannedTx {
  gasLimit: bigint;
  maxFeePerGas: bigint;
  /** wei */
  value: bigint;
}

export function weiToUqorCeil(wei: bigint): bigint {
  if (wei < 0n) throw new WindowPolicyError("amount must not be negative");
  return (wei + WEI_PER_UQOR - 1n) / WEI_PER_UQOR;
}

/** What the window is charged for one admitted transaction, in uqor. */
export function txCostUqor(tx: PlannedTx): bigint {
  if (tx.gasLimit < LIMITS.minGasLimit || tx.gasLimit > LIMITS.maxGasLimit) {
    throw new WindowPolicyError(
      `gas limit must be between ${LIMITS.minGasLimit} and ${LIMITS.maxGasLimit}`,
    );
  }
  if (tx.maxFeePerGas <= 0n) throw new WindowPolicyError("maxFeePerGas must be positive");
  if (tx.value < 0n) throw new WindowPolicyError("value must not be negative");
  return weiToUqorCeil(tx.value + tx.gasLimit * tx.maxFeePerGas);
}

export interface Budget {
  maxTxs: bigint;
  maxValueUqor: bigint;
  perTxUqor: bigint[];
  spareTxs: number;
}

/**
 * The tightest budget for the planned transactions: one slot each, plus `spare` extra slots priced at the most
 * expensive planned transaction (for a retry). Nothing else is added.
 */
export function planBudget(txs: readonly PlannedTx[], spare = 0): Budget {
  if (txs.length === 0) throw new WindowPolicyError("plan at least one transaction");
  if (!Number.isInteger(spare) || spare < 0 || spare > 5) {
    throw new WindowPolicyError("spare must be a whole number from 0 to 5");
  }
  const perTxUqor = txs.map(txCostUqor);
  const largest = perTxUqor.reduce((a, b) => (b > a ? b : a), 0n);
  return {
    maxTxs: BigInt(txs.length + spare),
    maxValueUqor: perTxUqor.reduce((a, b) => a + b, 0n) + largest * BigInt(spare),
    perTxUqor,
    spareTxs: spare,
  };
}

/**
 * Validates the recipient list of a scoped window. Returns checksummed addresses.
 * Rejects what is almost certainly a mistake: an empty list (that would be UNSCOPED), duplicates, the zero and
 * precompile range, and the sender itself.
 */
export function checkTargets(targets: readonly string[], sender: Address): Address[] {
  if (targets.length === 0) {
    throw new WindowPolicyError(
      "no targets: an empty list would open an UNSCOPED window that admits any recipient",
    );
  }
  if (targets.length > CHAIN_MAX_TARGETS) {
    throw new WindowPolicyError(`at most ${CHAIN_MAX_TARGETS} targets`);
  }
  const seen = new Set<string>();
  return targets.map((t) => {
    if (!isAddress(t))
      throw new WindowPolicyError("target is not a valid address (check the checksum)");
    const address = getAddress(t);
    if (BigInt(address) <= 0xffffn) {
      throw new WindowPolicyError(`target ${address} is the zero address or a precompile`);
    }
    if (address === getAddress(sender)) {
      throw new WindowPolicyError("the sender must not be a listed target");
    }
    const lower = address.toLowerCase();
    if (seen.has(lower)) throw new WindowPolicyError(`target ${address} is listed twice`);
    seen.add(lower);
    return address;
  });
}

export interface ScopeRequest {
  sender: Address;
  targets: readonly string[];
  /** Must be set to open a window without a recipient list (needed only to create contracts). */
  unscopedForDeployment: boolean;
  blocks: bigint;
  budget: Budget;
}

export interface CheckedScope {
  targets: Address[];
  blocks: bigint;
  maxTxs: bigint;
  maxValueUqor: bigint;
  unscoped: boolean;
}

export function checkScope(request: ScopeRequest): CheckedScope {
  const { blocks, budget, unscopedForDeployment } = request;
  if (unscopedForDeployment && request.targets.length !== 0) {
    throw new WindowPolicyError("an unscoped deployment window takes no targets");
  }
  const targets = unscopedForDeployment ? [] : checkTargets(request.targets, request.sender);
  const limit = unscopedForDeployment ? LIMITS.unscopedDeploy : LIMITS.scoped;
  const range = (name: string, value: bigint, max: bigint, chainMax?: bigint): void => {
    if (value <= 0n) throw new WindowPolicyError(`${name} must be positive`);
    if (value > max || (chainMax !== undefined && value > chainMax)) {
      throw new WindowPolicyError(`${name} ${value} exceeds the limit ${max}`);
    }
  };
  range("blocks", blocks, limit.maxBlocks, MAX_EVM_WINDOW_BLOCKS);
  range("maxTxs", budget.maxTxs, limit.maxTxs, MAX_EVM_WINDOW_TXS);
  range("maxValue (uqor)", budget.maxValueUqor, limit.maxValueUqor);
  return {
    targets,
    blocks,
    maxTxs: budget.maxTxs,
    maxValueUqor: budget.maxValueUqor,
    unscoped: unscopedForDeployment,
  };
}
