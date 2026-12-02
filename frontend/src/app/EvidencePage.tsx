import { Fragment, useEffect, useState, type ReactNode } from "react";
import evUrl from "@evidence/demo-evidence-diana-2026-11-30.json?url";
import { Badge, Card, Disclosure, Facts, Hash, PageHead, Tabs } from "./kit";
import { Icon } from "./icons";
import { DOWNLOAD_NAME, KIND, demoTitle, fmtInt, labOrder, tally } from "./model";
import { TechEvidence, expectation } from "./TechEvidence";
import { evidence, fmtUtc, short } from "../data/evidence";
import { EXPLORER, RPC } from "../data/chain";

/** SHA-256 recorded for the evidence file in the project log when it was committed. */
const RECORDED_SHA256 = "447cd349b4b5a0b770fe3057c96308732a065e8e7356d8b2922d5be5b9af94ff";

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

/** Test results by category. Figures are quoted from the project log with their own scope and date; they are not summed. */
const TESTS: { what: string; scope: string; result: string; when: string; tier: string; ok: boolean }[] = [
  { what: "Live testnet scenarios", scope: "The nine recorded scenarios on the Diana testnet", result: `${tally.matched} of ${tally.total} matched`, when: "2026-11-30", tier: "T3", ok: true },
  { what: "Smart contract tests", scope: "Foundry suite, mocked verifier and genuine-signature fixtures", result: "193 of 193 passed", when: "2026-11-27 (contracts unchanged since)", tier: "T1 / T2", ok: true },
  { what: "Transaction tooling, end to end (local)", scope: "The demonstration sender against a local chain", result: "57 of 57 passed", when: "2026-11-29", tier: "T1", ok: true },
  { what: "Targeted mutation checks", scope: "The demonstration sender", result: "48 of 48 killed", when: "2026-11-29", tier: "T1", ok: true },
  { what: "Website unit tests", scope: "Update request preparation and export (mocked network)", result: "16 of 16 passed", when: "2026-12-02", tier: "T1", ok: true },
  { what: "Scripted browser checks", scope: "All five console sections, navigation and layout (production build, read-only live reads)", result: "86 of 86 passed", when: "2026-12-02", tier: "T3 read-only", ok: true },
  { what: "QCAI automated assessment", scope: "Stage 1 and Stage 2, EVM/Solidity setting; findings investigated, 8 regression tests added", result: "85/100 and 85/100, four findings each", when: "2026-12-02", tier: "—", ok: true },
  { what: "Browser-wallet signing (QoreX signArbitrary)", scope: "Signing an approval from the browser", result: "Not tested", when: "—", tier: "—", ok: false },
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
    scope: "The tool that deployed and exercised the demonstration contracts",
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
  { id: "transactions", label: "Transactions" },
  { id: "contracts", label: "Contracts" },
  { id: "assurance", label: "Security Assurance" },
  { id: "scope", label: "Security & Scope" },
];

const CREATION_LABEL: Record<string, string> = {
  lock: "Security Lock (UpgradeLock)",
  proxy: "Vault Contract (proxy and its ProxyAdmin)",
  v1: "Original software (V1)",
  v2: "Updated software (V2)",
  malicious: "Malicious test software",
};

