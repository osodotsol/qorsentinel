// Console-side derivations from the committed evidence. Wording lives in data/scenarios.ts; facts here come from the file.
import { evidence } from "../data/evidence";
import { chronological, type Kind, type View } from "../data/scenarios";
import type { Tone } from "./protection";

export const KIND: Record<Kind, { label: string; short: string; tone: Tone; icon: "shieldx" | "gate" | "coin" | "upgrade"; lane: string }> = {
  blocked: { label: "Rejected by contract", short: "Rejected", tone: "ok", icon: "shieldx", lane: "Contract rejection" },
  refused: { label: "Refused by network", short: "Refused", tone: "warn", icon: "gate", lane: "Network refusal" },
  setup: { label: "Deposit accepted", short: "Accepted", tone: "neutral", icon: "coin", lane: "Accepted deposit" },
  success: { label: "Update installed", short: "Installed", tone: "ok", icon: "upgrade", lane: "Authorized update" },
};

export const weiToQor = (w: string | null | undefined): string => {
  if (w === null || w === undefined) return "none";
  const n = BigInt(w);
  const whole = n / 10n ** 18n;
  const frac = (n % 10n ** 18n).toString().padStart(18, "0").replace(/0+$/, "");
  return `${whole}${frac ? `.${frac}` : ""}`;
};

/** Format a QOR decimal string for display, without losing small amounts. */
export const fmtQor = (q: string | null): string => {
  if (q === null) return "none";
  const n = Number(q);
  if (n === 0) return "0 QOR";
  return `${n < 0.0001 ? n.toExponential(2) : n.toFixed(4).replace(/\.?0+$/, "")} QOR`;
};

export const fmtInt = (s: string | number) => Number(s).toLocaleString("en-US");

/** Scenarios that reached a block (a reverted transaction is still mined). The window-refused one never did. */
export const mined = chronological.filter((v) => v.s.expected.outcome !== "refused-by-window" && !!v.s.actual.block);

export const tally = {
  total: evidence.summary.total,
  matched: evidence.summary.matched,
  mined: mined.length,
  contract: chronological.filter((v) => v.p.kind === "blocked").length,
  network: chronological.filter((v) => v.p.kind === "refused").length,
  deposit: chronological.filter((v) => v.p.kind === "setup").length,
  upgrade: chronological.filter((v) => v.p.kind === "success").length,
};
/** Recorded attempts that had no authorization: every rejection and refusal. */
export const attempts = tally.contract + tally.network;

export const DOWNLOAD_NAME = "qorsentinel-demo-evidence-diana-2026-11-30.json";

export type { View };

import { LAB, CORE_IDS, EXTRA_IDS } from "./labWording";
export { LAB, LAYER, CORE_IDS, EXTRA_IDS, type Layer } from "./labWording";

export const demoTitle = (id: string, fallback: string) => LAB[id]?.title ?? fallback;

/** Display order: six core scenarios, then three additional tests. Recorded (chronological) order stays in the evidence. */
const byId = (id: string) => chronological.find((v) => v.s.id === id);
export const labOrder: View[] = [...CORE_IDS, ...EXTRA_IDS, ...chronological.map((v) => v.s.id).filter((id) => !CORE_IDS.includes(id) && !EXTRA_IDS.includes(id))]
  .map(byId)
  .filter((v): v is View => !!v);
/** 1-based position in the order the scenarios actually ran on the testnet. */
export const recordedOrder = (id: string) => chronological.findIndex((v) => v.s.id === id) + 1;
