import { useEffect, useRef, useState, type ReactNode } from "react";
import { Badge, Card, CopyBlock, Disclosure, Facts, Hash, PageHead, Src, Tabs } from "./kit";
import { SecureUpdate } from "./secure/SecureUpdate";
import { useSnapshot } from "./useSnapshot";
import { Icon, type IconName } from "./icons";
import { completedUpdates } from "./derived";
import { fmtInt, weiToQor } from "./model";
import { evidence, fmtUtc, short, upgrade } from "../data/evidence";
import { HREF } from "../lib/route";

const CMD = `npm run approve -- --rpc <url> --lock <lock address> --proxy <proxy address> \\
  --implementation <new implementation> [--data <init calldata>] \\
  --ttl <seconds> --expect-codehash <code hash from your own build> \\
  --expect-nonce <upgrades executed so far> --key-file <outside the repository>`;

const STAGES: { id: string; title: string; who: string; icon: IconName }[] = [
  { id: "request", title: "Request", who: "Development team", icon: "terminal" },
  { id: "approval", title: "Independent approval", who: "Security Approver, offline", icon: "authorize" },
  { id: "verification", title: "Verification", who: "The network's signature verifier", icon: "shieldcheck" },
  { id: "execution", title: "Installation", who: "Any transaction sender", icon: "upgrade" },
];

const VIEWS = [
  { id: "new", label: "New Update" },
  { id: "history", label: "Update History" },
];

export function Upgrades({ view, item }: { view?: string; item?: string }) {
  const active = view === "history" ? "history" : "new";
  return (
    <>
      <PageHead title="Secure Updates" sub="Prepare a software update for independent approval, and review completed updates." />
      <Tabs tabs={VIEWS} active={active} onChange={(id) => (window.location.hash = id === "history" ? HREF.history : HREF.newUpdate)} label="Secure Updates views" idBase="su" />
      <div role="tabpanel" id={`su-panel-${active}`} aria-labelledby={`su-tab-${active}`} className="c-panel" tabIndex={-1}>
        {active === "new" ? <SecureUpdate /> : <History openApproval={item === "approval"} />}
      </div>
    </>
  );
}

