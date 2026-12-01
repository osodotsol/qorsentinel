import type { ReactNode } from "react";
import { Facts, Hash } from "./kit";
import { fmtInt } from "./model";
import type { View } from "../data/scenarios";
import { short } from "../data/evidence";

/** Raw recorded facts for one scenario. Everything here comes from the evidence file. */
export function TechEvidence({ v }: { v: View }) {
  const { s } = v;
  const a = s.actual as typeof s.actual & { revertData?: string };
  const never = s.expected.outcome === "refused-by-window";
  const rows: [string, ReactNode][] = [
    ["Scenario", `${s.id} · ${s.title}`],
    ["Actor", s.actor],
    ["Expected", `${s.expected.outcome}${s.expected.errorName ? ` (${s.expected.errorName})` : ""}`],
    ["Recorded", `${a.outcome}${a.errorName ? ` (${a.errorName})` : ""} · matches expectation: ${String(s.matches)}`],
  ];
  if (a.txHash) rows.push([never ? "Refused transaction hash" : "Transaction hash", <><Hash value={a.txHash} shown={short(a.txHash, 14, 10)} label="transaction hash" />{never ? <span className="c-faint"> · never mined</span> : null}</>]);
  if (!never && a.block) rows.push(["Block", fmtInt(a.block)]);
  if (a.gasUsed) rows.push(["Gas used", fmtInt(a.gasUsed)]);
  if (a.revertData) rows.push(["Revert data", <Hash value={a.revertData} shown={short(a.revertData, 14, 8)} label="revert data" />]);
  if (a.endpointMessage) rows.push(["Network message", a.endpointMessage]);
  rows.push(["Implementation", `${short(s.stateBefore.implementation, 10, 6)} → ${short(s.stateAfter.implementation, 10, 6)}`]);
  rows.push(["Fields changed", s.changed.length ? s.changed.join(", ") : "none"]);
  return <Facts rows={rows} />;
}
