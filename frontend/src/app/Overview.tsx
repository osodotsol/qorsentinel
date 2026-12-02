import type { ReactNode } from "react";
import { Badge, Card, Check, Disclosure, Facts, Hash, PageHead, Src } from "./kit";
import { Icon, type IconName } from "./icons";
import { fmtInt } from "./model";
import { deriveProtection, fmtAge, healthChecks, type Tone } from "./protection";
import { approverState, completedUpdates, protectionWord, srcKind } from "./derived";
import { AUTO_REFRESH_S, useSnapshot } from "./useSnapshot";
import { evidence, fmtUtc, short, upgrade } from "../data/evidence";
import { HREF } from "../lib/route";

const TONE_ICON: Record<Tone, IconName> = { ok: "shieldcheck", warn: "shieldq", bad: "shieldx", neutral: "shield" };

function Stat({ label, value, tone, sub, src }: { label: string; value: ReactNode; tone?: Tone; sub: ReactNode; src: ReactNode }) {
  return (
    <section className="c-card c-metric" aria-label={label}>
      <h2 className="c-metric__l">{label}</h2>
      <p className={`c-metric__v ${tone ? `is-${tone}` : ""}`}>{value}</p>
      <p className="c-metric__s">{sub}</p>
      <div className="c-metric__f">{src}</div>
    </section>
  );
}

function QuickAction({ href, icon, title, text }: { href: string; icon: IconName; title: string; text: string }) {
  return (
    <a className="c-qa__c" href={href}>
      <span className="c-qa__i" aria-hidden="true">
        <Icon name={icon} size={20} />
      </span>
      <span className="c-qa__t">
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
      <Icon name="arrow" size={16} />
    </a>
  );
}

