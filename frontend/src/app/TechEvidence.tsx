import type { ReactNode } from "react";
import { Facts, Hash } from "./kit";
import { fmtInt, recordedOrder } from "./model";
import type { View } from "../data/scenarios";
import { evidence, short } from "../data/evidence";

const outcomeText = (o: string, e?: string) => `${o}${e ? ` (${e})` : ""}`;

/** One sentence confirming, from the recorded values, whether the result was the expected one. */
export function expectation(v: View): string {
  const { s } = v;
  const exp = outcomeText(s.expected.outcome, s.expected.errorName);
  const act = outcomeText(s.actual.outcome, s.actual.errorName);
  return s.matches ? `Recorded result matched the expected result: ${act}.` : `Recorded result did not match: expected ${exp}, recorded ${act}.`;
}

/** How the transaction ended, distinguishing a mined revert from a network refusal that never reached a block. */
export function inclusion(v: View): string {
  const { s } = v;
  if (s.expected.outcome === "refused-by-window") return "Refused by the network when submitted. It was never mined, so it has no block.";
  if (s.actual.outcome === "reverted") return `Mined in block ${fmtInt(s.actual.block ?? 0)} and reverted. A reverted transaction changes no contract state.`;
  return s.actual.block ? `Mined in block ${fmtInt(s.actual.block)} and succeeded.` : "No block recorded.";
}

/** Advanced transaction details for one recorded scenario. Every value comes from the evidence file. */
export function TechEvidence({ v }: { v: View }) {
  const { s } = v;
  const a = s.actual as typeof s.actual & { revertData?: string };
  const never = s.expected.outcome === "refused-by-window";
  const rows: [string, ReactNode][] = [
    ["Scenario code", s.id],
    ["Recorded order", `${recordedOrder(s.id)} of ${evidence.scenarios.length} on the testnet`],
    ["Recorded title", s.title],
    ["Actor", <span key="a" className="c-wrap">{s.actor}</span>],
    ["Expected outcome", outcomeText(s.expected.outcome, s.expected.errorName)],
    ["Actual outcome", outcomeText(a.outcome, a.errorName)],
    ["Inclusion", inclusion(v)],
  ];
  if (a.txHash) rows.push([never ? "Refused transaction hash" : "Transaction hash", <Hash key="t" value={a.txHash} shown={short(a.txHash, 14, 10)} label="transaction hash" />]);
  if (a.gasUsed) rows.push(["Gas used", fmtInt(a.gasUsed)]);
  if (a.revertData) rows.push(["Revert data", <Hash key="r" value={a.revertData} shown={short(a.revertData, 14, 8)} label="revert data" />]);
  if (a.endpointMessage) rows.push(["Network message", <span key="m" className="c-wrap">{a.endpointMessage}</span>]);
  rows.push(["Software before", <Hash key="ib" value={s.stateBefore.implementation} shown={short(s.stateBefore.implementation, 10, 8)} label="software address before" />]);
  rows.push(["Software after", <Hash key="ia" value={s.stateAfter.implementation} shown={short(s.stateAfter.implementation, 10, 8)} label="software address after" />]);
  rows.push(["Fields changed (raw)", s.changed.length ? s.changed.join(", ") : "none"]);
  return <Facts rows={rows} />;
}
