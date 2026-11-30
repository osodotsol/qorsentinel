import { useEffect, useState, type ReactNode } from "react";
import evUrl from "@evidence/demo-evidence-diana-2026-11-30.json?url";
import { CopyHash } from "../components/ui";
import { Addresses, CreationTxs, OutcomeBadge, TechEvidence } from "../components/evidence";
import { Limits } from "../components/limits";
import { chronological } from "../data/scenarios";
import { counts, evidence, fmtUtc, short } from "../data/evidence";
import { EXPLORER, RPC } from "../data/chain";

function Sec({ id, n, title, children }: { id: string; n: string; title: string; children: ReactNode }) {
  return (
    <section className="ev" id={id} aria-labelledby={`${id}-t`}>
      <p className="label">{n}</p>
      <h2 id={`${id}-t`}>{title}</h2>
      {children}
    </section>
  );
}

function useFileHash() {
  const [h, setH] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const buf = await (await fetch(evUrl)).arrayBuffer();
        const d = await crypto.subtle.digest("SHA-256", buf);
        const hex = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
        if (alive) setH(hex);
      } catch {
        if (alive) setH("unavailable");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return h;
}

const TIERS: { tier: string; what: string; result: string; when: string }[] = [
  { tier: "T3", what: "Live Diana testnet: the nine recorded scenarios", result: `${counts.matched} of ${counts.total} matched`, when: "2026-11-30" },
  { tier: "T1 / T2", what: "Contract tests (Foundry, mocked and genuine-signature fixtures)", result: "193 of 193 passed", when: "2026-11-27, contracts unchanged since" },
  { tier: "T1", what: "Demonstration sender, local end-to-end", result: "57 of 57 passed", when: "2026-11-29" },
  { tier: "T1", what: "Sender mutation checks (targeted)", result: "48 of 48 killed", when: "2026-11-29" },
  { tier: "—", what: "QoreChain Contract Auditor (QCAI), two stages", result: "not run", when: "—" },
  { tier: "—", what: "QoreX browser-wallet signing (signArbitrary)", result: "not run", when: "—" },
  { tier: "—", what: "Automated tests of this website", result: "not run (type-checked and built only)", when: "—" },
];

const REVIEWS: { who: string; scope: string; result: string; indep: string }[] = [
  {
    who: "SG-2 · Codex, 2026-11-27 (commit f83b521)",
    scope: "Contracts, tools and tests against the invariants and threat model",
    result: "Conditional. No Critical or High in the contracts under the documented assumptions. Four Medium and two Low findings, all remediated.",
    indep: "Independent of the implementer",
  },
  {
    who: "SG-2R · ChatGPT (exported package)",
    scope: "The remediation, from a package with no repository, build or chain access",
    result: "Conditional pass. A follow-up pass was reported by the project owner; the written report is not in the repository. No live clearance.",
    indep: "Independent; limited access",
  },
  {
    who: "Demonstration sender, round 4 · Codex, 2026-11-29",
    scope: "The tool that deployed and exercised the demonstration stack",
    result: "Passed for the disposable demonstration only. The verdict was relayed by the owner; the written report is not in the repository.",
    indep: "Independent",
  },
  {
    who: "K2 gate and sender, rounds 1–3 · Claude Code",
    scope: "Self-reviews of the deployment gate and the sender",
    result: "Findings fixed; recorded in docs/reviews.",
    indep: "Not independent",
  },
  { who: "This website", scope: "Landing page and console", result: "Not reviewed by anyone else.", indep: "Not reviewed" },
];

