// Every figure on the page is derived from the committed evidence file
// (docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json). Nothing is typed in by hand.
import raw from "@evidence/demo-evidence-diana-2026-11-30.json";

type Outcome = "success" | "reverted" | "refused-by-window";

/** Protected state the sender read before and after each scenario (all fields are in the evidence file). */
export interface ScenarioState {
  implementation: string;
  version: string;
  lockNonce: string;
  totalDeposits: string;
  vaultBalanceWei: string;
  depositCap: string | null;
}

export interface Scenario {
  id: string;
  title: string;
  actor: string;
  expected: { outcome: Outcome; errorName?: string };
  actual: {
    outcome: string;
    errorName?: string;
    txHash?: string;
    block?: string;
    gasUsed?: string;
    revertData?: string;
    endpointMessage?: string;
  };
  stateBefore: ScenarioState;
  stateAfter: ScenarioState;
  changed: string[];
  matches: boolean;
}

interface EvidenceFile {
  schema: string;
  label: string;
  trust: string;
  tier: string;
  commit: string;
  utc: string;
  source: string;
  chainId: string;
  stack: {
    guardian: string;
    guardianKeyHash: string;
    proxy: string;
    proxyAdmin: string;
    lock: string;
    deployer: string;
    implementations: { v1: string; v2: string; malicious: string };
    creationTxs: Record<string, string>;
  };
  scenarios: Scenario[];
  calls: { id: string; matches: boolean; actual: string; block?: string }[];
  finalState: {
    proxyAdminOwner: string;
    implementation: string;
    version: string;
    lockNonce: string;
    totalDeposits: string;
    vaultBalanceWei: string;
    depositCap: string | null;
  };
  arming?: { txHash: string; checksBefore: string[]; checksAfter: string[] };
  summary: { total: number; matched: number; notRun: string[]; result: string };
}

export const evidence = raw as unknown as EvidenceFile;

const isRejection = (s: Scenario) =>
  s.matches && (s.expected.outcome === "reverted" || s.expected.outcome === "refused-by-window");

export const rejections = evidence.scenarios.filter(isRejection);
export const contractRejections = rejections.filter((s) => s.expected.outcome === "reverted");
export const windowRefusals = rejections.filter((s) => s.expected.outcome === "refused-by-window");
export const upgrade = evidence.scenarios.find((s) => s.id === "LV-02" && s.matches);

/** Counts shown in the evidence strip. `consistent` guards against the file and the summary disagreeing. */
export const counts = {
  rejected: rejections.length,
  contractLevel: contractRejections.length,
  windowLevel: windowRefusals.length,
  upgrades: upgrade ? 1 : 0,
  matched: evidence.summary.matched,
  total: evidence.summary.total,
  consistent:
    evidence.summary.result === "passed" &&
    evidence.summary.notRun.length === 0 &&
    evidence.scenarios.length === evidence.summary.total &&
    evidence.scenarios.filter((s) => s.matches).length === evidence.summary.matched,
};

export const short = (h: string, a = 10, b = 6) =>
  h.length > a + b + 3 ? `${h.slice(0, a)}…${h.slice(-b)}` : h;

export const fmtUtc = (iso: string) => iso.replace("T", " ").replace(/\.\d+Z$/, " UTC");

/** "Armed" = the evidence's final state shows the lock owning the ProxyAdmin and its status check matched. */
export const armed =
  evidence.finalState.proxyAdminOwner.toLowerCase() === evidence.stack.lock.toLowerCase() &&
  evidence.calls.some((c) => c.id === "LV-09" && c.matches);
