import type { ReactNode } from "react";
import { CopyHash } from "../components/ui";
import { OutcomeBadge } from "../components/evidence";
import { chronological } from "../data/scenarios";
import { evidence, fmtUtc, short } from "../data/evidence";
import { EXPLORER } from "../data/chain";
import { useSnapshot, type Freshness } from "./useSnapshot";

const fmtQor = (q: string) => {
  const n = Number(q);
  return `${n === 0 ? "0" : n < 0.0001 ? n.toExponential(2) : n.toFixed(4).replace(/\.?0+$/, "")} QOR`;
};
const weiToQor = (w: string) => (Number(BigInt(w) / 10n ** 12n) / 1e6).toString();

/** Where a value on screen came from. Never shown without one. */
export function Src({ kind }: { kind: "live" | "stale" | "recorded" }) {
  return <span className={`src src--${kind}`}>{kind}</span>;
}

export function Freshbar() {
  const { freshness, snap, ageSec, refresh, busy, error } = useSnapshot();
  const label: Record<Freshness, string> = {
    loading: "Connecting to Diana…",
    live: "Live read",
    stale: "Stale: last read is older than 30 s",
    unavailable: "Network unavailable: showing recorded data",
  };
  return (
    <div className={`fresh fresh--${freshness}`} role="status" aria-live="polite">
      <span className="fresh__badge">
        <span className="fresh__dot" aria-hidden="true" />
        {label[freshness]}
      </span>
      <span className="fresh__meta">
        {snap && freshness !== "unavailable"
          ? `Block ${Number(snap.block).toLocaleString("en-US")} · read ${ageSec}s ago`
          : freshness === "unavailable"
            ? `Recorded ${fmtUtc(evidence.utc)}${snap ? ` · last live read at block ${Number(snap.block).toLocaleString("en-US")}, ${ageSec}s ago` : ""}`
            : null}
      </span>
      <button type="button" className="btn fresh__btn" onClick={refresh} disabled={busy}>
        {busy ? "Reading…" : "Refresh"}
      </button>
      {error && freshness === "unavailable" ? <span className="fresh__err">Reason: {error}</span> : null}
    </div>
  );
}

function Card({ title, src, children, wide }: { title: string; src: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`card ${wide ? "card--wide" : ""}`}>
      <header className="card__h">
        <h3>{title}</h3>
        {src}
      </header>
      {children}
    </section>
  );
}

function Row({ k, v, ok, bad }: { k: string; v: ReactNode; ok?: boolean; bad?: boolean }) {
  return (
    <div className="row">
      <dt>{k}</dt>
      <dd className={ok ? "ok" : bad ? "bad" : undefined}>{v}</dd>
    </div>
  );
}
const yes = (b: boolean) => (b ? "✓ Yes" : "✕ No");