export function EvidencePage() {
  const hash = useFileHash();
  const arming = evidence.arming;
  return (
    <>
      <div className="page-h">
        <p className="label">Security &amp; Evidence</p>
        <h1>What was tested, what was proven, and what was not.</h1>
        <p className="lede">
          Every claim here comes from one committed evidence file. Where something was not done, it says so plainly. Nothing on this page is an
          audit.
        </p>
      </div>

      <nav className="ev__toc label" aria-label="On this page">
        <a href="#ev-guarantee">Guarantee</a>
        <a href="#ev-results">Results</a>
        <a href="#ev-status">Verification</a>
        <a href="#ev-reviews">Reviews</a>
        <a href="#ev-deploy">Deployment</a>
        <a href="#ev-addr">Addresses</a>
        <a href="#ev-meta">Metadata</a>
        <a href="#ev-limits">Limitations</a>
      </nav>

      <Sec id="ev-guarantee" n="01" title="The guarantee, and its conditions">
        <p>
          Upgrades through the protected path need an approval signed by the guardian&rsquo;s post-quantum key, checked on the blockchain. A
          stolen administrator key alone cannot install new software through that path.
        </p>
        <p className="faint">
          Conditions: the proxy&rsquo;s upgrade admin must be owned by the lock; the guardian key must stay registered and pinned; the
          implementation must have no alternate upgrade route. If the key is lost or rotated the lock becomes permanently inert.
        </p>
      </Sec>

      <Sec id="ev-results" n="02" title="Verified scenario results">
        <div className="banner" role="note">
          <span className="tag">{evidence.tier}</span>
          <span className="tag">replay of saved evidence</span>
          <p>{evidence.label}</p>
        </div>
        <div className="tablewrap">
          <table className="ptable ptable--wide">
            <caption className="label">
              {counts.matched} of {counts.total} matched · {counts.contractLevel} rejected by contracts · {counts.windowLevel} refused by the
              network&rsquo;s scoped window (not by the lock) · 1 legitimate upgrade · 1 setup deposit
            </caption>
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Scenario</th>
                <th scope="col">Outcome</th>
                <th scope="col">Transaction</th>
                <th scope="col">Block</th>
              </tr>
            </thead>
            <tbody>
              {chronological.map((v) => (
                <tr key={v.s.id}>
                  <th scope="row" className="mono">{v.s.id}</th>
                  <td>{v.p.title}</td>
                  <td>
                    <OutcomeBadge v={v} />
                  </td>
                  <td className="mono">
                    {v.p.kind === "refused" ? (
                      <span className="faint">never mined</span>
                    ) : v.s.actual.txHash ? (
                      <CopyHash value={v.s.actual.txHash} shown={short(v.s.actual.txHash, 10, 8)} />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="mono">{v.p.kind === "refused" ? "—" : v.s.actual.block}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="faint">
          The window-refused transfer (LV-08) never reached a block, so it has no explorer page and is not linked. Look up the others in the{" "}
          <a href={EXPLORER} target="_blank" rel="noreferrer noopener">
            QoreChain explorer
          </a>{" "}
          (switch to Testnet); the explorer has no source verification.
        </p>
        {chronological.map((v) => (
          <details className="tech" key={v.s.id}>
            <summary>
              {v.s.id} · {v.p.title} · technical evidence
            </summary>
            <TechEvidence v={v} />
          </details>
        ))}
      </Sec>

      <Sec id="ev-status" n="03" title="Verification by tier">
        <div className="tablewrap">
          <table className="ptable ptable--wide">
            <thead>
              <tr>
                <th scope="col">Tier</th>
                <th scope="col">What</th>
                <th scope="col">Result</th>
                <th scope="col">When</th>
              </tr>
            </thead>
            <tbody>
              {TIERS.map((t) => (
                <tr key={t.what}>
                  <th scope="row" className="mono">{t.tier}</th>
                  <td>{t.what}</td>
                  <td className={t.result.startsWith("not run") ? "bad" : undefined}>{t.result}</td>
                  <td className="faint">{t.when}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="faint">T1 mocked · T2 genuine offline · T3 live Diana, as defined in the project&rsquo;s test strategy. Figures are quoted from the project log.</p>
      </Sec>

      <Sec id="ev-reviews" n="04" title="Security reviews and audit status">
        <p className="honest">
          <strong>No independent professional audit is claimed.</strong> The QCAI two-stage audit has not been run, so there is no audit report.
          The reviews below are not audits and not release clearances.
        </p>
        <div className="tablewrap">
          <table className="ptable ptable--wide">
            <thead>
              <tr>
                <th scope="col">Review</th>
                <th scope="col">Scope</th>
                <th scope="col">Result</th>
                <th scope="col">Independence</th>
              </tr>
            </thead>
            <tbody>
              {REVIEWS.map((r) => (
                <tr key={r.who}>
                  <th scope="row">{r.who}</th>
                  <td>{r.scope}</td>
                  <td>{r.result}</td>
                  <td className="faint">{r.indep}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Sec>

      <Sec id="ev-deploy" n="05" title="Deployment record">
        <p className="faint">
          Disposable demonstration stack, not K2-gated. The lock&rsquo;s constructor pinned the guardian key and the proxy&rsquo;s upgrade admin was
          then handed to the lock (the arming transaction), with checks before and after.
        </p>
        {arming ? (
          <dl className="kvs">
            <div className="kv">
              <dt>Arming transaction</dt>
              <dd>
                <CopyHash value={arming.txHash} shown={short(arming.txHash, 12, 8)} />
              </dd>
            </div>
            <div className="kv">
              <dt>Checks before / after</dt>
              <dd>
                {arming.checksBefore.length} before the transfer · {arming.checksAfter.length} after, all passed
              </dd>
            </div>
          </dl>
        ) : null}
        <CreationTxs />
      </Sec>

      <Sec id="ev-addr" n="06" title="Deployed contracts and accounts">
        <Addresses />
      </Sec>

      <Sec id="ev-meta" n="07" title="Evidence metadata and trust">
        <dl className="kvs">
          {(
            [
              ["Schema", evidence.schema],
              ["Tier", evidence.tier],
              ["Built", fmtUtc(evidence.utc)],
              ["Code commit", evidence.commit],
              ["Chain", `Diana testnet, EVM chain ${evidence.chainId}`],
              ["Source endpoint", evidence.source],
              ["Live-read endpoint (this console)", RPC],
            ] as [string, string][]
          ).map(([k, v]) => (
            <div className="kv" key={k}>
              <dt>{k}</dt>
              <dd className="mono">{v}</dd>
            </div>
          ))}
          <div className="kv">
            <dt>File SHA-256</dt>
            <dd className="mono">
              {hash === null ? "computing in your browser…" : hash === "unavailable" ? "could not be computed here" : <CopyHash value={hash} shown={`${hash.slice(0, 16)}…${hash.slice(-8)}`} />}
              <span className="faint"> · the project log records 447cd349…94ff</span>
            </dd>
          </div>
          <div className="kv">
            <dt>Raw file</dt>
            <dd>
              <a href={evUrl} target="_blank" rel="noreferrer noopener">
                Open the evidence JSON
              </a>
            </dd>
          </div>
        </dl>
        <p className="honest">
          <strong>Trust qualification.</strong> {evidence.trust} Chain facts are one operator&rsquo;s claim. The evidence contains only public
          fields; no keys or approval files are in this repository or on this site.
        </p>
      </Sec>

      <Sec id="ev-limits" n="08" title="Complete security limitations">
        <Limits />
      </Sec>
    </>
  );
}
