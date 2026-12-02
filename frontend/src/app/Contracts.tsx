import { Badge, Card, Disclosure, Facts, Hash, PageHead, Src } from "./kit";
import { Icon } from "./icons";
import { fmtInt, fmtQor, weiToQor } from "./model";
import { deriveProtection, fmtAge } from "./protection";
import { approverState, completedUpdates, protectionWord, srcKind } from "./derived";
import { useSnapshot } from "./useSnapshot";
import { evidence, short } from "../data/evidence";
import { HREF } from "../lib/route";

export function Contracts() {
  const ctx = useSnapshot();
  const { freshness, snap, ageSec, error } = ctx;
  const prot = deriveProtection(ctx);
  const fs = evidence.finalState;
  const st = evidence.stack;
  const kind = srcKind(snap, freshness);
  const src = <Src kind={kind} age={kind === "stale" ? fmtAge(ageSec) : undefined} />;
  const version = snap ? snap.version : fs.version;
  const balance = snap ? snap.vault.balanceQor : weiToQor(fs.vaultBalanceWei);
  const cap = snap ? snap.vault.depositCapQor : fs.depositCap ? weiToQor(fs.depositCap) : null;
  const impl = snap ? snap.implementation : fs.implementation;
  const g = snap?.guardian;
  const approver = approverState(snap, freshness, error);
  const updates = completedUpdates(snap);

  return (
    <>
      <PageHead title="Contracts" sub="View protected contracts and manage secure software updates." />

      <Card title="Vault Contract" aside={src}>
        <div className="c-ct">
          <div className="c-ct__id">
            <span className="c-contract__ico" aria-hidden="true">
              <Icon name="vault" size={20} />
            </span>
            <div className="c-ct__meta">
              <Hash value={st.proxy} shown={short(st.proxy, 10, 8)} label="Vault Contract address" />
              <p className="c-faint">Diana testnet · chain {evidence.chainId}</p>
            </div>
            <Badge tone={prot.tone}>{protectionWord(prot)}</Badge>
          </div>
          <p className="c-note">{prot.brief}</p>

          <div className="c-vault c-vault--3">
            <div className="c-vault__cell">
              <p className="c-vault__k">Current software</p>
              <p className="c-vault__v">Version {version}</p>
            </div>
            <div className="c-vault__cell">
              <p className="c-vault__k">Security Approver</p>
              <p>
                <Badge tone={approver.tone}>{approver.word}</Badge>
              </p>
            </div>
            <div className="c-vault__cell">
              <p className="c-vault__k">Completed updates</p>
              <p className="c-vault__v">
                {updates.n} {updates.live ? null : <Src kind="recorded" />}
              </p>
            </div>
          </div>

          <div className="c-actions">
            <a className="c-btn c-btn--primary" href={HREF.newUpdate}>
              <Icon name="upgrade" size={14} /> Prepare an Update
            </a>
            <a className="c-btn" href={HREF.history}>
              <Icon name="evidence" size={14} /> View Update History
            </a>
          </div>

          <p className="c-scope">
            <Icon name="shield" size={14} />
            <span>Preconfigured testnet contract operated by the QorSentinel project. Adding your own contracts is not available yet.</span>
          </p>
        </div>

        <Disclosure summary="Technical Details" icon="terminal">
          <div className="c-groups">
            <section aria-label="Contract information">
              <h3 className="c-h3">Contract information</h3>
              <Facts
                rows={[
                  ["Contract address (proxy)", <Hash key="p" value={st.proxy} shown={short(st.proxy, 12, 8)} label="contract address" />],
                  ["Current software address", <Hash key="i" value={impl} shown={short(impl, 12, 8)} label="current software address" />],
                  ["Network", "QoreChain Diana testnet"],
                  ["Chain ID", evidence.chainId],
                ]}
              />
            </section>
            <section aria-label="Security configuration">
              <h3 className="c-h3">Security configuration</h3>
              <Facts
                rows={[
                  ["Security Lock (UpgradeLock)", <Hash key="l" value={st.lock} shown={short(st.lock, 12, 8)} label="Security Lock address" />],
                  ["Upgrade administrator (ProxyAdmin)", <Hash key="a" value={st.proxyAdmin} shown={short(st.proxyAdmin, 12, 8)} label="ProxyAdmin address" />],
                  ["Approver address (guardian)", <Hash key="g" value={st.guardian} shown={short(st.guardian, 12, 8)} label="Security Approver address" />],
                  ["Trusted key fingerprint", <Hash key="k" value={st.guardianKeyHash} shown={short(st.guardianKeyHash, 12, 8)} label="trusted key fingerprint" />],
                  ["Signature algorithm", "ML-DSA-87 (post-quantum)"],
                  ["Public key size", g ? `${fmtInt(g.keyLength)} bytes` : "2,592 bytes (recorded)"],
                ]}
              />
            </section>
            <section aria-label="Vault information">
              <h3 className="c-h3">Vault information</h3>
              <Facts
                rows={[
                  ["Test token balance", fmtQor(balance)],
                  ["Deposit cap", cap ? fmtQor(cap) : "none"],
                  ["Executed approvals", snap ? snap.lock.nonce : fs.lockNonce],
                ]}
              />
            </section>
          </div>
        </Disclosure>
      </Card>
    </>
  );
}
