import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Disclosure, PageHead } from "./kit";
import { TechEvidence } from "./TechEvidence";
import { Icon, type IconName } from "./icons";
import { KIND, tally, weiToQor } from "./model";
import type { Tone } from "./protection";
import { chronological, stateNote, whatHappened, type View } from "../data/scenarios";
import { evidence, fmtUtc } from "../data/evidence";

const STEP_MS = 800; // time between the three reveal stages of one scenario
const HOLD_MS = 2000; // pause on a finished scenario while Play moves on
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What each scenario attempts and which checkpoint decided it. Outcomes come from the evidence file. */
const FLOW: Record<string, { who: string; does: string; icon: IconName; gate: string; gateSub: string }> = {
  D0: { who: "Depositor", does: "Sends 0.01 test QOR to the vault", icon: "user", gate: "Vault deposit function", gateSub: "No approval is needed for an ordinary deposit" },
  "LV-03": { who: "Former admin key", does: "Calls the ProxyAdmin to install software directly", icon: "skull", gate: "ProxyAdmin owner check", gateSub: "Only the owner may upgrade; the owner is now the lock" },
  "LV-04": { who: "Attacker", does: "Submits an upgrade with a forged approval", icon: "skull", gate: "Guardian signature check", gateSub: "pqcVerify against the registered ML-DSA-87 key" },
  "LV-05": { who: "Attacker", does: "Reuses the genuine approval for malicious software", icon: "skull", gate: "Guardian signature check", gateSub: "The signed text names different software" },
  "LV-06": { who: "Attacker", does: "Submits the genuine approval with altered setup data", icon: "skull", gate: "Guardian signature check", gateSub: "The signed text covers the exact setup data" },
  "LV-02": { who: "Relayer", does: "Submits the V1 → V2 upgrade with the guardian's approval", icon: "user", gate: "Guardian signature check", gateSub: "pqcVerify accepts the exact approved upgrade" },
  "LV-10": { who: "Attacker", does: "Calls the new version's one-time setup again", icon: "skull", gate: "Initializer guard", gateSub: "That setup can run only once" },
  "LV-07": { who: "Attacker", does: "Resubmits the approval that was already used", icon: "skull", gate: "Guardian signature check", gateSub: "The approval counter has moved on" },
  "LV-08": { who: "Deployer account", does: "Sends funds to an address the window does not list", icon: "skull", gate: "Scoped network window", gateSub: "A QoreChain feature, not the QorSentinel lock" },
};

