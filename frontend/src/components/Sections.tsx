import { useRef, useState, type ReactNode } from "react";
import { Arrow, CopyHash, PendingLink, Reveal, SectionHead } from "./ui";
import { counts, evidence, fmtUtc, short, upgrade, windowRefusals, contractRejections } from "../data/evidence";
import { chronological, narrative } from "../data/scenarios";
import { Wordmark } from "./Nav";
import { Addresses, OutcomeBadge, ResultList, ScenarioStory } from "./evidence";
import { Limits } from "./limits";

/* ---------------------------------------------------------------- shared diagram bits */

type Tone = "plain" | "threat" | "ok" | "dim";
function Node({ title, sub, tone = "plain", struck = false }: { title: string; sub?: string; tone?: Tone; struck?: boolean }) {
  return (
    <div className={`node node--${tone} ${struck ? "node--struck" : ""}`}>
      <span className="node__title">{title}</span>
      {sub ? <span className="node__sub">{sub}</span> : null}
    </div>
  );
}
const Link = ({ tone = "plain", label }: { tone?: Tone; label?: string }) => (
  <div className={`link link--${tone}`} aria-hidden="true">
    {label ? <span className="link__label">{label}</span> : null}
  </div>
);

/* ---------------------------------------------------------------- 02 problem */

