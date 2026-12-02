import { useCallback, useEffect, useRef, useState } from "react";
import { Disclosure, PageHead } from "./kit";
import { TechEvidence, expectation, inclusion } from "./TechEvidence";
import { Icon, type IconName } from "./icons";
import { CORE_IDS, KIND, LAB, LAYER, demoTitle, labOrder, weiToQor } from "./model";
import type { Tone } from "./protection";
import { ERROR_PLAIN, type View } from "../data/scenarios";
import { evidence, fmtUtc } from "../data/evidence";
import { HREF } from "../lib/route";

const STEP_MS = 800; // time between the three reveal stages of one scenario
const HOLD_MS = 2000; // pause on a finished scenario while Play moves on
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What each scenario attempts and which checkpoint decided it. Outcomes come from the evidence file. */
const FLOW: Record<string, { who: string; does: string; icon: IconName; gate: string; gateSub: string }> = {
  D0: { who: "Depositor", does: "Sends 0.01 test QOR to the vault", icon: "user", gate: "Vault deposit", gateSub: "An ordinary deposit needs no approval" },
  "LV-03": { who: "Former administrator key", does: "Tries to install software directly", icon: "skull", gate: "Upgrade administrator (ProxyAdmin)", gateSub: "Only the Security Lock may install software" },
  "LV-04": { who: "Unauthorized sender", does: "Submits an update with a fake approval", icon: "skull", gate: "Security approval verification", gateSub: "Checked against the Security Approver's registered key" },
  "LV-05": { who: "Unauthorized sender", does: "Uses a genuine approval for different software", icon: "skull", gate: "Security approval verification", gateSub: "The signed text names other software" },
  "LV-06": { who: "Unauthorized sender", does: "Submits a genuine approval with altered instructions", icon: "skull", gate: "Security approval verification", gateSub: "The signed text covers the exact instructions" },
  "LV-02": { who: "Transaction sender", does: "Submits the version 1 → 2 update with the approver's approval", icon: "user", gate: "Security approval verification", gateSub: "The network accepts the exact approved update" },
  "LV-10": { who: "Unauthorized sender", does: "Runs the new version's one-time setup again", icon: "skull", gate: "One-time setup protection", gateSub: "Vault Contract: setup can run only once" },
  "LV-07": { who: "Unauthorized sender", does: "Resubmits an approval that was already used", icon: "skull", gate: "Security approval verification", gateSub: "The used approval no longer matches" },
  "LV-08": { who: "Deployer account", does: "Sends funds to an address the restrictions do not allow", icon: "skull", gate: "Network transaction restrictions", gateSub: "A QoreChain feature, not the Security Lock" },
};

function outcomeText(v: View): { head: string; sub: string } {
  const { s, p } = v;
  if (p.kind === "blocked") return { head: "Rejected", sub: `${ERROR_PLAIN[s.actual.errorName ?? ""] ?? "Rejected by the contract"}. Nothing changed.` };
  if (p.kind === "refused") return { head: "Refused before mining", sub: "Never reached a block" };
  if (p.kind === "setup") return { head: "Deposit accepted", sub: `Vault deposits ${weiToQor(s.stateBefore.totalDeposits)} → ${weiToQor(s.stateAfter.totalDeposits)} QOR` };
  return { head: "Update installed", sub: `Version ${s.stateBefore.version} → ${s.stateAfter.version}` };
}

function Node({ role, icon, head, sub, tone, on }: { role: string; icon: IconName; head: string; sub: string; tone: Tone; on: boolean }) {
  return (
    <div className={`c-node c-node--${tone} ${on ? "is-on" : ""}`}>
      <p className="c-node__role">{role}</p>
      <p className="c-node__head">
        <Icon name={icon} size={16} />
        <span>{head}</span>
      </p>
      <p className="c-node__sub">{sub}</p>
    </div>
  );
}

