import type { ReactNode } from "react";
import { Badge, Card, Check, Hash, PageHead, Src } from "./kit";
import { Icon, type IconName } from "./icons";
import { KIND, attempts, fmtInt, fmtQor, tally, weiToQor } from "./model";
import { deriveProtection, fmtAge, healthChecks, type Tone } from "./protection";
import { AUTO_REFRESH_S, useSnapshot } from "./useSnapshot";
import { chronological } from "../data/scenarios";
import { evidence, fmtUtc, short } from "../data/evidence";

const TONE_ICON: Record<Tone, IconName> = { ok: "shieldcheck", warn: "shieldq", bad: "shieldx", neutral: "shield" };

function Metric({
  label,
  src,
  value,
  tone,
  sub,
  to,
  toLabel,
}: {
  label: string;
  src: ReactNode;
  value: ReactNode;
  tone?: Tone;
  sub: ReactNode;
  to?: string;
  toLabel?: string;
}) {
  return (
    <section className="c-card c-metric" aria-label={label}>
      <h2 className="c-metric__l">{label}</h2>
      <p className={`c-metric__v ${tone ? `is-${tone}` : ""}`}>{value}</p>
      <p className="c-metric__s">{sub}</p>
      <div className="c-metric__f">
        {src}
        {to ? (
          <a className="c-link" href={to}>
            {toLabel} <Icon name="arrow" size={13} />
          </a>
        ) : null}
      </div>
    </section>
  );
}

