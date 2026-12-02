import type { ReactNode } from "react";
import { Badge, Card, Check, Disclosure, Facts, Hash, PageHead, Src } from "./kit";
import { Icon, type IconName } from "./icons";
import { fmtInt, fmtQor, weiToQor } from "./model";
import { deriveProtection, fmtAge, healthChecks, type Tone } from "./protection";
import { AUTO_REFRESH_S, useSnapshot } from "./useSnapshot";
import { counts, evidence, fmtUtc, short, upgrade } from "../data/evidence";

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

export function Overview() {
  const ctx = useSnapshot();
  const { freshness, snap, ageSec, refresh, busy, error } = ctx;
  const prot = deriveProtection(ctx);
  const kind: "live" | "stale" | "recorded" = !snap ? "recorded" : freshness === "live" ? "live" : "stale";
  const age = snap ? fmtAge(ageSec) : undefined;
  const src = <Src kind={kind} age={kind === "stale" ? age : undefined} />;
  const fs = evidence.finalState;

  const version = snap ? snap.version : fs.version;
  const balance = snap ? snap.vault.balanceQor : weiToQor(fs.vaultBalanceWei);

  const g = snap?.guardian;
  const guardianOk = !!snap && g!.registered && g!.algorithmId === 1 && g!.possessionProven && snap.lock.keyMatchesPin;
  let gValue = "Not checked now";
  let gTone: Tone = "neutral";
  let gSub = "Live check unavailable. The key was verified on the chain during the recorded test run.";
  if (snap) {
    if (error || !guardianOk) [gValue, gTone] = [error ? "Not verified now" : "Not verified", "bad"];
    else [gValue, gTone] = freshness === "live" ? ["Verified", "ok"] : ["Last verified", "warn"];
    gSub = guardianOk && !error ? "The approving key is registered and matches the one the contract trusts." : "The approving key could not be confirmed.";
  }

  // Completed upgrades: the live count when the chain was read, otherwise the recorded one (tagged).
  const liveUpgrades = snap && snap.upgrades ? snap.upgrades.length : null;
  const upgradesDone = liveUpgrades ?? counts.upgrades;
  const upgradesSrc = liveUpgrades !== null ? src : <Src kind="recorded" />;
  const upTx = upgrade?.actual.txHash?.toLowerCase();
  const confirmed = !!(snap && snap.upgrades && upTx && snap.upgrades.some((u) => u.txHash.toLowerCase() === upTx));

  const statusWord = prot.id === "active" ? "Upgrade path protected" : prot.id === "last-verified" ? "Last verified protected" : prot.id === "recorded" ? "Recorded as protected" : prot.id === "checking" ? "Checking…" : "Not verified";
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
          <button type="button" className="c-btn" onClick={refresh} disabled={busy} aria-label={busy ? "Reading the chain" : "Refresh live data"}>
            <Icon name="refresh" size={14} className={busy ? "c-spin" : ""} /> {busy ? "Checking…" : "Refresh"}
          </button>
        </div>
      </section>

      <div className="c-stats3">
        <Stat label="Protected Contracts" value="1" sub="Vault Contract in this preconfigured testnet workspace." src={src} />
        <Stat label="Security Approver" value={gValue} tone={gTone} sub={gSub} src={snap ? src : <Src kind="recorded" />} />
        <Stat label="Completed Updates" value={String(upgradesDone)} sub="Upgrades approved by the Security Approver (guardian) and installed." src={upgradesSrc} />
      </div>

      <section className="c-qa" aria-label="Quick actions">
        <h2 className="c-qa__h">Quick Actions</h2>
        <div className="c-qa__g">
          <a className="c-qa__c" href="#/app/upgrades">
            <span className="c-qa__i" aria-hidden="true">
              <Icon name="upgrade" size={20} />
            </span>
            <span className="c-qa__t">
              <strong>Prepare an Update</strong>
              <span>Build an unsigned upgrade request for offline approval.</span>
            </span>
            <Icon name="arrow" size={16} />
          </a>
          <a className="c-qa__c" href="#/app/contracts">
            <span className="c-qa__i" aria-hidden="true">
              <Icon name="vault" size={20} />
            </span>
            <span className="c-qa__t">
              <strong>View Contracts</strong>
              <span>See protection status, software version and addresses.</span>
            </span>
            <Icon name="arrow" size={16} />
          </a>
        </div>
      </section>

      <div className="c-duo">
        <Card title="Protected contract" aside={<a className="c-link" href="#/app/contracts">View contract <Icon name="arrow" size={13} /></a>}>
          <div className="c-contract">
            <span className="c-contract__ico" aria-hidden="true">
              <Icon name="vault" size={20} />
            </span>
            <div>
              <p className="c-contract__n">Vault Contract</p>
              <p className="c-faint">Preconfigured · holds test QOR on the Diana testnet</p>
            </div>
            <Badge tone={prot.tone}>{statusWord}</Badge>
          </div>
          <Facts
            rows={[
              ["Version", `Version ${version}`],
              ["Balance", fmtQor(balance)],
            ]}
          />
        </Card>

        <Card title="Recent update activity" aside={<a className="c-link" href="#/app/upgrades">All upgrades <Icon name="arrow" size={13} /></a>}>
          <ul className="c-events">
            <li>
              <p>
                <Icon name="upgrade" size={14} /> Upgraded from version {upgrade?.stateBefore.version ?? "1"} to version {upgrade?.stateAfter.version ?? "2"}
              </p>
              <p className="c-faint">
                Recorded in the project’s test run: approved by the Security Approver and installed. {confirmed ? <Badge tone="ok" icon="check">Confirmed on the chain</Badge> : <Src kind="recorded" />}
              </p>
            </li>
          </ul>
        </Card>
      </div>

      <Disclosure summary="Security Details" icon="terminal">
        <div className="c-dev">
          <div>
            <h3 className="c-h3">
              Health checks · {snap ? `${passed} of ${checks.length} passed` : "not verified"}
            </h3>
            <ul className="c-checks">
              {checks.map((c) => (
                <li key={c.label}>
                  <Check ok={c.ok} />
                  <span>{c.label}</span>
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
                ["Approvals executed (counter)", snap ? snap.lock.nonce : fs.lockNonce],
                ["Guardian key", snap ? `ML-DSA-87, ${fmtInt(snap.guardian.keyLength)} bytes` : "ML-DSA-87, 2,592 bytes (recorded)"],
                ["Pinned key hash", <Hash key="h" value={evidence.stack.guardianKeyHash} shown={short(evidence.stack.guardianKeyHash, 10, 8)} label="pinned key hash" />],
                [
                  "Installed software",
                  <Hash key="i" value={snap ? snap.implementation : fs.implementation} shown={short(snap ? snap.implementation : fs.implementation, 10, 8)} label="implementation address" />,
                ],
              ]}
            />
          </div>
        </div>
      </Disclosure>
    </>
  );
}
