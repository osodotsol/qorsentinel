import { CopyHash } from "./ui";
import { evidence, short } from "../data/evidence";
import { OUTCOME_LABEL, stateNote, whatHappened, type View } from "../data/scenarios";

const wei = (w?: string) => (w ? `${(Number(BigInt(w) / 10n ** 12n) / 1e6).toFixed(6)} QOR` : "—");

/** One row of key/value technical facts. */
function T({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="kv">
      <dt>{k}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Raw evidence for one scenario. Everything here comes from the evidence file. */
export function TechEvidence({ v }: { v: View }) {
  const { s } = v;
  const a = s.actual;
  const never = s.expected.outcome === "refused-by-window";
  return (
    <dl className="kvs">
      <T k="Scenario id">{s.id}</T>
      <T k="Expected outcome">
        {s.expected.outcome}
        {s.expected.errorName ? ` (${s.expected.errorName})` : ""}
      </T>
      <T k="Actual outcome">
        {a.outcome}
        {a.errorName ? ` (${a.errorName})` : ""} · matches expectation: {String(s.matches)}
      </T>
      {a.txHash ? (
        <T k={never ? "Refused transaction hash" : "Transaction hash"}>
          <CopyHash value={a.txHash} shown={short(a.txHash, 14, 10)} />
          {never ? <span className="faint"> · never mined; not on any explorer</span> : null}
        </T>
      ) : null}
      {!never && a.block ? <T k="Block">{a.block}</T> : null}
      {a.gasUsed ? <T k="Gas used">{Number(a.gasUsed).toLocaleString("en-US")}</T> : null}
      {a.endpointMessage ? <T k="Network message">{a.endpointMessage}</T> : null}
      <T k="Software version">
        {s.stateBefore.version} → {s.stateAfter.version}
      </T>
      <T k="Implementation">
        <span className="mono">
          {short(s.stateBefore.implementation, 10, 6)} → {short(s.stateAfter.implementation, 10, 6)}
        </span>
      </T>
      <T k="Lock counter">
        {s.stateBefore.lockNonce} → {s.stateAfter.lockNonce}
      </T>
      <T k="Fields changed">{s.changed.length ? s.changed.join(", ") : "none"}</T>
      {a.gasUsed && (a as { feeWei?: string }).feeWei ? <T k="Fee paid">{wei((a as { feeWei?: string }).feeWei)}</T> : null}
    </dl>
  );
}

/** The five-part reading of a scenario, for people who do not read error codes. */
export function ScenarioStory({ v }: { v: View }) {
  const { s, p } = v;
  const tone = p.kind === "success" || p.kind === "setup" ? "ok" : p.kind === "refused" ? "" : "bad";
  const rows: [string, React.ReactNode][] = [
    ["What was attempted", p.attempt],
    ["What happened", <span className={tone}>{whatHappened(v)}</span>],
    ["Why", p.why],
    ["Did the protected state change?", stateNote(s)],
  ];
  return (
    <>
      <dl className="story">
        {rows.map(([k, val], i) => (
          <div key={k}>
            <dt>
              <span className="story__n">{i + 1}</span>
              {k}
            </dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>
      <details className="tech">
        <summary>Technical evidence</summary>
        <TechEvidence v={v} />
      </details>
    </>
  );
}

export function OutcomeBadge({ v }: { v: View }) {
  const k = v.p.kind;
  return (
    <span className={`obadge obadge--${k}`}>
      <span aria-hidden="true">{k === "blocked" ? "✕" : k === "refused" ? "⊘" : "✓"}</span> {OUTCOME_LABEL[k]}
    </span>
  );
}

export function ResultList({ items }: { items: View[] }) {
  return (
    <ul className="results">
      {items.map((v) => (
        <li key={v.s.id}>
          <span className="results__t">{v.p.title}</span>
          <OutcomeBadge v={v} />
        </li>
      ))}
    </ul>
  );
}

export function Addresses() {
  const st = evidence.stack;
  const rows: [string, string][] = [
    ["UpgradeLock", st.lock],
    ["Protected proxy (demo vault)", st.proxy],
    ["ProxyAdmin (owned by the lock)", st.proxyAdmin],
    ["Original software, V1", st.implementations.v1],
    ["Upgraded software, V2", st.implementations.v2],
    ["Malicious test software (never installed)", st.implementations.malicious],
    ["Guardian account", st.guardian],
    ["Guardian key hash", st.guardianKeyHash],
    ["Demo deployer / depositor", st.deployer],
  ];
  return (
    <dl className="kvs">
      {rows.map(([k, v]) => (
        <T key={k} k={k}>
          <CopyHash value={v} shown={short(v, 12, 8)} />
        </T>
      ))}
    </dl>
  );
}

export function CreationTxs() {
  const c = evidence.stack.creationTxs;
  return (
    <dl className="kvs">
      {Object.entries(c).map(([k, v]) => (
        <T key={k} k={`Creation: ${k}`}>
          <CopyHash value={v} shown={short(v, 12, 8)} />
        </T>
      ))}
    </dl>
  );
}