export function Overview() {
  const ctx = useSnapshot();
  const { freshness, snap, ageSec, refresh, busy, error } = ctx;
  const prot = deriveProtection(ctx);
  const kind: "live" | "stale" | "recorded" = !snap ? "recorded" : freshness === "live" ? "live" : "stale";
  const age = snap ? fmtAge(ageSec) : undefined;
  const srcTag = <Src kind={kind} age={kind === "stale" ? age : undefined} />;
  const fs = evidence.finalState;

  const version = snap ? snap.version : fs.version;
  const counter = snap ? snap.lock.nonce : fs.lockNonce;
  const impl = snap ? snap.implementation : fs.implementation;
  const balance = snap ? snap.vault.balanceQor : weiToQor(fs.vaultBalanceWei);
  const deposits = snap ? snap.vault.totalDepositsQor : weiToQor(fs.totalDeposits);
  const cap = snap ? snap.vault.depositCapQor : fs.depositCap ? weiToQor(fs.depositCap) : null;

  const g = snap?.guardian;
  const guardianOk = !!snap && g!.registered && g!.algorithmId === 1 && g!.possessionProven && snap.lock.keyMatchesPin;
  let gValue = "Recorded verification";
  let gTone: Tone = "neutral";
  let gSub: ReactNode = `The guardian's ML-DSA-87 key was accepted by the chain's verifier on ${fmtUtc(evidence.utc).slice(0, 10)} (LV-01). Not a live check.`;
  if (snap) {
    if (error) [gValue, gTone] = ["Not verified now", "bad"];
    else if (!guardianOk) [gValue, gTone] = ["Not verified", "bad"];
    else [gValue, gTone] = freshness === "live" ? ["Verified", "ok"] : ["Last verified", "warn"];
    gSub = `ML-DSA-87 · ${fmtInt(g!.keyLength)}-byte key · ownership ${g!.possessionProven ? "proven" : "not proven"} · ${snap.lock.keyMatchesPin ? "matches" : "differs from"} the pinned hash`;
  }

  const checks = healthChecks(snap);
  const passed = checks.filter((c) => c.ok === true).length;
  const upgradesNote = !snap
    ? "Live upgrade events cannot be shown: the chain has not been read in this session."
    : snap.upgrades === null
      ? "Live upgrade history could not be read on the last attempt."
      : snap.upgrades.length === 0
        ? "No upgrade events found since block 11,033,000."
        : null;

  return (
    <>
      <PageHead
        title="Security Overview"
        sub="Monitor the security of the demonstration vault."
        actions={
          <>
            <a className="c-btn" href="#/app/lab">
              <Icon name="lab" size={14} /> Attack Lab
            </a>
            <a className="c-btn" href="#/app/authorize">
              <Icon name="authorize" size={14} /> Authorization
            </a>
            <a className="c-btn" href="#/app/evidence">
              <Icon name="evidence" size={14} /> Evidence
            </a>
          </>
        }
      />

      <section className={`c-status c-status--${prot.tone}`} aria-label="Protection status">
        <span className="c-status__ico" aria-hidden="true">
          <Icon name={TONE_ICON[prot.tone]} size={26} />
        </span>
        <div className="c-status__t">
          <p className="c-status__label" role="status" aria-live="polite">
            {prot.label}
          </p>
          <p className="c-status__d">{prot.detail}</p>
          {prot.caution ? <p className="c-status__caution">{prot.caution}</p> : null}
          {snap && snap.problems.length ? (
            <ul className="c-status__problems">
              {snap.problems.map((p) => (
                <li key={p}>
                  <Icon name="x" size={12} /> {p}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="c-status__r">
          <Src kind={kind} age={kind === "recorded" ? undefined : age} />
          <p className="c-status__meta">
            {snap
              ? `Block ${fmtInt(snap.block)} · auto-refresh every ${AUTO_REFRESH_S} s`
              : `Recorded ${fmtUtc(evidence.utc)}`}
          </p>
          <button type="button" className="c-btn" onClick={refresh} disabled={busy} aria-label={busy ? "Reading the chain" : "Refresh live reads"}>
            <Icon name="refresh" size={14} className={busy ? "c-spin" : ""} /> {busy ? "Reading…" : "Refresh"}
          </button>
        </div>
      </section>

      <div className="c-metrics">
        <Metric
          label="Vault balance"
          src={srcTag}
          value={fmtQor(balance)}
          sub={`Deposits ${fmtQor(deposits)} · cap ${cap ? fmtQor(cap) : "none"}. Test QOR on a disposable stack.`}
        />
        <Metric
          label="Contract version"
          src={srcTag}
          value={`Version ${version}`}
          sub={
            <>
              Approved upgrades executed: {counter} · <Hash value={impl} shown={short(impl, 8, 6)} label="implementation address" />
            </>
          }
        />
        <Metric
          label="Guardian verification"
          src={snap ? srcTag : <Src kind="recorded" />}
          value={gValue}
          tone={gTone}
          sub={gSub}
          to="#/app/authorize"
          toLabel="How approvals work"
        />
        <Metric
          label="Historical unauthorized attempts"
          src={<Src kind="recorded" />}
          value={`${attempts} recorded`}
          sub={`${tally.contract} rejected by contracts · ${tally.network} refused by the network window. None changed the vault.`}
          to="#/app/lab"
          toLabel="Open Attack Lab"
        />
      </div>

      <div className="c-trio">
        <Card
          title="Security health checks"
          aside={
            snap ? (
              <Badge tone={passed === checks.length && !error ? "ok" : "bad"}>
                {passed}/{checks.length} passed
              </Badge>
            ) : (
              <Badge tone="neutral">Not verified</Badge>
            )
          }
        >
          <ul className="c-checks">
            {checks.map((c) => (
              <li key={c.label}>
                <Check ok={c.ok} />
                <span>{c.label}</span>
              </li>
            ))}
          </ul>
          <p className="c-note">
            {snap
              ? `Read from the chain ${age}; the console never decides, it shows what the chain returns.`
              : "Nothing can be shown as passed until the chain has been read."}
          </p>
        </Card>

        <Card title="Live upgrade events" aside={snap ? srcTag : <Badge tone="neutral">unavailable</Badge>}>
          {snap && snap.upgrades && snap.upgrades.length ? (
            <ul className="c-events">
              {snap.upgrades.map((u) => (
                <li key={u.txHash}>
                  <p>
                    <Icon name="upgrade" size={14} /> Approved upgrade installed <span className="c-faint">· approval nonce {u.nonce}</span>
                  </p>
                  <p className="c-faint">
                    Block {fmtInt(u.block)} · <Hash value={u.txHash} shown={short(u.txHash, 10, 6)} label="transaction hash" />
                  </p>
                  <p className="c-faint">
                    Implementation <Hash value={u.implementation} shown={short(u.implementation, 8, 6)} label="implementation address" />
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="c-empty">{upgradesNote}</p>
          )}
          <p className="c-note">Read from the lock&rsquo;s UpgradeExecuted events on the chain. Separate from the recorded results beside it.</p>
        </Card>

        <Card title="Recorded attack results" aside={<Src kind="recorded" />}>
          <ul className="c-rec">
            {chronological.map((v) => (
              <li key={v.s.id}>
                <span>{v.p.title}</span>
                <Badge tone={KIND[v.p.kind].tone} icon={KIND[v.p.kind].icon}>
                  <span title={KIND[v.p.kind].label}>{KIND[v.p.kind].short}</span>
                </Badge>
              </li>
            ))}
          </ul>
          <p className="c-note">
            History from {fmtUtc(evidence.utc).slice(0, 10)}, in the order it ran. <a href="#/app/lab">Open the Attack Lab →</a>
          </p>
        </Card>
      </div>
    </>
  );
}
