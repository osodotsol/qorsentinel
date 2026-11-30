import { useEffect, useRef, useState } from "react";
import { OutcomeBadge, TechEvidence } from "../components/evidence";
import { chronological, stateNote, whatHappened } from "../data/scenarios";
import { evidence, fmtUtc } from "../data/evidence";

const STEP_MS = 1500;
const HOLD_MS = 2200;
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A before/after pair for the protected state. Highlights whatever changed. */
function StateCompare({ i }: { i: number }) {
  const { s } = chronological[i];
  const cell = (label: string, a: string, b: string, changed: boolean) => (
    <div className={`cmp__row ${changed ? "is-changed" : ""}`}>
      <span className="cmp__k">{label}</span>
      <span className="cmp__a">{a}</span>
      <span className="cmp__arrow" aria-hidden="true">→</span>
      <span className="cmp__b">{b}</span>
      <span className="cmp__flag">{changed ? "changed" : "unchanged"}</span>
    </div>
  );
  return (
    <div className="cmp" aria-label="Protected state before and after">
      {cell("Software version", `v${s.stateBefore.version}`, `v${s.stateAfter.version}`, s.stateBefore.version !== s.stateAfter.version)}
      {cell("Approval counter", s.stateBefore.lockNonce, s.stateAfter.lockNonce, s.stateBefore.lockNonce !== s.stateAfter.lockNonce)}
      {cell(
        "Vault deposits",
        s.changed.includes("totalDeposits") ? "before" : "—",
        s.changed.includes("totalDeposits") ? "after (higher)" : "—",
        s.changed.includes("totalDeposits"),
      )}
    </div>
  );
}

export function Lab() {
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(4); // how many of the four story rows are revealed
  const [playing, setPlaying] = useState(false);
  const v = chronological[i];
  const timer = useRef<number | undefined>(undefined);

  // replay: reveal the rows one by one, hold, then move to the next scenario
  useEffect(() => {
    if (!playing) return;
    timer.current = window.setTimeout(
      () => {
        if (shown < 4) setShown((n) => n + 1);
        else if (i < chronological.length - 1) {
          setI((n) => n + 1);
          setShown(1);
        } else setPlaying(false);
      },
      shown < 4 ? STEP_MS : HOLD_MS,
    );
    return () => window.clearTimeout(timer.current);
  }, [playing, shown, i]);

  const go = (n: number) => {
    setI(n);
    setShown(4);
    setPlaying(false);
  };
  const play = () => {
    if (reduced()) return;
    if (!playing && shown === 4 && i === chronological.length - 1) {
      setI(0);
      setShown(1);
    } else if (!playing && shown === 4) {
      // continue from the next scenario
    }
    setPlaying((p) => !p);
  };

  const rows: [string, React.ReactNode, string][] = [
    ["What was attempted", v.p.attempt, ""],
    ["What happened", <strong key="h">{whatHappened(v)}</strong>, v.p.kind === "success" || v.p.kind === "setup" ? "ok" : v.p.kind === "refused" ? "" : "bad"],
    ["Why", v.p.why, ""],
    ["Did the protected state change?", stateNote(v.s), ""],
  ];

  return (
    <>
      <div className="page-h">
        <p className="label">Attack Lab</p>
        <h1>See what happens when someone tries to break in.</h1>
        <p className="lede">
          Nine real scenarios, recorded on the Diana testnet. Pick one or press Play to watch them in the order they ran.
        </p>
      </div>

      <div className="replaybanner" role="note">
        <span className="tag tag--solid">Recorded replay</span>
        <p>
          Historical results from {fmtUtc(evidence.utc)}. Nothing here sends a transaction or runs a live simulation; replaying only re-reads
          the saved evidence.
        </p>
      </div>

      <div className="lab2">
        <aside className="lab2__list">
          <div className="controls" role="group" aria-label="Replay controls">
            <button type="button" className="btn" onClick={() => go(Math.max(0, i - 1))} disabled={i === 0} aria-label="Previous scenario">
              ← Prev
            </button>
            <button type="button" className="btn btn--primary" onClick={play} disabled={reduced()} aria-pressed={playing}>
              {playing ? "Pause" : i === chronological.length - 1 && shown === 4 ? "Replay" : "Play"}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => go(Math.min(chronological.length - 1, i + 1))}
              disabled={i === chronological.length - 1}
              aria-label="Next scenario"
            >
              Next →
            </button>
          </div>
          {reduced() ? <p className="faint">Animated replay is off (reduced motion). Use Prev and Next.</p> : null}
          <ol className="seq">
            {chronological.map((c, n) => (
              <li key={c.s.id}>
                <button type="button" className={`seq__item ${n === i ? "is-on" : ""}`} aria-current={n === i ? "true" : undefined} onClick={() => go(n)}>
                  <span className="seq__n">{n + 1}</span>
                  <span className="seq__t">{c.p.title}</span>
                  <OutcomeBadge v={c} />
                </button>
              </li>
            ))}
          </ol>
        </aside>

        <section className="lab2__detail" aria-live="polite" aria-label={`Scenario ${i + 1} of ${chronological.length}`}>
          <p className={`label ${v.p.kind === "success" || v.p.kind === "setup" ? "label--accent" : "label--threat"}`}>
            Scenario {i + 1} of {chronological.length} ·{" "}
            {v.p.kind === "success" ? "Legitimate upgrade" : v.p.kind === "setup" ? "Setup" : "Unauthorized attempt"}
          </p>
          <h2>{v.p.title}</h2>
          <dl className="story story--lg">
            {rows.map(([k, val, tone], n) => (
              <div key={k} className={`story__row ${n < shown ? "is-in" : ""}`} aria-hidden={n >= shown}>
                <dt>
                  <span className="story__n">{n + 1}</span>
                  {k}
                </dt>
                <dd className={tone}>{val}</dd>
              </div>
            ))}
          </dl>
          <div className={`story__row ${shown >= 4 ? "is-in" : ""}`}>
            <StateCompare i={i} />
          </div>
          <details className="tech">
            <summary>Technical evidence</summary>
            <TechEvidence v={v} />
          </details>
        </section>
      </div>
    </>
  );
}