/** Three stages: attempt → security check → recorded result. A visual explanation of saved evidence, not a simulation. */
function Viz({ v, stage }: { v: View; stage: number }) {
  const f = FLOW[v.s.id] ?? { who: "Caller", does: v.p.attempt, icon: "user" as IconName, gate: "Contract check", gateSub: "See the technical evidence" };
  const k = KIND[v.p.kind];
  const pass = v.p.kind === "setup" || v.p.kind === "success";
  const o = outcomeText(v);
  const attackTone: Tone = pass ? "neutral" : "bad";
  const gateTone: Tone = stage >= 3 ? (pass ? "ok" : v.p.kind === "refused" ? "warn" : "ok") : "warn";
  return (
    <div className="c-viz" data-stage={stage} data-pass={pass ? "1" : "0"} data-kind={v.p.kind} role="group" aria-label="Recorded replay of the scenario">
      <Node role="1 · Attempted action" icon={f.icon} head={f.who} sub={f.does} tone={attackTone} on={stage >= 1} />
      <div className="c-link c-link--1" aria-hidden="true">
        <span className="c-link__line" />
        <span className="c-link__pk" />
      </div>
      <Node role="2 · Security check" icon="gate" head={f.gate} sub={f.gateSub} tone={gateTone} on={stage >= 2} />
      <div className="c-link c-link--2" aria-hidden="true">
        <span className="c-link__line" />
        <span className="c-link__pk" />
        {!pass ? (
          <span className="c-link__stop">
            <Icon name="x" size={12} />
            <span className="c-sr">{v.p.kind === "refused" ? "Stopped by the network" : "Stopped at the security check"}</span>
          </span>
        ) : null}
      </div>
      <Node role="3 · Result" icon={k.icon} head={o.head} sub={o.sub} tone={k.tone} on={stage >= 3} />
    </div>
  );
}

const FIELD_LABEL: Record<string, string> = {
  version: "Software version",
  lockNonce: "Approvals executed",
  totalDeposits: "Vault deposits",
  vaultBalanceWei: "Vault balance",
  depositCap: "Deposit cap",
};