function History({ openApproval }: { openApproval: boolean }) {
  const [n, setN] = useState(0);
  const [showProcess, setShowProcess] = useState(openApproval);
  const procRef = useRef<HTMLElement>(null);
  const { snap } = useSnapshot();
  const up = upgrade;
  const calls = Object.fromEntries(evidence.calls.map((c) => [c.id, c]));
  const find = (id: string) => evidence.scenarios.find((s) => s.id === id);
  const st = evidence.stack;
  const before = up?.stateBefore;
  const after = up?.stateAfter;
  const done = n === 3;
  const updates = completedUpdates(snap);

  useEffect(() => {
    if (openApproval) {
      setShowProcess(true);
      window.setTimeout(() => procRef.current?.scrollIntoView({ block: "start" }), 0);
    }
  }, [openApproval]);

  const capAfter = after?.depositCap ? `${weiToQor(after.depositCap)} QOR` : "none";
  const balanceSame = before?.vaultBalanceWei === after?.vaultBalanceWei;

  const stageBody: Record<string, ReactNode> = {
    request: (
      <>
        <p>The team chose the exact software to install and the setup call to run with it. Nothing changed yet, and the team alone could not approve it.</p>
        <Facts
          rows={[
            ["Vault Contract", <Hash key="p" value={st.proxy} shown={short(st.proxy, 10, 8)} label="Vault Contract address" />],
            ["Current software (V1)", <Hash key="a" value={st.implementations.v1} shown={short(st.implementations.v1, 10, 8)} label="V1 software address" />],
            ["Requested software (V2)", <Hash key="b" value={st.implementations.v2} shown={short(st.implementations.v2, 10, 8)} label="V2 software address" />],
            ["Setup call", "initializeV2: sets the deposit cap (none → 1 QOR)"],
            ["Approval counter required", before?.lockNonce ?? "0"],
          ]}
        />
      </>
    ),
    approval: (
      <>
        <p>
          The Security Approver read the exact text of the update and signed it with their post-quantum key on their own machine. The key never left it. The signed
          text names the exact software, its code hash, the setup call, the approval counter and an expiry.
        </p>
        <Facts
          rows={[
            ["Algorithm", "ML-DSA-87 (post-quantum)"],
            ["Signature size", "4,627 bytes"],
            ["Approver address (guardian)", <Hash key="g" value={st.guardian} shown={short(st.guardian, 10, 8)} label="Security Approver address" />],
            ["Trusted key fingerprint", <Hash key="k" value={st.guardianKeyHash} shown={short(st.guardianKeyHash, 10, 8)} label="trusted key fingerprint" />],
            ["Where it was signed", "Offline, with the project's command-line tool. The approval file is outside the repository and has since expired."],
          ]}
        />
      </>
    ),
    verification: (
      <>
        <p>
          Before anything was sent, the signature was checked with the network&rsquo;s own verifier. The genuine signature passed; the same signature with one bit
          changed was refused. On installation the Security Lock repeats the check on chain with the key from the registry, never one supplied by the sender.
        </p>
        <Facts
          rows={[
            ["Genuine signature, network verifier", `${calls["LV-01"]?.actual ?? "—"} (accepted)`],
            ["One bit changed, network verifier", `${calls["LV-01-negative"]?.actual ?? "—"} (refused)`],
            ["Offline SDK check", `${calls["LV-01-offline"]?.actual ?? "—"}`],
            ["Read at block", fmtInt(calls["LV-01"]?.block ?? "0")],
          ]}
        />
      </>
    ),
    execution: (
      <>
        <p>
          An account other than the Security Approver submitted the approval. That is allowed: the approval, not the sender, is the authority. The network accepted
          it and installed version 2.
        </p>
        <Facts
          rows={[
            ["Transaction", up?.actual.txHash ? <Hash key="t" value={up.actual.txHash} shown={short(up.actual.txHash, 12, 8)} label="update transaction hash" /> : "—"],
            ["Block", up?.actual.block ? fmtInt(up.actual.block) : "—"],
            ["Afterwards: same approval reused", `Refused (${find("LV-07")?.actual.errorName})`],
            ["Afterwards: setup run again", `Refused (${find("LV-10")?.actual.errorName})`],
          ]}
        />
        <p className="c-note">
          Both later attempts are in the <a href="#/app/demo">Security Lab</a>.
        </p>
      </>
    ),
  };
  const stage = STAGES[n];

  return (
    <>
      <Card title="Completed updates" aside={updates.confirmed ? <Badge tone="ok" icon="check">Confirmed on the network</Badge> : <Src kind="recorded" />}>
        <div className="c-up">
          <span className="c-up__ico" aria-hidden="true">
            <Icon name="upgrade" size={18} />
          </span>
          <div>
            <p className="c-up__t">
              Vault Contract: version {before?.version} to version {after?.version}
            </p>
            <p className="c-faint">Recorded testnet update · {fmtUtc(evidence.utc).slice(0, 10)}</p>
          </div>
          <Badge tone="ok" icon="check">
            Completed
          </Badge>
        </div>
        <p className="c-plain">
          <strong>What changed:</strong> version 2 adds a limit on total deposits. The deposit cap went from none to {capAfter}.{" "}
          {balanceSame ? `The vault balance stayed at ${weiToQor(after?.vaultBalanceWei)} QOR.` : null}
        </p>
        <Facts
          rows={[
            ["Approved by", "Security Approver, with a post-quantum signature (ML-DSA-87)"],
            ["Submitted by", "A transaction sender other than the approver"],
            ["Approvals executed", `${before?.lockNonce} → ${after?.lockNonce}`],
          ]}
        />
        {updates.live && updates.n > 1 ? (
          <p className="c-note">The network reports {updates.n} completed updates. Only the recorded update above is detailed here.</p>
        ) : null}
        <div className="c-actions">
          <button
            type="button"
            className="c-btn c-btn--primary"
            aria-expanded={showProcess}
            aria-controls="approval-process"
            onClick={() => setShowProcess((v) => !v)}
          >
            <Icon name={showProcess ? "down" : "authorize"} size={14} /> {showProcess ? "Hide approval details" : "View approval details"}
          </button>
        </div>
        <Disclosure summary="Transaction details" icon="terminal">
          <Facts
            rows={[
              ["Transaction", up?.actual.txHash ? <Hash key="t" value={up.actual.txHash} shown={short(up.actual.txHash, 12, 8)} label="update transaction hash" /> : "—"],
              ["Block", up?.actual.block ? fmtInt(up.actual.block) : "—"],
              ["Previous software (V1)", <Hash key="a" value={st.implementations.v1} shown={short(st.implementations.v1, 10, 8)} label="V1 software address" />],
              ["New software (V2)", <Hash key="b" value={st.implementations.v2} shown={short(st.implementations.v2, 10, 8)} label="V2 software address" />],
              ["Gas used", up?.actual.gasUsed ? fmtInt(up.actual.gasUsed) : "—"],
              ["Scenario code", up?.id ?? "—"],
            ]}
          />
        </Disclosure>
      </Card>

      {showProcess ? (
        <section id="approval-process" ref={procRef} className="c-process" aria-label="Approval details">
          <p className="c-note">A replay of the recorded update. This page cannot sign, approve or send anything.</p>
          <ol className="c-stepper" aria-label="Update stages">
            {STAGES.map((s, k) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={`c-step ${k === n ? "is-on" : ""} ${k < n ? "is-done" : ""}`}
                  aria-current={k === n ? "step" : undefined}
                  onClick={() => setN(k)}
                >
                  <span className="c-step__n">{k < n ? <Icon name="check" size={13} /> : k + 1}</span>
                  <span className="c-step__t">
                    <span className="c-step__title">{s.title}</span>
                    <span className="c-step__who">{s.who}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>

          <div className="c-auth">
            <Card className="c-auth__main" pad={false}>
              <div className="c-card__b" aria-live="polite">
                <p className="c-eyebrow">
                  Stage {n + 1} of {STAGES.length} · {stage.who}
                </p>
                <h2 className="c-h2">
                  <Icon name={stage.icon} size={18} /> {stage.title}
                </h2>
                {stageBody[stage.id]}
              </div>
              <div className="c-card__f">
                <button type="button" className="c-btn" disabled={n === 0} onClick={() => setN(n - 1)}>
                  <Icon name="prev" size={14} /> Back
                </button>
                {n < STAGES.length - 1 ? (
                  <button type="button" className="c-btn c-btn--primary" onClick={() => setN(n + 1)}>
                    Next stage <Icon name="next" size={14} />
                  </button>
                ) : (
                  <>
                    <button type="button" className="c-btn" onClick={() => setN(0)}>
                      <Icon name="replay" size={14} /> Restart
                    </button>
                    <a className="c-btn" href={up ? HREF.evidenceTx(up.id) : "#/app/evidence"}>
                      <Icon name="evidence" size={14} /> View transaction record
                    </a>
                  </>
                )}
              </div>
            </Card>

            <Card title="Requested change" aside={<Badge tone={done ? "ok" : "neutral"}>{done ? "installed" : "not yet installed"}</Badge>} className="c-auth__side">
              <table className="c-table c-table--state">
                <caption className="c-sr">Contract state before and after the recorded update</caption>
                <thead>
                  <tr>
                    <th scope="col">Contract state</th>
                    <th scope="col">Before</th>
                    <th scope="col">After</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["Software version", `v${before?.version}`, `v${after?.version}`],
                      ["Software address", short(before?.implementation ?? "", 8, 6), short(after?.implementation ?? "", 8, 6)],
                      ["Approvals executed", before?.lockNonce ?? "", after?.lockNonce ?? ""],
                      ["Deposit cap", before?.depositCap ? `${weiToQor(before.depositCap)} QOR` : "none", capAfter],
                    ] as [string, string, string][]
                  ).map(([k, a, b]) => (
                    <tr key={k} className={done && a !== b ? "is-changed" : ""}>
                      <th scope="row">{k}</th>
                      <td className={k === "Software address" ? "c-mono" : ""}>{a}</td>
                      <td className={k === "Software address" ? "c-mono" : ""}>{done ? b : <span className="c-faint">pending</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="c-note">
                {done
                  ? "Recorded result: the vault runs version 2 and the approval counter moved to 1, so this approval can never be used again."
                  : "The “after” column fills in at the Installation stage."}
              </p>
            </Card>
          </div>
        </section>
      ) : null}

      <Disclosure summary="How approvals are signed (command line)" icon="terminal">
        <div className="c-dev">
          <div>
            <p>
              The Security Approver runs the approval tool on a machine that holds their key file. It reads the network with read-only calls, prints the exact text,
              asks for the word APPROVE, signs <strong>offline</strong>, and prints a public approval record. It never sends a transaction and never prints secret
              material. <strong>Signing is offline; submitting the signed approval is an ordinary transaction and needs network access.</strong>
            </p>
            <CopyBlock text={CMD} label="Approval command" />
            <ul className="c-list">
              <li>
                <code>--expect-codehash</code> and <code>--expect-nonce</code> are mandatory so the approver checks the new software and the lock&rsquo;s counter
                against their own records, not against the network endpoint.
              </li>
              <li>Submission is a plain contract call by any account. In the recorded run, the project&rsquo;s sender tool submitted it (scenario LV-02).</li>
              <li>The key file and the approval file stay outside the repository.</li>
              <li>Browser-wallet signing (QoreX <code>signArbitrary</code>) has not been tested, so it is not offered here.</li>
            </ul>
          </div>
          <div>
            <h3 className="c-h3">Technical notes by stage</h3>
            <dl className="c-notes">
              <div>
                <dt>Request</dt>
                <dd>Inputs: implementation address, its code hash, init calldata, the lock&rsquo;s next nonce and a short deadline.</dd>
              </div>
              <div>
                <dt>Independent approval</dt>
                <dd>
                  ML-DSA-87 over “qorechain-msg-v1|qorechain-diana|” plus the canonical v1 text (ARCHITECTURE §6): a 4,627-byte signature against a 2,592-byte
                  key.
                </dd>
              </div>
              <div>
                <dt>Verification</dt>
                <dd>
                  The lock calls <code>pqcVerify</code> (0x…0a01) with the key from <code>pqcKeyStatus(guardian)</code> (0x…0a02) and fails closed on any
                  anomaly.
                </dd>
              </div>
              <div>
                <dt>Installation</dt>
                <dd>
                  <code>lock.executeUpgrade(implementation, data, deadline, signature)</code>; the nonce increments on success. Any account may call it.
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </Disclosure>
    </>
  );
}