function Table({ head, children, caption, className = "" }: { head: string[]; children: ReactNode; caption: string; className?: string }) {
  return (
    <div className="c-tablewrap" tabIndex={0} role="region" aria-label={caption}>
      <table className={`c-table ${className}`}>
        <caption className="c-sr">{caption}</caption>
        <thead>
          <tr>
            {head.map((h, k) => (
              <th key={k} scope="col">
                {h || <span className="c-sr">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Transactions({ focus }: { focus?: string }) {
  const [open, setOpen] = useState<string | null>(focus ?? null);
  const c = evidence.stack.creationTxs;
  const arming = evidence.arming;

  useEffect(() => {
    if (!focus) return;
    setOpen(focus);
    window.setTimeout(() => document.getElementById(`row-${focus}`)?.scrollIntoView({ block: "center" }), 0);
  }, [focus]);

  return (
    <>
      <Card
        title="Recorded scenarios"
        aside={
          <span className="c-faint">
            {tally.matched} of {tally.total} matched · {fmtUtc(evidence.utc).slice(0, 10)}
          </span>
        }
        pad={false}
      >
        <Table head={["Scenario", "Result", "Transaction", "Block", ""]} caption="Recorded scenarios and their transactions" className="c-table--tx">
          {labOrder.map((v) => {
            const k = KIND[v.p.kind];
            const never = v.p.kind === "refused";
            const isOpen = open === v.s.id;
            const title = demoTitle(v.s.id, v.p.title);
            return (
              <Fragment key={v.s.id}>
                <tr className={isOpen ? "is-open" : ""} id={`row-${v.s.id}`}>
                  <th scope="row">{title}</th>
                  <td>
                    <Badge tone={k.tone} icon={k.icon}>
                      {k.label}
                    </Badge>
                  </td>
                  <td>
                    {never ? (
                      <span className="c-faint">never mined</span>
                    ) : v.s.actual.txHash ? (
                      <Hash value={v.s.actual.txHash} shown={short(v.s.actual.txHash, 10, 8)} label={`${title} transaction hash`} />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="c-mono">{never ? "—" : fmtInt(v.s.actual.block ?? 0)}</td>
                  <td>
                    <button
                      type="button"
                      className="c-btn c-btn--sm"
                      aria-expanded={isOpen}
                      aria-controls={`tx-${v.s.id}`}
                      aria-label={`${isOpen ? "Hide" : "Show"} details: ${title}`}
                      onClick={() => setOpen(isOpen ? null : v.s.id)}
                    >
                      {isOpen ? "Hide" : "Details"}
                    </button>
                  </td>
                </tr>
                {isOpen ? (
                  <tr className="c-table__detail" id={`tx-${v.s.id}`}>
                    <td colSpan={5}>
                      <p className="c-confirm">
                        <Icon name={v.s.matches ? "check" : "x"} size={13} /> {expectation(v)}
                      </p>
                      <TechEvidence v={v} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </Table>
        <p className="c-note c-pad">
          {tally.contract} rejected by contracts · {tally.network} refused by QoreChain&rsquo;s network transaction restrictions (not by the Security Lock) ·{" "}
          {tally.upgrade} authorized update · {tally.deposit} deposit. The network-refused transfer was never mined, so it has no block or explorer page. Look up the
          others in the{" "}
          <a href={EXPLORER} target="_blank" rel="noreferrer noopener">
            QoreChain explorer
          </a>{" "}
          (switch to Testnet). It has no source verification, and no direct transaction links are offered because their format is unverified.
        </p>
      </Card>

      <Disclosure summary="Deployment Records" icon="terminal">
        <p className="c-note">
          Disposable testnet contracts; they did not go through the project&rsquo;s K2 deployment gate. The Security Lock&rsquo;s constructor pinned the approver
          key; the vault&rsquo;s upgrade administrator was then handed to the lock (Protection Activation), with checks before and after.
        </p>
        <Table head={["Record", "Transaction hash"]} caption="Deployment records">
          {Object.entries(c).map(([k, v]) => (
            <tr key={k}>
              <th scope="row">
                Created: {CREATION_LABEL[k] ?? k} <span className="c-faint c-mono">({k})</span>
              </th>
              <td>
                <Hash value={v} shown={short(v, 12, 8)} label={`${k} creation transaction hash`} />
              </td>
            </tr>
          ))}
          {arming ? (
            <tr>
              <th scope="row">Protection Activation (ProxyAdmin handed to the Security Lock)</th>
              <td>
                <Hash value={arming.txHash} shown={short(arming.txHash, 12, 8)} label="protection activation transaction hash" />
                <span className="c-faint">
                  {" "}
                  · {arming.checksBefore.length} checks before, {arming.checksAfter.length} after, all passed
                </span>
              </td>
            </tr>
          ) : null}
        </Table>
        {arming ? (
          <Disclosure summary="Protection Activation check records">
            <div className="c-dev">
              <div>
                <h3 className="c-h3">Before</h3>
                <ul className="c-list">
                  {arming.checksBefore.map((x) => (
                    <li key={x} className="c-wrap">
                      {x}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="c-h3">After</h3>
                <ul className="c-list">
                  {arming.checksAfter.map((x) => (
                    <li key={x} className="c-wrap">
                      {x}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Disclosure>
        ) : null}
      </Disclosure>
    </>
  );
}

function Contracts() {
  const st = evidence.stack;
  const rows: [string, string, string, string][] = [
    ["Security Lock", "UpgradeLock", st.lock, "Verifies the Security Approver's approval, then installs the update"],
    ["Vault Contract", "proxy", st.proxy, "The protected contract that holds the test QOR"],
    ["Upgrade administrator", "ProxyAdmin", st.proxyAdmin, "Owned by the Security Lock after Protection Activation"],
    ["Original software", "V1 implementation", st.implementations.v1, "Installed behind the vault at the start"],
    ["Updated software", "V2 implementation", st.implementations.v2, "Installed by the authorized update"],
    ["Malicious test software", "malicious implementation", st.implementations.malicious, "Never installed; used in the software substitution test (LV-05)"],
    ["Security Approver account", "guardian", st.guardian, "Holds the registered ML-DSA-87 key"],
    ["Trusted key fingerprint", "guardianKeyHash", st.guardianKeyHash, "Public hash of the approver's key, pinned in the Security Lock"],
    ["Deployer and depositor", "deployer", st.deployer, "Disposable account used to deploy and deposit"],
  ];
  return (
    <Card title="Deployed contracts and accounts" aside={<span className="c-faint">Diana testnet · chain {evidence.chainId}</span>} pad={false}>
      <Table head={["Name", "Address", "Role"]} caption="Deployed contracts and accounts">
        {rows.map(([k, tech, a, r]) => (
          <tr key={k}>
            <th scope="row">
              {k}
              <span className="c-faint c-mono c-block">{tech}</span>
            </th>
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

function Assurance() {
  const hash = useFileHash();
  const matches = hash !== null && hash !== "unavailable" && hash === RECORDED_SHA256;
  return (
    <>
      <Card title="Test results" pad={false}>
        <Table head={["Category", "Scope", "Result", "Date"]} caption="Test results by category">
          {TESTS.map((t) => (
            <tr key={t.what}>
              <th scope="row">{t.what}</th>
              <td className="c-faint">{t.scope}</td>
              <td>{t.ok ? t.result : <Badge tone="warn">{t.result}</Badge>}</td>
              <td className="c-faint">{t.when}</td>
            </tr>
          ))}
        </Table>
        <div className="c-pad">
          <p className="c-note">Each figure has its own scope and date and is quoted from the project log. They are not added together.</p>
          <Disclosure summary="Test categories (technical)">
            <Facts
              rows={[
                ...TESTS.map((t) => [t.what, t.tier] as [string, ReactNode]),
                ["T1", "Mocked: local tests with a simulated verifier or chain"],
                ["T2", "Genuine offline: real ML-DSA-87 signatures, no network"],
                ["T3", "Live: the Diana testnet"],
              ]}
            />
          </Disclosure>
        </div>
      </Card>

      <Card title="Security assessments" aside={<Badge tone="warn">No professional audit</Badge>}>
        <Facts
          rows={[
            ["Independent professional audit", "None. No professional security audit has been carried out or is claimed."],
            [
              "QCAI automated assessment",
              "Two automated assessments, both run on 2026-12-02 on the EVM/Solidity setting: Stage 1 scored 85/100 (medium risk) with four findings, and Stage 2 scored 85/100 (medium risk) with four findings. Every finding was investigated and none led to a contract change. Stage 2 did not clear the findings: three recur and one low finding, about precompile call gas, is new in wording.",
            ],
            [
              "QCAI findings and outcomes",
              "Access control (medium): intentional design, submission is permissionless and the approver's signature is the authority. Nonce overflow (medium): false positive, arithmetic is checked. Precompile call safety and gas limiting (low): mitigated, the lock fails closed and a gas shortage can only block an upgrade, never authorise one. Deadline timing (info): intentional design.",
            ],
            ["QCAI reports", "Stage 1 report SHA-256 39e7503a…5fc7d; Stage 2 report SHA-256 2d9ad9cc…aa9b. The reports and the full analysis are in the repository (docs/audit/ and docs/AUDIT.md). They are automated assessments, not a certification."],
            ["AI-assisted reviews", "Several, listed below. They are not audits and not release clearances."],
          ]}
        />
        <Disclosure summary="Security review records" icon="terminal">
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
        </Disclosure>
      </Card>

      <Card title="Evidence file">
        <p className="c-plain">All recorded results on this site come from one committed file containing public fields only. No keys or approval files are in it.</p>
        <Facts
          rows={[
            [
              "SHA-256 (computed in your browser)",
              hash === null ? (
                "computing…"
              ) : hash === "unavailable" ? (
                "could not be computed here"
              ) : (
                <>
                  <Hash value={hash} shown={`${hash.slice(0, 16)}…${hash.slice(-8)}`} label="evidence file SHA-256" />{" "}
                  {matches ? (
                    <Badge tone="ok" icon="check">
                      Matches the recorded fingerprint
                    </Badge>
                  ) : (
                    <Badge tone="bad" icon="x">
                      Does not match the recorded fingerprint
                    </Badge>
                  )}
                </>
              ),
            ],
          ]}
        />
        <div className="c-actions">
          <a className="c-btn c-btn--primary" href={evUrl} download={DOWNLOAD_NAME}>
            <Icon name="download" size={14} /> Download Evidence (JSON)
          </a>
          <a className="c-btn" href={evUrl} target="_blank" rel="noreferrer noopener">
            <Icon name="external" size={14} /> Open raw file
          </a>
        </div>
        <p className="c-scope">
          <Icon name="alert" size={14} />
          <span>
            <strong>Trust.</strong> {evidence.trust}
          </span>
        </p>
        <Disclosure summary="Evidence metadata" icon="terminal">
          <Facts
            rows={[
              ["Schema", evidence.schema],
              ["Test category", `${evidence.tier} (live testnet)`],
              ["Built", fmtUtc(evidence.utc)],
              ["Original commit", <Hash key="c" value={evidence.commit} shown={short(evidence.commit, 10, 6)} label="original commit" />],
              ["Chain", `Diana testnet, EVM chain ${evidence.chainId}`],
              ["Source endpoint", evidence.source],
              ["Live-read endpoint (this console)", RPC],
              ["Recorded SHA-256", <Hash key="r" value={RECORDED_SHA256} shown={`${RECORDED_SHA256.slice(0, 16)}…${RECORDED_SHA256.slice(-8)}`} label="recorded SHA-256" />],
            ]}
          />
        </Disclosure>
      </Card>
    </>
  );
}

const DOCS = "https://github.com/osodotsol/qorsentinel/blob/main/";
const BOUNDARIES: { title: string; text: string }[] = [
  { title: "Testnet prototype", text: "QorSentinel runs on the QoreChain diana testnet (chain 9800) only. The post-quantum precompiles are not active on mainnet, where the lock would fail closed. It is not production security software." },
  { title: "Scope of protection", text: "It protects the ProxyAdmin upgrade path of compatible implementations, not other bugs in a contract. Authorisation is not code review: an approved implementation can still be malicious." },
  { title: "One pinned approver", text: "The Security Approver's key hash is pinned. If that key is lost or rotated, upgrade authority is permanently stranded; there is no recovery path in this version. Handing the ProxyAdmin to the lock is irreversible." },
  { title: "Trust in chain data", text: "This site reads one public RPC endpoint. The demonstration stack is disposable, trusts one operator and did not go through the project's K2 pre-transfer gate." },
  { title: "Workspace and signing", text: "One preconfigured workspace; no customer onboarding or wallet connection. Approvals are signed offline and executed with external tooling; the browser never signs or sends. QoreX signing has not been tested." },
  { title: "Assurance", text: "Two automated QCAI assessments (85/100 each, findings analysed) and AI-assisted reviews. No independent professional audit has been carried out, and nothing here is a certification." },
];

function Limitations() {
  return (
    <>
      <Card title="Protection scope">
        <p>
          Software updates through the protected path need an approval signed with the Security Approver&rsquo;s post-quantum key and verified on the blockchain. An
          administrator key alone cannot install new software through that path.
        </p>
        <p className="c-note">
          Conditions: the vault&rsquo;s upgrade administrator must be owned by the Security Lock, the approver key must stay registered and pinned, and the contract
          must have no alternate upgrade route.
        </p>
      </Card>
      <Card title="Security boundaries" pad={false}>
        <Table head={["Boundary", "What it means"]} caption="Security boundaries">
          {BOUNDARIES.map((l) => (
            <tr key={l.title}>
              <th scope="row">{l.title}</th>
              <td>{l.text}</td>
            </tr>
          ))}
        </Table>
        <p className="c-note c-pad">
          Full qualifications are in the repository:{" "}
          <a href={`${DOCS}SECURITY.md`} target="_blank" rel="noreferrer noopener">
            SECURITY.md
          </a>
          ,{" "}
          <a href={`${DOCS}docs/THREAT_MODEL.md`} target="_blank" rel="noreferrer noopener">
            threat model
          </a>
          ,{" "}
          <a href={`${DOCS}docs/INVARIANTS.md`} target="_blank" rel="noreferrer noopener">
            invariants
          </a>
          ,{" "}
          <a href={`${DOCS}docs/AUDIT.md`} target="_blank" rel="noreferrer noopener">
            audit record
          </a>{" "}
          and{" "}
          <a href={`${DOCS}docs/ONBOARDING_FEASIBILITY.md`} target="_blank" rel="noreferrer noopener">
            onboarding feasibility
          </a>
          .
        </p>
      </Card>
    </>
  );
}

export function EvidencePage({ view, item }: { view?: string; item?: string }) {
  const wanted = view === "limitations" ? "scope" : view;
  const fromRoute = TABS.some((t) => t.id === wanted) ? wanted! : "transactions";
  const [tab, setTab] = useState(fromRoute);
  useEffect(() => setTab(fromRoute), [fromRoute]);
  return (
    <>
      <PageHead
        title="Verification"
        sub="Explore security test results, security assessments and blockchain records."
        actions={
          <a className="c-btn c-btn--primary" href={evUrl} download={DOWNLOAD_NAME}>
            <Icon name="download" size={14} /> Download Evidence
          </a>
        }
      />

      <Tabs tabs={TABS} active={tab} onChange={setTab} label="Verification sections" idBase="ev" />
      <div role="tabpanel" id={`ev-panel-${tab}`} aria-labelledby={`ev-tab-${tab}`} className="c-panel" tabIndex={-1}>
        {tab === "transactions" ? <Transactions focus={view === "transactions" ? item : undefined} /> : null}
        {tab === "contracts" ? <Contracts /> : null}
        {tab === "assurance" ? <Assurance /> : null}
        {tab === "scope" ? <Limitations /> : null}
      </div>
    </>
  );
}
