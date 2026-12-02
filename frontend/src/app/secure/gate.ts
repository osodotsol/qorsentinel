// Export gate for the Secure Updates workflow. A request can be reviewed or exported only while a successful, unedited
// check result exists and its signed expiry is still in the future. Pure, so it is unit-tested.
import type { Outcome, Prepared } from "./prepare";

export function preparedOf(outcome: Outcome | null): Prepared | null {
  return outcome && outcome.ok ? outcome.prepared : null;
}

export function exportAllowed(prepared: Prepared | null, nowSec: bigint): boolean {
  return !!prepared && prepared.fields.deadline > nowSec;
}