export function Overview() {
  const { freshness, snap } = useSnapshot();
  const live = (freshness === "live" || freshness === "stale") && !!snap;
  const kind = live ? (freshness === "stale" ? "stale" : "live") : "recorded";
  const fs = evidence.finalState;

  const active = live ? snap!.protection === "active" : null;
  const version = live ? snap!.version : fs.version;
  const lockNonce = live ? snap!.lock.nonce : fs.lockNonce;
  const impl = live ? snap!.implementation : fs.implementation;
  const bal = live ? snap!.vault.balanceQor : weiToQor(fs.vaultBalanceWei);
  const dep = live ? snap!.vault.totalDepositsQor : weiToQor(fs.totalDeposits);
  const capRaw = fs.depositCap;
  const cap = live ? snap!.vault.depositCapQor : capRaw ? weiToQor(capRaw) : null;

  const recent = [...chronological].reverse().slice(0, 5);

  return (
    <>
      <div className="page-h">
        <p className="label">Security Overview</p>
        <h1>Is the vault protected right now?</h1>
        <p className="lede">
          QorSentinel guards one demonstration vault on the Diana testnet. This page reads the blockchain directly and shows what it finds. It
          never decides anything itself: the chain enforces.
        </p>
      </div>
      <Freshbar />

      <div className="grid">
        <Card
          wide
          title="Protection"
          src={<Src kind={kind} />}
        >
          <div className={`status status--${active === null ? "rec" : active ? "ok" : "bad"}`}>
            <span className="status__big">
              {active === null ? "Recorded: Active" : active ? "Active" : "Not verified"}
            </span>
            <span className="status__sub">
              {active === null
                ? `Last recorded ${fmtUtc(evidence.utc)}. Live checks are unavailable, so this is not a current confirmation.`
                : active
                  ? "Every live check passed: the lock controls upgrades, the guardian key is registered and pinned, and the verifier responds."
                  : "At least one live check failed. The page does not claim protection."}
            </span>
          </div>
          {live && snap!.problems.length ? (
            <ul className="problems">
              {snap!.problems.map((p) => (
                <li key={p}>✕ {p}</li>
              ))}
            </ul>
          ) : null}
          {live ? (
            <dl className="rows">
              <Row k="Upgrade admin owned by the lock" v={yes(snap!.lock.adminOwnedByLock)} ok={snap!.lock.adminOwnedByLock} bad={!snap!.lock.adminOwnedByLock} />
              <Row k="Verifier (pqcVerify) responding" v={yes(snap!.lock.precompileLive)} ok={snap!.lock.precompileLive} bad={!snap!.lock.precompileLive} />
              <Row k="Matches the recorded demonstration stack" v={yes(snap!.addressesMatchEvidence)} ok={snap!.addressesMatchEvidence} bad={!snap!.addressesMatchEvidence} />
            </dl>
          ) : null}
        </Card>

        <Card title="Smart contract version" src={<Src kind={kind} />}>
          <p className="big">Version {version}</p>
          <dl className="rows">
            <Row k="Approved upgrades executed" v={lockNonce} />
            <Row k="Installed software" v={<CopyHash value={impl} shown={short(impl, 10, 6)} />} />
            {live ? <Row k="Matches recorded V2" v={yes(snap!.isV2Recorded)} /> : null}
          </dl>
          <p className="card__note">Upgraded from version 1 with a post-quantum approval. See the Attack Lab for the recorded transaction.</p>
        </Card>

        <Card title="Guardian verification" src={<Src kind={live ? kind : "recorded"} />}>
          {live ? (
            <dl className="rows">
              <Row k="Guardian key registered" v={yes(snap!.guardian.registered)} ok={snap!.guardian.registered} bad={!snap!.guardian.registered} />
              <Row k="Algorithm" v={snap!.guardian.algorithmId === 1 ? "ML-DSA-87 (post-quantum)" : `Unexpected (${snap!.guardian.algorithmId})`} ok={snap!.guardian.algorithmId === 1} bad={snap!.guardian.algorithmId !== 1} />
              <Row k="Key ownership proven" v={yes(snap!.guardian.possessionProven)} ok={snap!.guardian.possessionProven} bad={!snap!.guardian.possessionProven} />
              <Row k="Key size" v={`${snap!.guardian.keyLength} bytes`} />
              <Row k="Matches the pinned key" v={yes(snap!.lock.keyMatchesPin)} ok={snap!.lock.keyMatchesPin} bad={!snap!.lock.keyMatchesPin} />
            </dl>
          ) : (
            <p className="card__note">
              Not readable right now. Recorded: the guardian&rsquo;s ML-DSA-87 key was verified on chain on {fmtUtc(evidence.utc)} (scenario
              LV-01).
            </p>
          )}
          <Row2 label="Pinned key hash" value={evidence.stack.guardianKeyHash} />
        </Card>

        <Card title="Protected vault balance" src={<Src kind={kind} />}>
          <p className="big">{fmtQor(bal)}</p>
          <dl className="rows">
            <Row k="Total deposits recorded" v={fmtQor(dep)} />
            <Row k="Deposit cap (set by the V2 upgrade)" v={cap ? fmtQor(cap) : "none"} />
          </dl>
          <p className="card__note">Test QOR on a disposable testnet stack. The demonstration deposit cannot be withdrawn.</p>
        </Card>

        <Card wide title="Recent security activity" src={<Src kind="recorded" />}>
          {live && snap!.upgrades && snap!.upgrades.length ? (
            <div className="live-events">
              <p className="label label--accent">
                Live: upgrades executed through the lock <Src kind={kind} />
              </p>
              <ul className="events">
                {snap!.upgrades.map((u) => (
                  <li key={u.txHash}>
                    <span>Approved upgrade installed (approval nonce {u.nonce})</span>
                    <span className="mono faint">
                      block {Number(u.block).toLocaleString("en-US")} · <CopyHash value={u.txHash} shown={short(u.txHash, 10, 6)} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : live && snap!.upgrades === null ? (
            <p className="card__note">Live upgrade history could not be read. Showing the recorded scenarios only.</p>
          ) : null}
          <p className="label">Recorded scenarios, most recent first (30 Nov 2026)</p>
          <ul className="events">
            {recent.map((v) => (
              <li key={v.s.id}>
                <span>{v.p.title}</span>
                <OutcomeBadge v={v} />
              </li>
            ))}
          </ul>
          <p className="card__note">
            <a href="#/app/lab">Replay all nine in the Attack Lab →</a> · Explorer lookups: <a href={EXPLORER} target="_blank" rel="noreferrer noopener">explore.qore.network</a> (switch to Testnet)
          </p>
        </Card>
      </div>
    </>
  );
}

function Row2({ label, value }: { label: string; value: string }) {
  return (
    <dl className="rows">
      <Row k={label} v={<CopyHash value={value} shown={short(value, 10, 8)} />} />
    </dl>
  );
}