function outcomeText(v: View): { head: string; sub: string } {
  const { s, p } = v;
  if (p.kind === "blocked") return { head: `Rejected: ${s.actual.errorName ?? "reverted"}`, sub: "Mined with status 0; the vault was not changed" };
  if (p.kind === "refused") return { head: "Refused before mining", sub: "Never reached a block" };
  if (p.kind === "setup") return { head: "Deposit accepted", sub: `Vault deposits ${weiToQor(s.stateBefore.totalDeposits)} → ${weiToQor(s.stateAfter.totalDeposits)} QOR` };
  return { head: "Upgrade executed", sub: `Version ${s.stateBefore.version} → ${s.stateAfter.version} · counter ${s.stateBefore.lockNonce} → ${s.stateAfter.lockNonce}` };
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

/** Three stages: attempt → checkpoint → recorded outcome. A visual explanation of saved evidence, not a simulation. */
function Viz({ v, stage }: { v: View; stage: number }) {
  const f = FLOW[v.s.id] ?? { who: "Caller", does: v.p.attempt, icon: "user" as IconName, gate: "Contract check", gateSub: "See the technical evidence" };
  const k = KIND[v.p.kind];
  const pass = v.p.kind === "setup" || v.p.kind === "success";
  const o = outcomeText(v);
  const attackTone: Tone = pass ? "neutral" : "bad";
  const gateTone: Tone = stage >= 3 ? (pass ? "ok" : v.p.kind === "refused" ? "warn" : "ok") : "warn";
  return (
    <div className="c-viz" data-stage={stage} data-pass={pass ? "1" : "0"} data-kind={v.p.kind} role="group" aria-label="Recorded replay of the scenario">
      <Node role="1 · Attempt" icon={f.icon} head={f.who} sub={f.does} tone={attackTone} on={stage >= 1} />
      <div className="c-link c-link--1" aria-hidden="true">
        <span className="c-link__line" />
        <span className="c-link__pk" />
      </div>
      <Node role="2 · Checkpoint" icon="gate" head={f.gate} sub={f.gateSub} tone={gateTone} on={stage >= 2} />
      <div className="c-link c-link--2" aria-hidden="true">
        <span className="c-link__line" />
        <span className="c-link__pk" />
        {!pass ? (
          <span className="c-link__stop">
            <Icon name="x" size={12} />
            <span className="c-sr">{v.p.kind === "refused" ? "Stopped by the network" : "Stopped at the checkpoint"}</span>
          </span>
        ) : null}
      </div>
      <Node role="3 · Recorded outcome" icon={k.icon} head={o.head} sub={o.sub} tone={k.tone} on={stage >= 3} />
    </div>
  );
}

function StateTable({ v }: { v: View }) {
  const { s } = v;
  const rows: [string, string, string][] = [
    ["Software version", `v${s.stateBefore.version}`, `v${s.stateAfter.version}`],
    ["Approvals executed", s.stateBefore.lockNonce, s.stateAfter.lockNonce],
    ["Vault deposits", `${weiToQor(s.stateBefore.totalDeposits)} QOR`, `${weiToQor(s.stateAfter.totalDeposits)} QOR`],
    ["Vault balance", `${weiToQor(s.stateBefore.vaultBalanceWei)} QOR`, `${weiToQor(s.stateAfter.vaultBalanceWei)} QOR`],
    ["Deposit cap", s.stateBefore.depositCap ? `${weiToQor(s.stateBefore.depositCap)} QOR` : "none", s.stateAfter.depositCap ? `${weiToQor(s.stateAfter.depositCap)} QOR` : "none"],
  ];
  return (
    <table className="c-table c-table--state">
      <caption className="c-sr">Protected state before and after the scenario</caption>
      <thead>
        <tr>
          <th scope="col">Protected state</th>
          <th scope="col">Before</th>
          <th scope="col">After</th>
          <th scope="col">
            <span className="c-sr">Change</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, a, b]) => (
          <tr key={k} className={a !== b ? "is-changed" : ""}>
            <th scope="row">{k}</th>
            <td>{a}</td>
            <td>{b}</td>
            <td>{a !== b ? <Badge tone="ok">changed</Badge> : <span className="c-faint">same</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Lab() {
  const [i, setI] = useState(0);
  const [stage, setStage] = useState(3); // 0 nothing · 1 attempt · 2 checkpoint · 3 outcome
  const [running, setRunning] = useState(false);
  const [chain, setChain] = useState(false); // Play: continue to the next scenario when one finishes
  const [run, setRun] = useState(0); // bumps to restart the visual replay
  const timer = useRef<number | undefined>(undefined);
  const listRef = useRef<HTMLOListElement>(null);
  const last = chronological.length - 1;
  const v = chronological[i];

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

  // keep the selected scenario visible in the list
  useEffect(() => {
    // Only the horizontal chip strip (narrow screens) needs to follow the selection; never move the page.
    const el = listRef.current?.querySelector<HTMLElement>('[aria-current="true"]');
    const strip = listRef.current?.parentElement;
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
  const k = KIND[v.p.kind];
  const noMotion = reduced();

  return (
    <>
      <PageHead title="Attack Lab" sub="Replay nine recorded attempts against the demonstration vault, in the order they ran." />

      <div className="c-qual" role="note">
        <Icon name="replay" size={16} />
        <p>
          <strong>Recorded replay.</strong> The animations illustrate results saved from {fmtUtc(evidence.utc)}. Nothing here is simulated or sent live.
        </p>
      </div>

      <ul className="c-stats" aria-label="Scenario summary">
        <li>
          <b>
            {tally.matched}/{tally.total}
          </b>
          <span>scenarios matched</span>
        </li>
        <li>
          <b>{tally.contract}</b>
          <span>contract rejections</span>
        </li>
        <li>
          <b>{tally.network}</b>
          <span>network refusal</span>
        </li>
        <li>
          <b>{tally.deposit}</b>
          <span>accepted deposit</span>
        </li>
        <li>
          <b>{tally.upgrade}</b>
          <span>authorized upgrade</span>
        </li>
      </ul>

      <div className="c-lab">
        <nav className="c-lab__list" aria-label="Scenarios">
          <ol ref={listRef}>
            {chronological.map((c, n) => {
              const kk = KIND[c.p.kind];
              return (
                <li key={c.s.id}>
                  <button type="button" className={`c-sc ${n === i ? "is-on" : ""}`} aria-current={n === i ? "true" : undefined} onClick={() => select(n)}>
                    <span className="c-sc__n">{n + 1}</span>
                    <span className="c-sc__t">
                      <span className="c-sc__title">{c.p.title}</span>
                      <span className={`c-sc__kind is-${kk.tone}`}>
                        <Icon name={kk.icon} size={12} /> {kk.lane}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <section className="c-lab__main" aria-label={`Scenario ${i + 1} of ${chronological.length}: ${v.p.title}`}>
          <div className="c-lab__bar">
            <div>
              <p className="c-eyebrow">
                Scenario {i + 1} of {chronological.length} · {v.s.id}
              </p>
              <h2>{v.p.title}</h2>
            </div>
            <div className="c-ctl" role="group" aria-label="Replay controls">
              <button type="button" className="c-btn" onClick={() => select(Math.max(0, i - 1))} disabled={i === 0}>
                <Icon name="prev" size={14} /> Prev
              </button>
              <button type="button" className="c-btn c-btn--primary" onClick={play} disabled={noMotion} aria-pressed={playing}>
                <Icon name={playing ? "pause" : "play"} size={14} /> {playing ? "Pause" : "Play"}
              </button>
              <button type="button" className="c-btn" onClick={() => select(Math.min(last, i + 1))} disabled={i === last}>
                Next <Icon name="next" size={14} />
              </button>
              <button type="button" className="c-btn c-btn--ghost" onClick={() => select(i)} aria-label="Replay this scenario">
                <Icon name="replay" size={14} />
              </button>
            </div>
          </div>
          {noMotion ? <p className="c-note">Reduced motion is on: Play is off. Prev, Next and the list show each result immediately.</p> : null}

          <Viz key={`${i}-${run}`} v={v} stage={stage} />
          <p className="c-legend" aria-label="Colour key">
            <span className="is-bad">Red: threat</span>
            <span className="is-warn">Amber: checkpoint or warning</span>
            <span className="is-ok">Green: defence held / approved</span>
          </p>

          <div className="c-lab__cols" aria-live="polite">
            <div className="c-read">
              <div>
                <h3>What was attempted</h3>
                <p>{v.p.attempt}</p>
              </div>
              <div>
                <h3>Recorded outcome</h3>
                <p>
                  <Badge tone={k.tone} icon={k.icon}>
                    {k.label}
                  </Badge>{" "}
                  {whatHappened(v)}
                </p>
              </div>
              <div>
                <h3>Why it happened</h3>
                <p>{v.p.why}</p>
              </div>
            </div>
            <div>
              <h3 className="c-h3">Protected state, before and after</h3>
              <StateTable v={v} />
              <p className="c-note">
                {stateNote(v.s)}
                {v.p.kind === "refused" ? " The refused transaction was never mined; the values are the vault state read before and after." : ""}
              </p>
            </div>
          </div>

          <Disclosure summary="Technical evidence" icon="terminal">
            <TechEvidence v={v} />
          </Disclosure>
        </section>
      </div>
    </>
  );
}
