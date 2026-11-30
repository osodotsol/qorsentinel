import { useState } from "react";
import { CopyHash } from "../components/ui";
import { evidence, fmtUtc, short, upgrade } from "../data/evidence";

const CMD = `npm run approve -- --rpc <url> --lock <lock address> --proxy <proxy address> \\
  --implementation <new implementation> [--data <init calldata>] \\
  --ttl <seconds> --expect-codehash <code hash from your own build> \\
  --expect-nonce <upgrades executed so far> --key-file <outside the repository>`;

const flow = [
  {
    n: "1",
    t: "Request",
    who: "Development team",
    plain: "Decide exactly which software to install and with which setup instructions. Compute the new software's code hash from your own build.",
    tech: "Inputs: implementation address, its code hash, init calldata, the lock's next nonce, and a short deadline.",
  },
  {
    n: "2",
    t: "Independent approval",
    who: "Guardian, offline",
    plain: "The guardian reads the exact text of the proposed upgrade and signs it with their post-quantum key on their own machine. The key never leaves it.",
    tech: "ML-DSA-87 over “qorechain-msg-v1|qorechain-diana|” plus the canonical v1 text (ARCHITECTURE §6). Output: a 4,627-byte signature.",
  },
  {
    n: "3",
    t: "Execution",
    who: "Anyone, then the blockchain",
    plain: "Any account may submit the approval. The blockchain checks it against the guardian's registered key. If anything differs from what was signed, nothing happens.",
    tech: "lock.executeUpgrade(implementation, data, deadline, signature) → pqcVerify; the nonce increments on success.",
  },
];

/** Steps of the real V1 → V2 demonstration, from the evidence file. */
function walkthrough() {
  const up = upgrade;
  const calls = Object.fromEntries(evidence.calls.map((c) => [c.id, c]));
  const find = (id: string) => evidence.scenarios.find((s) => s.id === id);
  return [
    {
      t: "Before: version 1",
      body: "The demonstration vault runs version 1 and holds a 0.01 test QOR deposit. Its upgrade authority belongs to the QorSentinel lock, not to the administrator's key.",
      tech: up
        ? `implementation ${short(up.stateBefore.implementation, 10, 6)} · lock nonce ${up.stateBefore.lockNonce}`
        : "—",
    },
    {
      t: "The guardian approves, offline",
      body: "The guardian signed the exact V1 → V2 upgrade with their post-quantum key using the project's command-line tool. The approval file is kept outside the repository, together with all keys, and has since expired.",
      tech: "Signed 2026-11-30 (second signing; the first expired unused). The signing run is recorded in docs/evidence/DEMO/live-prep-2026-11-28.md.",
    },
    {
      t: "The blockchain accepts the signature",
      body: "Before sending anything, the check ran against the chain's own verifier: the genuine signature passed, and the same signature with one bit changed was refused.",
      tech: `LV-01 → ${calls["LV-01"]?.actual}; one bit changed → ${calls["LV-01-negative"]?.actual}; offline SDK check → ${calls["LV-01-offline"]?.actual}`,
    },
    {
      t: "A relayer submits it",
      body: "An account that is not the guardian submitted the approval. That is allowed: the signature, not the sender, is the authority.",
      tech: up?.actual.txHash ? `tx ${short(up.actual.txHash, 12, 8)} · block ${up.actual.block}` : "—",
      hash: up?.actual.txHash,
    },
    {
      t: "After: version 2",
      body: "The vault now runs version 2 and the lock's counter moved to 1, so this approval can never be used again.",
      tech: up ? `implementation ${short(up.stateAfter.implementation, 10, 6)} · lock nonce ${up.stateAfter.lockNonce} · deposit cap set` : "—",
    },
    {
      t: "Afterwards: the approval is useless to attackers",
      body: "Replaying the same approval and re-running the setup were both refused, and the vault's state did not change.",
      tech: `LV-07 replay → ${find("LV-07")?.actual.errorName}; LV-10 → ${find("LV-10")?.actual.errorName}`,
    },
  ];
}

export function Authorize() {
  const steps = walkthrough();
  const [n, setN] = useState(0);
  const s = steps[n];
  return (
    <>
      <div className="page-h">
        <p className="label">Upgrade Authorization</p>
        <h1>How an upgrade gets approved.</h1>
        <p className="lede">
          Three roles, three steps. The person who can request a change is not the one who can approve it, and the blockchain checks the
          approval before anything happens.
        </p>
      </div>

      <div className="honest" role="note">
        <strong>This page explains and replays. It does not sign or send anything.</strong> It handles no keys. Approving and submitting are
        done offline with the command-line tool; browser-wallet signing (QoreX <code>signArbitrary</code>) has not been verified, so it is not
        offered.
      </div>

      <ol className="flow3">
        {flow.map((f) => (
          <li key={f.n} className="flow3__card">
            <span className="flow3__n h-display">{f.n}</span>
            <h2>{f.t}</h2>
            <p className="label">{f.who}</p>
            <p>{f.plain}</p>
            <details className="tech">
              <summary>Technical details</summary>
              <p className="tech__note">{f.tech}</p>
            </details>
          </li>
        ))}
      </ol>

      <section className="panel2">
        <h2>The command-line flow (offline)</h2>
        <p className="lede">
          The guardian runs the approval tool on a machine that holds their key file. It reads the chain with read-only calls, prints the exact
          text, asks for the word APPROVE, signs offline, and prints a public approval record. It never sends a transaction and never prints
          secret material.
        </p>
        <pre className="msg__body" tabIndex={0} aria-label="Approval command">{CMD}</pre>
        <ul className="bullets">
          <li>
            <code>--expect-codehash</code> and <code>--expect-nonce</code> are mandatory so the guardian checks the new software and the
            lock&rsquo;s counter against their own records, not against the RPC.
          </li>
          <li>Relaying is a plain contract call by any account. In the demonstration, the project&rsquo;s sender tool submitted it (scenario LV-02).</li>
          <li>The key file and the approval file stay outside the repository.</li>
        </ul>
      </section>

      <section className="panel2" aria-labelledby="walk-t">
        <h2 id="walk-t">Guided walkthrough: the real V1 → V2 upgrade</h2>
        <p className="faint">
          Recorded on Diana, {fmtUtc(evidence.utc)}. Step {n + 1} of {steps.length}. This is a replay of saved evidence.
        </p>
        <div className="walk" aria-live="polite">
          <div className="walk__dots" aria-hidden="true">
            {steps.map((_, k) => (
              <span key={k} className={k <= n ? "is-on" : ""} />
            ))}
          </div>
          <h3>{s.t}</h3>
          <p>{s.body}</p>
          <p className="mono faint walk__tech">
            {s.tech}
            {s.hash ? (
              <>
                {" "}
                <CopyHash value={s.hash} shown="copy hash" />
              </>
            ) : null}
          </p>
        </div>
        <div className="controls">
          <button type="button" className="btn" disabled={n === 0} onClick={() => setN(n - 1)}>
            ← Back
          </button>
          <button type="button" className="btn btn--primary" disabled={n === steps.length - 1} onClick={() => setN(n + 1)}>
            Next →
          </button>
          {n === steps.length - 1 ? (
            <a className="btn" href="#/app/evidence">
              See the full evidence
            </a>
          ) : null}
        </div>
      </section>
    </>
  );
}
