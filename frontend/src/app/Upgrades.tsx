import { useState, type ReactNode } from "react";
import { Badge, Card, Disclosure, Facts, Hash, PageHead, Src } from "./kit";
import { useSnapshot } from "./useSnapshot";
import { Icon, type IconName } from "./icons";
import { fmtInt, weiToQor } from "./model";
import { evidence, short, upgrade } from "../data/evidence";

const CMD = `npm run approve -- --rpc <url> --lock <lock address> --proxy <proxy address> \\
  --implementation <new implementation> [--data <init calldata>] \\
  --ttl <seconds> --expect-codehash <code hash from your own build> \\
  --expect-nonce <upgrades executed so far> --key-file <outside the repository>`;

const STAGES: { id: string; title: string; who: string; icon: IconName }[] = [
  { id: "request", title: "Request", who: "Development team", icon: "terminal" },
  { id: "approval", title: "Independent approval", who: "Guardian, offline", icon: "authorize" },
  { id: "verification", title: "Verification", who: "The blockchain's verifier", icon: "shieldcheck" },
  { id: "execution", title: "Execution", who: "Any relayer", icon: "upgrade" },
];

function CopyBlock({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="c-code">
      <button
        type="button"
        className="c-btn c-btn--sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setDone(true);
            window.setTimeout(() => setDone(false), 1400);
          } catch {
            /* clipboard unavailable */
          }
        }}
      >
        <Icon name={done ? "check" : "copy"} size={13} /> {done ? "Copied" : "Copy"}
      </button>
      <pre tabIndex={0} aria-label="Approval command">
        {text}
      </pre>
    </div>
  );
}