function StateTable({ v }: { v: View }) {
  const { s } = v;
  const q = (w: string | null) => (w ? `${weiToQor(w)} QOR` : "none");
  const rows: [string, string, string][] = [
    ["version", `v${s.stateBefore.version}`, `v${s.stateAfter.version}`],
    ["lockNonce", s.stateBefore.lockNonce, s.stateAfter.lockNonce],
    ["totalDeposits", q(s.stateBefore.totalDeposits), q(s.stateAfter.totalDeposits)],
    ["vaultBalanceWei", q(s.stateBefore.vaultBalanceWei), q(s.stateAfter.vaultBalanceWei)],
    ["depositCap", q(s.stateBefore.depositCap), q(s.stateAfter.depositCap)],
  ];
  const changed = rows.filter(([, a, b]) => a !== b).map(([k]) => FIELD_LABEL[k]);
  return (
    <>
      <p className="c-statesum">
        {changed.length ? (
          <>
            <strong>Changed:</strong> {changed.join(", ")}.
          </>
        ) : (
          "No changes to the recorded protected fields."
        )}
        {v.p.kind === "refused" ? " The values are the vault state read before and after the refused submission." : ""}
      </p>
      <table className="c-table c-table--state">
        <caption className="c-sr">Protected fields before and after the scenario</caption>
        <thead>
          <tr>
            <th scope="col">Protected field</th>
            <th scope="col">Before</th>
            <th scope="col">After</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, a, b]) => (
            <tr key={k} className={a !== b ? "is-changed" : ""}>
              <th scope="row">
                {FIELD_LABEL[k]}
                {a !== b ? <span className="c-sr"> (changed)</span> : null}
              </th>
              <td>{a}</td>
              <td>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function ScenarioButton({ c, n, on, onSelect }: { c: View; n: number; on: boolean; onSelect: (n: number) => void }) {
  const kk = KIND[c.p.kind];
  return (
    <li>
      <button type="button" className={`c-sc ${on ? "is-on" : ""}`} aria-current={on ? "true" : undefined} onClick={() => onSelect(n)}>
        <span className="c-sc__n">{n + 1}</span>
        <span className="c-sc__t">
          <span className="c-sc__title">{demoTitle(c.s.id, c.p.title)}</span>
          <span className={`c-sc__kind is-${kk.tone}`}>
            <Icon name={kk.icon} size={12} /> {kk.lane}
          </span>
        </span>
      </button>
    </li>
  );
}

export function Demo() {
  const [i, setI] = useState(0);
  const [stage, setStage] = useState(3); // 0 nothing · 1 attempt · 2 security check · 3 result
  const [running, setRunning] = useState(false);
  const [chain, setChain] = useState(false); // Play: continue to the next scenario when one finishes
  const [run, setRun] = useState(0); // bumps to restart the visual replay
  const timer = useRef<number | undefined>(undefined);
  const listRef = useRef<HTMLDivElement>(null);
  const list = labOrder;
  const last = list.length - 1;
  const v = list[i];
  const core = list.filter((c) => CORE_IDS.includes(c.s.id));
  const extra = list.filter((c) => !CORE_IDS.includes(c.s.id));

  useEffect(() => {
    if (!running) return;
    timer.current = window.setTimeout(
      () => {
        if (stage < 3) setStage(stage + 1);
        else if (chain && i < last) {
          setI(i + 1);
          setStage(1);
          setRun((r) => r + 1);
        } else {
          setRunning(false);
          setChain(false);
        }
      },
      stage < 3 ? STEP_MS : HOLD_MS,
    );
    return () => window.clearTimeout(timer.current);
  }, [running, chain, stage, i, last]);

  // Only the horizontal chip strip (narrow screens) needs to follow the selection; never move the page.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[aria-current="true"]');
    const strip = listRef.current;
    if (el && strip && strip.scrollWidth > strip.clientWidth) {
      strip.scrollLeft += el.getBoundingClientRect().left - strip.getBoundingClientRect().left - 8;
    }
  }, [i]);

  const select = useCallback((n: number) => {
    setI(n);
    setChain(false);
    setRun((r) => r + 1);
    if (reduced()) {
      setStage(3);
      setRunning(false);
    } else {
      setStage(1);
      setRunning(true);
    }
  }, []);

  const play = () => {
    if (running && chain) {
      setRunning(false); // Pause: freeze on the current stage
      return;
    }
    setChain(true);
    setRunning(true);
    if (stage === 3 && !running) {
      if (i < last) setI(i + 1);
      else setI(0);
      setStage(1);
      setRun((r) => r + 1);
    }
  };

  const playing = running && chain;
  const noMotion = reduced();
  const lab = LAB[v.s.id];
  const title = demoTitle(v.s.id, v.p.title);

  return (
    <>
      <PageHead title="Security Lab" sub="Recorded test scenarios showing how the Vault Contract's protections respond." />

      <p className="c-disclose" role="note">
        <Icon name="replay" size={14} />
        <span>
          Replay of recorded testnet results ({fmtUtc(evidence.utc).slice(0, 10)}). No new transactions are submitted.
        </span>
      </p>

      <div className="c-lab">
        <nav className="c-lab__list" aria-label="Scenarios" ref={listRef}>
          <p className="c-lab__gl" id="lab-core">
            Core scenarios
          </p>
          <ol aria-labelledby="lab-core">
            {core.map((c) => {
              const n = list.indexOf(c);
              return <ScenarioButton key={c.s.id} c={c} n={n} on={n === i} onSelect={select} />;
            })}
          </ol>
          <p className="c-lab__gl" id="lab-extra">
            Additional Tests
          </p>
          <ol aria-labelledby="lab-extra">
            {extra.map((c) => {
              const n = list.indexOf(c);
              return <ScenarioButton key={c.s.id} c={c} n={n} on={n === i} onSelect={select} />;
            })}
          </ol>
        </nav>

        <section className="c-lab__main" aria-label={`Scenario ${i + 1} of ${list.length}: ${title}`}>
          <div className="c-lab__bar">
            <div>
              <p className="c-eyebrow">
                Scenario {i + 1} of {list.length}
              </p>
              <h2>{title}</h2>
            </div>
            <div className="c-ctl" role="group" aria-label="Replay controls">
              <button type="button" className="c-btn" onClick={() => select(Math.max(0, i - 1))} disabled={i === 0} aria-label="Previous scenario">
                <Icon name="prev" size={14} /> Prev
              </button>
              <button type="button" className="c-btn c-btn--primary" onClick={play} disabled={noMotion} aria-pressed={playing}>
                <Icon name={playing ? "pause" : "play"} size={14} /> {playing ? "Pause" : "Play"}
              </button>
              <button type="button" className="c-btn" onClick={() => select(Math.min(last, i + 1))} disabled={i === last} aria-label="Next scenario">
                Next <Icon name="next" size={14} />
              </button>
              <button type="button" className="c-btn c-btn--ghost" onClick={() => select(i)} aria-label="Replay this scenario">
                <Icon name="replay" size={14} />
              </button>
            </div>
          </div>
          {noMotion ? <p className="c-note">Reduced motion is on: Play is off. Prev, Next and the list show each result immediately.</p> : null}

          <Viz key={`${i}-${run}`} v={v} stage={stage} />

          <div className="c-why" aria-live="polite">
            <p>{lab?.why ?? v.p.why}</p>
            <p className="c-faint">
              Enforced by: {LAYER[lab?.layer ?? "lock"]}
            </p>
          </div>

          <Disclosure summary="Technical Evidence" icon="terminal">
            <div className="c-lab__tech">
              <div>
                <h3 className="c-h3">Before and after</h3>
                <StateTable v={v} />
                <p className="c-confirm">
                  <Icon name={v.s.matches ? "check" : "x"} size={13} /> {expectation(v)}
                </p>
                <p className="c-note">{inclusion(v)}</p>
                <p>
                  <a className="c-link" href={HREF.evidenceTx(v.s.id)}>
                    Open in Verification <Icon name="arrow" size={13} />
                  </a>
                </p>
              </div>
              <Disclosure summary="Advanced transaction details">
                <TechEvidence v={v} />
              </Disclosure>
            </div>
          </Disclosure>
        </section>
      </div>
    </>
  );
}