export function Problem() {
  return (
    <section className="section" id="problem" aria-labelledby="problem-t">
      <div className="wrap">
        <SectionHead no="02" label="The problem" title={<span id="problem-t">What happens when the wrong person gets access?</span>}>
          Smart contracts can manage valuable assets and critical business operations. But if someone steals the key used to update them, they
          could replace trusted software with harmful code.
        </SectionHead>
        <Reveal>
          <figure className="diagram" aria-label="A stolen access key leads to unauthorized changes and puts the business and its funds at risk">
            <div className="flow">
              <Node title="Stolen access key" sub="One secret is enough" tone="threat" />
              <Link tone="threat" />
              <Node title="Unauthorized changes" sub="Trusted software replaced" tone="threat" />
              <Link tone="threat" />
              <Node title="Business and funds at risk" sub="Users and money exposed" tone="threat" />
            </div>
            <figcaption className="label">Without a second check, one stolen key can be enough.</figcaption>
          </figure>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- 03 solution */

export function Solution() {
  return (
    <section className="section" id="solution" aria-labelledby="solution-t">
      <div className="wrap">
        <SectionHead no="03" label="The solution" title={<span id="solution-t">An extra layer of protection.</span>}>
          QorSentinel adds an independent security checkpoint. Sensitive software upgrades must receive a separate approval before they can
          take effect.
        </SectionHead>
        <Reveal>
          <p className="lede lede--tight">
            Even if the original administrator&rsquo;s key is stolen, it alone cannot authorize an upgrade through the protected system.
          </p>
        </Reveal>
        <div className="contrast">
          <Reveal className="contrast__col">
            <p className="label label--threat">Without QorSentinel</p>
            <div className="stack">
              <Node title="Administrator key" sub="One secret" tone="threat" />
              <Link tone="threat" />
              <Node title="Software upgrade" sub="Allowed" tone="threat" />
            </div>
            <p className="contrast__cap">A stolen administrator key may permit unauthorized changes.</p>
          </Reveal>
          <Reveal className="contrast__col contrast__col--q" delay={90}>
            <p className="label label--accent">With QorSentinel</p>
            <div className="stack">
              <div className="stack__pair">
                <Node title="Admin key" sub="Not enough alone" tone="dim" struck />
                <Node title="Independent approval" sub="Required for every upgrade" tone="ok" />
              </div>
              <Link tone="ok" />
              <Node title="Protected upgrade" sub="Only the exact approved change" tone="ok" />
            </div>
            <p className="contrast__cap">An independent approval is required. Unauthorized upgrades through the protected path are blocked.</p>
          </Reveal>
        </div>
        <Reveal>
          <details className="tech tech--block">
            <summary>Technical architecture</summary>
            <div className="contrast contrast--inner">
              <div className="contrast__col">
                <p className="label label--threat">Conventional upgrade authority</p>
                <div className="stack">
                  <Node title="Admin key" sub="ECDSA. One secret." tone="threat" />
                  <Link tone="threat" />
                  <Node title="ProxyAdmin" sub="Owner = admin key" />
                  <Link tone="threat" />
                  <Node title="Proxy" sub="Upgraded on the key's say-so" />
                </div>
              </div>
              <div className="contrast__col contrast__col--q">
                <p className="label label--accent">QorSentinel protected path</p>
                <div className="stack">
                  <div className="stack__pair">
                    <Node title="Admin key" sub="No upgrade authority" tone="dim" struck />
                    <Node title="Guardian" sub="ML-DSA-87 approval of the exact upgrade" tone="ok" />
                  </div>
                  <Link tone="ok" label="signature" />
                  <Node title="UpgradeLock" sub="pqcVerify on chain, fail closed" tone="ok" />
                  <Link tone="ok" />
                  <Node title="ProxyAdmin" sub="Owned by the lock" />
                  <Link tone="ok" />
                  <Node title="Proxy" sub="Upgraded only after verification" />
                </div>
              </div>
            </div>
            <p className="tech__note">
              Anyone may relay an approved upgrade: the signature is the authority. The guarantee applies to implementations without alternate
              upgrade paths.
            </p>
          </details>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- 04 how it works */

const steps = [
  { n: "01", name: "Request a change", text: "The development team prepares the exact software update they want to install.", where: "Development team" },
  {
    n: "02",
    name: "Approve securely",
    text: "An independent security guardian approves the update using a post-quantum digital signature.",
    where: "Independent guardian",
  },
  {
    n: "03",
    name: "Verify and execute",
    text: "QorSentinel checks the approval on the blockchain. Only the exact authorized upgrade can proceed through the protected path.",
    where: "On the blockchain",
  },
];

export function How() {
  return (
    <section className="section" id="how" aria-labelledby="how-t">
      <div className="wrap">
        <SectionHead no="04" label="How it works" title={<span id="how-t">Three simple steps to a secure upgrade.</span>} />
        <Reveal>
          <ol className="steps">
            {steps.map((s, i) => (
              <li key={s.n} className="step">
                <div className="step__top">
                  <span className="step__n h-display">{s.n}</span>
                  {i < steps.length - 1 ? <span className="step__arrow" aria-hidden="true" /> : null}
                </div>
                <h3 className="step__name">{s.name}</h3>
                <p className="step__text">{s.text}</p>
                <p className={`step__where label ${i === 2 ? "label--accent" : ""}`}>{s.where}</p>
              </li>
            ))}
          </ol>
        </Reveal>
        <Reveal>
          <details className="msg">
            <summary className="msg__head label">
              <span>Technical details</span>
              <span className="msg__chev" aria-hidden="true">+</span>
            </summary>
            <div className="msg__tech">
              <ul className="step__detail mono">
                <li>Request: implementation address and code hash, calldata hash, nonce, deadline, chain id</li>
                <li>Approve: ML-DSA-87 signature (4,627 bytes) over the canonical text, domain-separated, never raw bytes</li>
                <li>Verify: pqcVerify precompile 0x…0a01 with the key from pqcKeyStatus 0x…0a02; any anomaly reverts</li>
              </ul>
              <p className="label">The exact text the guardian approves (v1, template)</p>
              <pre className="msg__body" tabIndex={0} aria-label="Canonical approval message template">
{`QorSentinel UpgradeLock v1
action: upgrade
evm-chain-id: 9800
lock: 0x<40 hex>
proxy: 0x<40 hex>
implementation: 0x<40 hex>
implementation-codehash: 0x<64 hex>
calldata-keccak256: 0x<64 hex>
nonce: <decimal>
deadline: <unix seconds>`}
              </pre>
            </div>
            <p className="msg__note label">
              Prefixed on signing with “qorechain-msg-v1|qorechain-diana|”. Demonstration approvals were signed offline with the project CLI;
              browser-wallet signing has not been verified.
            </p>
          </details>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- 05 proof */

export function Proof() {
  const up = upgrade;
  const rows = [...contractRejections, ...windowRefusals];
  const kv = (k: string, v: ReactNode) => (
    <div className="kv">
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
  const d0 = chronological.find((v) => v.s.id === "D0");
  const all = [...narrative.filter((v) => v.p.kind !== "success"), ...narrative.filter((v) => v.p.kind === "success"), ...(d0 ? [d0] : [])];
  return (
    <section className="section" id="proof" aria-labelledby="proof-t">
      <div className="wrap">
        <SectionHead no="05" label="On-chain proof" title={<span id="proof-t">Real protection. Real blockchain results.</span>}>
          We tested QorSentinel against unauthorized upgrades, forged approvals and attempts to manipulate approved software changes on
          QoreChain&rsquo;s Diana testnet. Every recorded scenario produced its expected outcome.
        </SectionHead>

        <Reveal>
          <div className="banner" role="note">
            <span className="tag">testnet</span>
            <p>{evidence.label}</p>
          </div>
        </Reveal>

        <Reveal>
          <ResultList items={all} />
          <p className="faint-note label">
            {counts.matched} of {counts.total} recorded scenarios matched their expected outcome: {counts.contractLevel} rejected by the
            contracts, {counts.windowLevel} refused by the network&rsquo;s scoped window, the legitimate upgrade accepted, and the setup deposit
            accepted.
          </p>
        </Reveal>

        <Reveal>
          <details className="tech tech--block">
            <summary>Technical details: transactions, addresses, hashes</summary>
            {up ? (
              <article className="proofcard" aria-label="Verified upgrade">
                <header className="proofcard__head">
                  <p className="label label--accent">
                    <span className="dot" aria-hidden="true" /> {up.id} · Verified upgrade · submitted by a relayer, not the guardian
                  </p>
                  <h3>V1 → V2, authorized by the guardian&rsquo;s ML-DSA-87 signature</h3>
                </header>
                <div className="proofcard__body">
                  <div className="swap">
                    <div>
                      <span className="label">Before</span>
                      <p className="swap__v">version {up.stateBefore.version}</p>
                      <CopyHash value={up.stateBefore.implementation} shown={short(up.stateBefore.implementation, 8, 6)} />
                    </div>
                    <span className="swap__arrow" aria-hidden="true">→</span>
                    <div>
                      <span className="label label--accent">After</span>
                      <p className="swap__v ok">version {up.stateAfter.version}</p>
                      <CopyHash value={up.stateAfter.implementation} shown={short(up.stateAfter.implementation, 8, 6)} />
                    </div>
                  </div>
                  <dl className="kvs">
                    {kv("Lock nonce", `${up.stateBefore.lockNonce} → ${up.stateAfter.lockNonce}`)}
                    {kv("Transaction", up.actual.txHash ? <CopyHash value={up.actual.txHash} shown={short(up.actual.txHash, 12, 8)} /> : "—")}
                    {kv("Block · gas used", `${up.actual.block} · ${Number(up.actual.gasUsed).toLocaleString("en-US")}`)}
                  </dl>
                </div>
              </article>
            ) : null}
            <div className="tablewrap">
              <table className="ptable">
                <caption className="label">
                  {counts.rejected} unauthorized attempts: {counts.contractLevel} rejected by contracts, {counts.windowLevel} refused by the
                  chain&rsquo;s scoped window. State unchanged in every case.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">ID</th>
                    <th scope="col">Attempt</th>
                    <th scope="col">Result</th>
                    <th scope="col">Transaction</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id}>
                      <th scope="row" className="mono">{s.id}</th>
                      <td>{s.title}</td>
                      <td className="mono res--threat">
                        {s.expected.outcome === "refused-by-window" ? "refused by the network's scoped window" : s.actual.errorName}
                      </td>
                      <td className="mono">
                        {s.expected.outcome === "refused-by-window" ? (
                          <span className="faint">never mined</span>
                        ) : s.actual.txHash ? (
                          <>
                            <CopyHash value={s.actual.txHash} shown={short(s.actual.txHash, 8, 6)} />
                            <span className="faint"> · block {s.actual.block}</span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Addresses />
          </details>
          <div className="cta-row cta-row--after">
            <a className="btn btn--primary" href="#/app/evidence">
              Explore the Verification <Arrow />
            </a>
            <p className="cta-note">{evidence.trust}</p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- 06 attack lab (landing teaser) */

export function AttackLab() {
  const items = narrative;
  const [sel, setSel] = useState(items[0]?.s.id);
  const panel = useRef<HTMLDivElement>(null);
  const v = items.find((i) => i.s.id === sel) ?? items[0];
  return (
    <section className="section" id="attack-lab" aria-labelledby="lab-t">
      <div className="wrap">
        <SectionHead no="06" label="Security Lab" title={<span id="lab-t">See what happens when someone tries to break in.</span>}>
          Experience QorSentinel&rsquo;s protection through actual recorded security scenarios. Choose an attack, see what happened and
          discover why the unauthorized operation was rejected.
        </SectionHead>
        <Reveal>
          <div className="cta-row">
            <a className="btn btn--primary" href="#/app/lab">
              Enter the Security Lab <Arrow />
            </a>
            <p className="cta-note">The full lab has step-by-step replay and all nine scenarios.</p>
          </div>
        </Reveal>
        <Reveal>
          <div className="lab" ref={panel}>
            <div className="lab__bar">
              <span className="tag tag--solid">Recorded replay</span>
              <span className="label">
                Historical evidence from {fmtUtc(evidence.utc)}. Viewing it sends nothing and simulates nothing live.
              </span>
            </div>
            <div className="lab__body">
              <ul className="lab__list" aria-label="Recorded scenarios">
                {items.map((i) => (
                  <li key={i.s.id}>
                    <button
                      type="button"
                      aria-pressed={i.s.id === v?.s.id}
                      className={`lab__item ${i.s.id === v?.s.id ? "is-on" : ""}`}
                      onClick={() => setSel(i.s.id)}
                    >
                      <span className="lab__t">{i.p.title}</span>
                      <OutcomeBadge v={i} />
                    </button>
                  </li>
                ))}
              </ul>
              {v ? (
                <div className="lab__detail" aria-live="polite">
                  <p className={`label ${v.p.kind === "success" ? "label--accent" : "label--threat"}`}>
                    {v.p.kind === "success" ? "Legitimate upgrade" : "Unauthorized attempt"}
                  </p>
                  <h3>{v.p.title}</h3>
                  <ScenarioStory v={v} />
                </div>
              ) : null}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- 07 final CTA + footer */

export function FinalCta() {
  return (
    <section className="section final" aria-labelledby="final-t">
      <div className="final__hatch hatch" aria-hidden="true" />
      <div className="wrap final__in">
        <Reveal>
          <p className="label">07 — Next</p>
          <h2 id="final-t" className="h-display final__t">
            Build with confidence.
            <br />
            Upgrade with protection.
          </h2>
          <p className="lede final__lede">
            Discover how independent post-quantum authorization can strengthen the security of upgradeable blockchain applications.
          </p>
          <div className="cta-row">
            <a className="btn btn--primary" href="#/app/overview">
              Launch QorSentinel <Arrow />
            </a>
            <a className="btn" href="#/app/lab">
              Explore Security Lab
            </a>
          </div>
          <p className="cta-note">
            The app monitors upgrade protection live, prepares unsigned update requests for offline approval, replays recorded security tests and
            provides verifiable evidence. It does not sign approvals or submit transactions.
          </p>
        </Reveal>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap foot__grid">
        <div>
          <Wordmark />
          <p className="foot__sm">An independent post-quantum security layer for smart contract upgrades.</p>
        </div>
        <div>
          <p className="label">Explore</p>
          <ul className="foot__list">
            <li>
              <a href="#/app/overview">Security Overview</a>
            </li>
            <li>
              <a href="#/app/lab">Security Lab</a>
            </li>
            <li>
              <a href="#/app/evidence">Verification</a>
            </li>
            <li>
              <PendingLink className="foot__pending" tag="soon" why="Documentation lives in the repository (docs/) and is not hosted yet.">
                Documentation
              </PendingLink>
            </li>
            <li>
              <PendingLink className="foot__pending" tag="soon" why="The repository has no public remote yet.">
                GitHub
              </PendingLink>
            </li>
          </ul>
        </div>
        <div>
          <p className="label">Network</p>
          <p className="foot__sm">
            QoreChain Diana testnet · EVM chain {evidence.chainId}
            <br />
            Testnet only. No mainnet deployment.
          </p>
        </div>
      </div>
      <div className="wrap">
        <details className="tech tech--block foot__limits">
          <summary>Security limitations and qualifications</summary>
          <Limits />
        </details>
      </div>
      <div className="wrap foot__base label">
        <span>© QorSentinel · Apache-2.0</span>
        <span>Fonts: Space Grotesk, Geist, IBM Plex Mono (OFL-1.1) · React, Vite, viem (MIT)</span>
      </div>
    </footer>
  );
}