export function Upgrades() {
  const [n, setN] = useState(0);
  const [showProcess, setShowProcess] = useState(false);
  const { snap } = useSnapshot();
  const up = upgrade;
  const calls = Object.fromEntries(evidence.calls.map((c) => [c.id, c]));
  const find = (id: string) => evidence.scenarios.find((s) => s.id === id);
  const st = evidence.stack;
  const before = up?.stateBefore;
  const after = up?.stateAfter;
  const done = n === 3; // the walkthrough reached execution

  const stageBody: Record<string, ReactNode> = {
    request: (
      <>
        <p>
          The team decides exactly which software to install and which setup call to run with it. Nothing changes yet, and the team alone cannot
          approve it.
        </p>
        <Facts
          rows={[
            ["Protected vault (proxy)", <Hash key="p" value={st.proxy} shown={short(st.proxy, 10, 8)} label="proxy address" />],
            ["Current software (V1)", <Hash key="a" value={st.implementations.v1} shown={short(st.implementations.v1, 10, 8)} label="V1 implementation" />],
            ["Requested software (V2)", <Hash key="b" value={st.implementations.v2} shown={short(st.implementations.v2, 10, 8)} label="V2 implementation" />],
            ["Setup call", "initializeV2: sets the deposit cap (recorded: none → 1 QOR)"],
            ["Approval counter required", before?.lockNonce ?? "0"],
          ]}
        />
      </>
    ),
    approval: (
      <>
        <p>
          The guardian reads the exact text of the proposed upgrade and signs it with their post-quantum key on their own machine. The key never
          leaves it. The signed text names the exact software, its code hash, the setup call, the approval counter and a deadline.
        </p>
        <Facts
          rows={[
            ["Algorithm", <Badge key="alg" tone="neutral">ML-DSA-87 · post-quantum</Badge>],
            ["Signature size", "4,627 bytes"],
            ["Guardian account", <Hash key="g" value={st.guardian} shown={short(st.guardian, 10, 8)} label="guardian account" />],
            ["Pinned key hash", <Hash key="k" value={st.guardianKeyHash} shown={short(st.guardianKeyHash, 10, 8)} label="guardian key hash" />],
            ["Where it was signed", "Offline, with the project's command-line tool. The approval file is outside the repository and has since expired."],
          ]}
        />
      </>
    ),
    verification: (
      <>
        <p>
          Before anything was sent, the check ran against the chain&rsquo;s own verifier. The genuine signature passed, and the same signature
          with one bit changed was refused. On execution the lock repeats the check on chain with the key from the registry, never one supplied
          by the sender.
        </p>
        <Facts
          rows={[
            ["Genuine signature, chain verifier", <Badge key="1" tone="ok" icon="check">{calls["LV-01"]?.actual}</Badge>],
            ["One bit changed, chain verifier", <Badge key="2" tone="ok" icon="x">{calls["LV-01-negative"]?.actual} · refused</Badge>],
            ["Offline SDK check", <Badge key="3" tone="ok" icon="check">{calls["LV-01-offline"]?.actual}</Badge>],
            ["Read at block", fmtInt(calls["LV-01"]?.block ?? "0")],
          ]}
        />
      </>
    ),
    execution: (
      <>
        <p>
          An account that is not the guardian submitted the approval. That is allowed: the signature, not the sender, is the authority. The chain
          accepted it and installed version 2. Signing was offline; relaying needed blockchain access.
        </p>
        <Facts
          rows={[
            ["Transaction", up?.actual.txHash ? <Hash key="t" value={up.actual.txHash} shown={short(up.actual.txHash, 12, 8)} label="upgrade transaction hash" /> : "—"],
            ["Block", up?.actual.block ? fmtInt(up.actual.block) : "—"],
            ["Result", <Badge key="r" tone="ok" icon="check">Upgrade executed</Badge>],
            ["Afterwards: replay of the same approval", `Refused (${find("LV-07")?.actual.errorName})`],
            ["Afterwards: setup run again", `Refused (${find("LV-10")?.actual.errorName})`],
          ]}
        />
        <p className="c-note">
          Both later attempts were recorded in the <a href="#/app/demo">Security Demo</a>.
        </p>
      </>
    ),
  };

  const stage = STAGES[n];
  const changed = (a?: string, b?: string) => a !== b;

  const confirmed = !!(snap && snap.upgrades && up?.actual.txHash && snap.upgrades.some((u) => u.txHash.toLowerCase() === up.actual.txHash!.toLowerCase()));

  return (
    <>
      <PageHead title="Upgrades" sub="Software upgrades to your protected contracts." />

      <Card title="Upgrade history" aside={confirmed ? <Badge tone="ok" icon="check">Confirmed on the chain</Badge> : <Src kind="recorded" />}>
        <div className="c-up">
          <span className="c-up__ico" aria-hidden="true">
            <Icon name="upgrade" size={18} />
          </span>
          <div>
            <p className="c-up__t">Demo Vault upgraded from version {before?.version} to version {after?.version}</p>
            <p className="c-faint">Recorded demonstration on the Diana testnet</p>
          </div>
          <Badge tone="ok" icon="check">Completed</Badge>
        </div>
        <p className="c-plain">
          <strong>What changed:</strong> version 2 adds a limit on the vault&rsquo;s total deposits ({after?.depositCap ? weiToQor(after.depositCap) : "—"} QOR). Before the
          upgrade there was no limit. The vault&rsquo;s balance was not touched.
        </p>
        <Facts
          rows={[
            ["Previous version", `Version ${before?.version}`],
            ["New version", `Version ${after?.version}`],
            ["Approval", "Approved by the guardian with a post-quantum signature"],
            ["Result", <Badge key="r" tone="ok" icon="check">Executed successfully</Badge>],
          ]}
        />
        <div className="c-actions">
          <button type="button" className="c-btn c-btn--primary" aria-expanded={showProcess} aria-controls="approval-process" onClick={() => setShowProcess((v) => !v)}>
            <Icon name={showProcess ? "down" : "authorize"} size={14} /> {showProcess ? "Hide approval process" : "View approval process"}
          </button>
        </div>
        <Disclosure summary="Transaction details" icon="terminal">
          <Facts
            rows={[
              ["Transaction", up?.actual.txHash ? <Hash key="t" value={up.actual.txHash} shown={short(up.actual.txHash, 12, 8)} label="upgrade transaction hash" /> : "—"],
              ["Block", up?.actual.block ? fmtInt(up.actual.block) : "—"],
              ["Previous software", <Hash key="a" value={st.implementations.v1} shown={short(st.implementations.v1, 10, 8)} label="V1 implementation" />],
              ["New software", <Hash key="b" value={st.implementations.v2} shown={short(st.implementations.v2, 10, 8)} label="V2 implementation" />],
              ["Approvals executed (counter)", `${before?.lockNonce} → ${after?.lockNonce}`],
            ]}
          />
        </Disclosure>
      </Card>

      {showProcess ? (
        <section id="approval-process" className="c-process" aria-label="Approval process">
          <p className="c-note">
            A replay of the recorded upgrade. This page cannot sign, approve or send anything.
          </p>
      <ol className="c-stepper" aria-label="Upgrade stages">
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
                <a className="c-btn" href="#/app/evidence">
                  <Icon name="evidence" size={14} /> See the evidence
                </a>
              </>
            )}
          </div>
        </Card>

        <Card title="Requested change" aside={<Badge tone={done ? "ok" : "neutral"}>{done ? "executed" : "not yet executed"}</Badge>} className="c-auth__side">
          <table className="c-table c-table--state">
            <caption className="c-sr">Contract state before and after the recorded upgrade</caption>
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
                  ["Implementation", short(before?.implementation ?? "", 8, 6), short(after?.implementation ?? "", 8, 6)],
                  ["Approvals executed", before?.lockNonce ?? "", after?.lockNonce ?? ""],
                  ["Deposit cap", before?.depositCap ? `${weiToQor(before.depositCap)} QOR` : "none", after?.depositCap ? `${weiToQor(after.depositCap)} QOR` : "none"],
                ] as [string, string, string][]
              ).map(([k, a, b]) => (
                <tr key={k} className={done && changed(a, b) ? "is-changed" : ""}>
                  <th scope="row">{k}</th>
                  <td className={k === "Implementation" ? "c-mono" : ""}>{a}</td>
                  <td className={k === "Implementation" ? "c-mono" : ""}>{done ? b : <span className="c-faint">pending</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="c-note">
            {done
              ? "Recorded result: the vault runs version 2 and the approval counter moved to 1, so this approval can never be used again."
              : "The “after” column fills in when you reach the Execution stage."}
          </p>
          <Facts
            rows={[
              ["Approver", "Guardian (ML-DSA-87)"],
              ["Submitter", "A relayer, not the guardian"],
            ]}
          />
        </Card>
      </div>
        </section>
      ) : null}

      <Disclosure summary="Developer tools: command line and technical details" icon="terminal">
        <div className="c-dev">
          <div>
            <h3 className="c-h3">The command-line flow</h3>
            <p>
              The guardian runs the approval tool on a machine that holds their key file. It reads the chain with read-only calls, prints the exact
              text, asks for the word APPROVE, signs <strong>offline</strong>, and prints a public approval record. It never sends a transaction and
              never prints secret material. <strong>Signing is offline; relaying the signed approval is an ordinary transaction and needs blockchain
              access.</strong>
            </p>
            <CopyBlock text={CMD} />
            <ul className="c-list">
              <li>
                <code>--expect-codehash</code> and <code>--expect-nonce</code> are mandatory so the guardian checks the new software and the
                lock&rsquo;s counter against their own records, not against the RPC.
              </li>
              <li>Relaying is a plain contract call by any account. In the demonstration, the project&rsquo;s sender tool submitted it (scenario LV-02).</li>
              <li>The key file and the approval file stay outside the repository.</li>
              <li>Browser-wallet signing (QoreX <code>signArbitrary</code>) has not been verified, so it is not offered here.</li>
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
                  ML-DSA-87 over “qorechain-msg-v1|qorechain-diana|” plus the canonical v1 text (ARCHITECTURE §6): a 4,627-byte signature against a
                  2,592-byte key.
                </dd>
              </div>
              <div>
                <dt>Verification</dt>
                <dd>
                  The lock calls <code>pqcVerify</code> (0x…0a01) with the key from <code>pqcKeyStatus(guardian)</code> (0x…0a02) and fails closed on
                  any anomaly.
                </dd>
              </div>
              <div>
                <dt>Execution</dt>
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