export function Overview() {
  const ctx = useSnapshot();
  const { freshness, snap, ageSec, refresh, busy, error } = ctx;
  const prot = deriveProtection(ctx);
  const kind = srcKind(snap, freshness);
  const age = snap ? fmtAge(ageSec) : undefined;
  const src = <Src kind={kind} age={kind === "stale" ? age : undefined} />;
  const fs = evidence.finalState;
  const version = snap ? snap.version : fs.version;

  const approver = approverState(snap, freshness, error);
  const approverSub = !snap
    ? "Live check unavailable. The key was verified during the recorded test run."
    : approver.ok
      ? "Post-quantum key registered and trusted by the Security Lock."
      : "The approver's key could not be confirmed.";

  const updates = completedUpdates(snap);
  const checks = healthChecks(snap);
  const passed = checks.filter((c) => c.ok === true).length;

  return (
    <>
      <PageHead title="Security Overview" sub="Monitor and manage your smart contract upgrade security." />

      <section className={`c-status c-status--${prot.tone}`} aria-label="Protection status">
        <span className="c-status__ico" aria-hidden="true">
          <Icon name={TONE_ICON[prot.tone]} size={26} />
        </span>
        <div className="c-status__t">
          <p className="c-status__label" role="status" aria-live="polite">
            {prot.label}
          </p>
          <p className="c-status__d">{prot.brief}</p>
          {prot.caution ? <p className="c-status__caution">Current protection not verified.</p> : null}
        </div>
        <div className="c-status__r">
          {src}
          <button type="button" className="c-btn" onClick={refresh} disabled={busy} aria-label={busy ? "Reading the network" : "Refresh live data"}>
            <Icon name="refresh" size={14} className={busy ? "c-spin" : ""} /> {busy ? "Checking…" : "Refresh"}
          </button>
        </div>
      </section>

      <div className="c-stats3">
        <Stat label="Protected Contracts" value="1" sub="Vault Contract on the Diana testnet." src={src} />
        <Stat label="Security Approver" value={approver.word} tone={approver.tone} sub={approverSub} src={snap ? src : <Src kind="recorded" />} />
        <Stat
          label="Completed Updates"
          value={String(updates.n)}
          sub="Approved by the Security Approver and installed."
          src={updates.live ? src : <Src kind="recorded" />}
        />
      </div>

      <section className="c-qa" aria-label="Quick actions">
        <h2 className="c-qa__h">Quick Actions</h2>
        <div className="c-qa__g">
          <QuickAction href={HREF.newUpdate} icon="upgrade" title="Prepare an Update" text="Create an unsigned update request for offline approval." />
          <QuickAction href={HREF.contracts} icon="vault" title="View Contracts" text="Inspect the protected contract and its security settings." />
        </div>
      </section>

      <div className="c-duo">
        <Card
          title="Protected contract"
          aside={
            <a className="c-link" href={HREF.contracts}>
              View contract <Icon name="arrow" size={13} />
            </a>
          }
        >
          <div className="c-contract">
            <span className="c-contract__ico" aria-hidden="true">
              <Icon name="vault" size={20} />
            </span>
            <div>
              <p className="c-contract__n">Vault Contract</p>
              <p className="c-faint">Diana testnet · Version {version}</p>
            </div>
            <Badge tone={prot.tone}>{protectionWord(prot)}</Badge>
          </div>
        </Card>

        <Card
          title="Recent update activity"
          aside={
            <a className="c-link" href={HREF.history}>
              All Updates <Icon name="arrow" size={13} />
            </a>
          }
        >
          <ul className="c-events">
            <li>
              <p>
                <Icon name="upgrade" size={14} /> Version {upgrade?.stateBefore.version ?? "1"} to version {upgrade?.stateAfter.version ?? "2"}
              </p>
              <p className="c-faint">
                Approved and installed during the project&rsquo;s testnet run, {fmtUtc(evidence.utc).slice(0, 10)}.{" "}
                {updates.confirmed ? (
                  <Badge tone="ok" icon="check">
                    Confirmed on the network
                  </Badge>
                ) : (
                  <Src kind="recorded" />
                )}
              </p>
            </li>
          </ul>
        </Card>
      </div>

      <Disclosure summary="Security Details" icon="terminal">
        <div className="c-dev">
          <div>
            <h3 className="c-h3">Security checks · {snap ? `${passed} of ${checks.length} passed` : "not verified"}</h3>
            <ul className="c-checks">
              {checks.map((c) => (
                <li key={c.label}>
                  <Check ok={c.ok} />
                  <span className="c-checks__t">
                    <span>{c.label}</span>
                    <span className="c-faint c-wrap">{c.tech}</span>
                  </span>
                </li>
              ))}
            </ul>
            {snap && snap.problems.length ? (
              <ul className="c-status__problems">
                {snap.problems.map((x) => (
                  <li key={x}>
                    <Icon name="x" size={12} /> {x}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <div>
            <h3 className="c-h3">Data</h3>
            <Facts
              rows={[
                ["Source", snap ? `Live read of the Diana testnet, ${age}` : `Saved records, ${fmtUtc(evidence.utc)}`],
                ["Block", snap ? fmtInt(snap.block) : "—"],
                ["Auto-refresh", `Every ${AUTO_REFRESH_S} seconds while this tab is open`],
                ["Approvals executed", snap ? snap.lock.nonce : fs.lockNonce],
                ["Approver key", snap ? `ML-DSA-87, ${fmtInt(snap.guardian.keyLength)} bytes` : "ML-DSA-87, 2,592 bytes (recorded)"],
                ["Trusted key fingerprint", <Hash key="h" value={evidence.stack.guardianKeyHash} shown={short(evidence.stack.guardianKeyHash, 10, 8)} label="trusted key fingerprint" />],
                [
                  "Current software",
                  <Hash key="i" value={snap ? snap.implementation : fs.implementation} shown={short(snap ? snap.implementation : fs.implementation, 10, 8)} label="current software address" />,
                ],
              ]}
            />
          </div>
        </div>
      </Disclosure>
    </>
  );
}
