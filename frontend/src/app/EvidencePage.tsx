import { Fragment, useEffect, useState, type ReactNode } from "react";
import evUrl from "@evidence/demo-evidence-diana-2026-11-30.json?url";
import { Badge, Card, Facts, Hash, PageHead, Tabs } from "./kit";
import { Icon } from "./icons";
import { DOWNLOAD_NAME, KIND, demoTitle, fmtInt, tally } from "./model";
import { TechEvidence } from "./TechEvidence";
import { LIMITS } from "../components/limits";
import { chronological } from "../data/scenarios";
import { evidence, fmtUtc, short } from "../data/evidence";
import { EXPLORER, RPC } from "../data/chain";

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
  { tier: "T3", what: "Live Diana testnet: the nine recorded scenarios", result: `${tally.matched} of ${tally.total} matched`, when: "2026-11-30" },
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

const TABS = [
  { id: "transactions", label: "Transactions", count: tally.total },
  { id: "contracts", label: "Contracts" },
  { id: "verification", label: "Verification" },
  { id: "limitations", label: "Limitations", count: LIMITS.length },
];

function Summary({ icon, value, label, sub, tone }: { icon: "check" | "evidence" | "alert"; value: string; label: string; sub: string; tone: "ok" | "neutral" | "warn" }) {
  return (
    <section className={`c-card c-sum c-sum--${tone}`} aria-label={label}>
      <span className="c-sum__ico" aria-hidden="true">
        <Icon name={icon} size={18} />
      </span>
      <div>
        <p className="c-sum__v">{value}</p>
        <h2 className="c-sum__l">{label}</h2>
        <p className="c-sum__s">{sub}</p>
      </div>
    </section>
  );
}

function Table({ head, children, caption, className = "" }: { head: string[]; children: ReactNode; caption: string; className?: string }) {
  return (
    <div className="c-tablewrap" tabIndex={0} role="region" aria-label={caption}>
      <table className={`c-table ${className}`}>
        <caption className="c-sr">{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Transactions() {
  const [open, setOpen] = useState<string | null>(null);
  const c = evidence.stack.creationTxs;
  const arming = evidence.arming;
  return (
    <>
      <Card title="Recorded scenarios" aside={<Badge tone="neutral">{evidence.tier}</Badge>} pad={false}>
        <Table head={["#", "Scenario", "Result", "Transaction", "Block", ""]} caption="Recorded scenarios and their transactions">
          {chronological.map((v, n) => {
            const k = KIND[v.p.kind];
            const never = v.p.kind === "refused";
            const isOpen = open === v.s.id;
            return (
              <Fragment key={v.s.id}>
                <tr className={isOpen ? "is-open" : ""}>
                  <td className="c-mono c-faint">{n + 1}</td>
                  <th scope="row">
                    <span className="c-mono c-faint">{v.s.id}</span> {demoTitle(v.s.id, v.p.title)}
                  </th>
                  <td>
                    <Badge tone={k.tone} icon={k.icon}>
                      {k.label}
                    </Badge>
                  </td>
                  <td>
                    {never ? (
                      <span className="c-faint">never mined</span>
                    ) : v.s.actual.txHash ? (
                      <Hash value={v.s.actual.txHash} shown={short(v.s.actual.txHash, 10, 8)} label={`${v.s.id} transaction hash`} />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="c-mono">{never ? "—" : fmtInt(v.s.actual.block ?? 0)}</td>
                  <td>
                    <button type="button" className="c-btn c-btn--sm" aria-expanded={isOpen} aria-controls={`tx-${v.s.id}`} onClick={() => setOpen(isOpen ? null : v.s.id)}>
                      {isOpen ? "Hide" : "Details"}
                    </button>
                  </td>
                </tr>
                {isOpen ? (
                  <tr className="c-table__detail" id={`tx-${v.s.id}`}>
                    <td colSpan={6}>
                      <TechEvidence v={v} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </Table>
        <p className="c-note c-pad">
          {tally.contract} rejected by contracts · {tally.network} refused by the network&rsquo;s scoped window (not by the lock) · {tally.upgrade} authorized
          upgrade · {tally.deposit} setup deposit. The refused transfer never reached a block, so it has no explorer page. Look up the others in the{" "}
          <a href={EXPLORER} target="_blank" rel="noreferrer noopener">
            QoreChain explorer
          </a>{" "}
          (switch to Testnet); it has no source verification, and no deep links are offered because their format is unverified.
        </p>
      </Card>

      <Card title="Deployment and arming transactions" pad={false}>
        <p className="c-note c-pad">
          Disposable demonstration stack, not K2-gated. The lock&rsquo;s constructor pinned the guardian key; the proxy&rsquo;s upgrade admin was then handed to the
          lock (the arming transaction), with checks before and after.
        </p>
        <Table head={["Transaction", "Hash"]} caption="Deployment and arming transactions">
          {Object.entries(c).map(([k, v]) => (
            <tr key={k}>
              <th scope="row">Creation: {k}</th>
              <td>
                <Hash value={v} shown={short(v, 12, 8)} label={`${k} creation transaction hash`} />
              </td>
            </tr>
          ))}
          {arming ? (
            <tr>
              <th scope="row">Arming (ProxyAdmin handed to the lock)</th>
              <td>
                <Hash value={arming.txHash} shown={short(arming.txHash, 12, 8)} label="arming transaction hash" />
                <span className="c-faint">
                  {" "}
                  · {arming.checksBefore.length} checks before, {arming.checksAfter.length} after, all passed
                </span>
              </td>
            </tr>
          ) : null}
        </Table>
      </Card>
    </>
  );
}

function Contracts() {
  const st = evidence.stack;
  const rows: [string, string, string][] = [
    ["UpgradeLock", st.lock, "Checks the guardian's approval, then upgrades"],
    ["Protected proxy (demo vault)", st.proxy, "The vault that holds the test QOR"],
    ["ProxyAdmin", st.proxyAdmin, "Owned by the lock after arming"],
    ["Original software, V1", st.implementations.v1, "Implementation behind the proxy at the start"],
    ["Upgraded software, V2", st.implementations.v2, "Installed by the approved upgrade"],
    ["Malicious test software", st.implementations.malicious, "Never installed; used in scenario LV-05"],
    ["Guardian account", st.guardian, "Holds the registered ML-DSA-87 key"],
    ["Guardian key hash", st.guardianKeyHash, "Public hash of the guardian's key, pinned in the lock"],
    ["Demo deployer / depositor", st.deployer, "Disposable account used to deploy and deposit"],
  ];
  return (
    <Card title="Deployed contracts and accounts" aside={<Badge tone="neutral">chain {evidence.chainId}</Badge>} pad={false}>
      <Table head={["Name", "Address", "Role"]} caption="Deployed contracts and accounts">
        {rows.map(([k, a, r]) => (
          <tr key={k}>
            <th scope="row">{k}</th>
            <td>
              <Hash value={a} shown={short(a, 12, 8)} label={k} />
            </td>
            <td className="c-faint">{r}</td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}

function Verification() {
  const hash = useFileHash();
  return (
    <>
      <Card title="Verification by tier" pad={false}>
        <Table head={["Tier", "What", "Result", "When"]} caption="Verification by tier">
          {TIERS.map((t) => (
            <tr key={t.what}>
              <th scope="row" className="c-mono">
                {t.tier}
              </th>
              <td>{t.what}</td>
              <td>{t.result.startsWith("not run") ? <Badge tone="warn">{t.result}</Badge> : t.result}</td>
              <td className="c-faint">{t.when}</td>
            </tr>
          ))}
        </Table>
        <p className="c-note c-pad">T1 mocked · T2 genuine offline · T3 live Diana, as defined in the project&rsquo;s test strategy. Figures are quoted from the project log.</p>
      </Card>

      <Card title="Security reviews and audit status" aside={<Badge tone="warn">No professional audit</Badge>} pad={false}>
        <p className="c-callout c-pad">
          <strong>No independent professional audit is claimed.</strong> The QCAI two-stage audit has not been run, so there is no audit report. The reviews below are
          not audits and not release clearances.
        </p>
        <Table head={["Review", "Scope", "Result", "Independence"]} caption="Security reviews">
          {REVIEWS.map((r) => (
            <tr key={r.who}>
              <th scope="row">{r.who}</th>
              <td>{r.scope}</td>
              <td>{r.result}</td>
              <td className="c-faint">{r.indep}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Evidence artifact and metadata" aside={<Badge tone="neutral">public fields only</Badge>}>
        <Facts
          rows={[
            ["Schema", evidence.schema],
            ["Tier", evidence.tier],
            ["Built", fmtUtc(evidence.utc)],
            ["Code commit", <Hash key="c" value={evidence.commit} shown={short(evidence.commit, 10, 6)} label="code commit" />],
            ["Chain", `Diana testnet, EVM chain ${evidence.chainId}`],
            ["Source endpoint", evidence.source],
            ["Live-read endpoint (this console)", RPC],
            [
              "File SHA-256",
              hash === null ? (
                "computing in your browser…"
              ) : hash === "unavailable" ? (
                "could not be computed here"
              ) : (
                <>
                  <Hash value={hash} shown={`${hash.slice(0, 16)}…${hash.slice(-8)}`} label="evidence file SHA-256" />
                  <span className="c-faint"> · the project log records 447cd349…94ff</span>
                </>
              ),
            ],
          ]}
        />
        <div className="c-actions">
          <a className="c-btn c-btn--primary" href={evUrl} download={DOWNLOAD_NAME}>
            <Icon name="download" size={14} /> Download evidence (JSON)
          </a>
          <a className="c-btn" href={evUrl} target="_blank" rel="noreferrer noopener">
            <Icon name="external" size={14} /> Open raw file
          </a>
        </div>
        <p className="c-callout">
          <strong>Trust qualification.</strong> {evidence.trust} Chain facts are one operator&rsquo;s claim. The evidence contains only public fields; no keys or
          approval files are in this repository or on this site.
        </p>
      </Card>
    </>
  );
}

function Limitations() {
  return (
    <>
      <Card title="The guarantee, and its conditions">
        <p>
          Upgrades through the protected path need an approval signed by the guardian&rsquo;s post-quantum key, checked on the blockchain. A stolen administrator key
          alone cannot install new software through that path.
        </p>
        <p className="c-note">
          Conditions: the proxy&rsquo;s upgrade admin must be owned by the lock; the guardian key must stay registered and pinned; the implementation must have no
          alternate upgrade route. It covers the protected upgrade path only: it does not protect against bugs or other vulnerabilities in the contract itself. If the key is lost or rotated the lock becomes permanently inert.
        </p>
      </Card>
      <Card title="Complete security limitations" aside={<Badge tone="warn">{LIMITS.length} stated</Badge>} pad={false}>
        <Table head={["Limitation", "What it means"]} caption="Security limitations">
          {LIMITS.map((l) => (
            <tr key={l.title}>
              <th scope="row">{l.title}</th>
              <td>{l.text}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}

export function EvidencePage() {
  const [tab, setTab] = useState("transactions");
  return (
    <>
      <PageHead
        title="Security & Evidence"
        sub="What was tested, what was proven, and what was not. Every claim comes from one committed evidence file."
        actions={
          <a className="c-btn c-btn--primary" href={evUrl} download={DOWNLOAD_NAME}>
            <Icon name="download" size={14} /> Download evidence
          </a>
        }
      />

      <div className="c-sums">
        <Summary icon="check" tone="ok" value={`${tally.matched} of ${tally.total}`} label="Recorded scenarios matched" sub={`Live Diana testnet, ${fmtUtc(evidence.utc).slice(0, 10)}. Replay of saved evidence.`} />
        <Summary
          icon="evidence"
          tone="neutral"
          value={String(tally.mined)}
          label="Mined scenario transactions"
          sub={`${tally.contract} rejected by contracts, ${tally.deposit} deposit, ${tally.upgrade} upgrade. The ninth was refused before mining.`}
        />
        <Summary icon="alert" tone="warn" value="Not run" label="Current QCAI audit status" sub="No audit report exists. Reviews are listed under Verification and are not audits." />
      </div>

      <Tabs tabs={TABS} active={tab} onChange={setTab} label="Evidence sections" idBase="ev" />
      <div role="tabpanel" id={`ev-panel-${tab}`} aria-labelledby={`ev-tab-${tab}`} className="c-panel" tabIndex={-1}>
        {tab === "transactions" ? <Transactions /> : null}
        {tab === "contracts" ? <Contracts /> : null}
        {tab === "verification" ? <Verification /> : null}
        {tab === "limitations" ? <Limitations /> : null}
      </div>
    </>
  );
}
