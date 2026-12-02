import { Badge, Card, Disclosure, Facts, Hash, PageHead, Src } from "./kit";
import { Icon } from "./icons";
import { fmtInt, fmtQor, weiToQor } from "./model";
import { deriveProtection, fmtAge } from "./protection";
import { useSnapshot } from "./useSnapshot";
import { evidence, short } from "../data/evidence";

export function Contracts() {
  const ctx = useSnapshot();
  const { freshness, snap, ageSec, error } = ctx;
  const prot = deriveProtection(ctx);
  const fs = evidence.finalState;
  const st = evidence.stack;
  const kind: "live" | "stale" | "recorded" = !snap ? "recorded" : freshness === "live" ? "live" : "stale";
  const version = snap ? snap.version : fs.version;
  const balance = snap ? snap.vault.balanceQor : weiToQor(fs.vaultBalanceWei);
  const cap = snap ? snap.vault.depositCapQor : fs.depositCap ? weiToQor(fs.depositCap) : null;
  const impl = snap ? snap.implementation : fs.implementation;
  const g = snap?.guardian;
  const guardianOk = !!snap && !error && g!.registered && g!.algorithmId === 1 && g!.possessionProven && snap.lock.keyMatchesPin;
  const statusWord = prot.id === "active" ? "Upgrade path protected" : prot.id === "last-verified" ? "Last verified protected" : prot.id === "recorded" ? "Recorded as protected" : prot.id === "checking" ? "Checking…" : "Not verified";
  const guardianWord = !snap ? "Not checked now" : guardianOk ? (freshness === "live" ? "Verified" : "Last verified") : "Not verified";

  return (
    <>
      <PageHead title="Contracts" sub="The contracts whose upgrade path QorSentinel protects." />

      <Card
        title="Vault Contract"
        aside={<Src kind={kind} age={kind === "stale" ? fmtAge(ageSec) : undefined} />}
      >
        <div className="c-vault">
          <div className="c-vault__cell">
            <p className="c-vault__k">Upgrade protection</p>
            <p>
              <Badge tone={prot.tone}>{statusWord}</Badge>
            </p>
          </div>
          <div className="c-vault__cell">
            <p className="c-vault__k">Version</p>
            <p className="c-vault__v">Version {version}</p>
          </div>
          <div className="c-vault__cell">
            <p className="c-vault__k">Balance</p>
            <p className="c-vault__v">{fmtQor(balance)}</p>
          </div>
          <div className="c-vault__cell">
            <p className="c-vault__k">Security Approver (guardian)</p>
            <p>
              <Badge tone={guardianOk ? (freshness === "live" ? "ok" : "warn") : snap ? "bad" : "neutral"}>{guardianWord}</Badge>
            </p>
          </div>
        </div>
        <p className="c-note">{prot.brief}</p>
        <p className="c-plain c-plain--ico">
          <Icon name="vault" size={15} />
          <span>
            This workspace is <strong>preconfigured</strong> with one deployed demonstration contract. It holds test QOR on the Diana testnet and is not owned by
            visitors. Protecting other contracts is not available yet.
          </span>
        </p>
        <Disclosure summary="Technical details" icon="terminal">
          <Facts
            rows={[
              ["Vault (proxy) address", <Hash key="p" value={st.proxy} shown={short(st.proxy, 12, 8)} label="vault address" />],
              ["Installed software", <Hash key="i" value={impl} shown={short(impl, 12, 8)} label="installed software address" />],
              ["Upgrade lock", <Hash key="l" value={st.lock} shown={short(st.lock, 12, 8)} label="upgrade lock address" />],
              ["Upgrade admin (ProxyAdmin)", <Hash key="a" value={st.proxyAdmin} shown={short(st.proxyAdmin, 12, 8)} label="ProxyAdmin address" />],
              ["Guardian account", <Hash key="g" value={st.guardian} shown={short(st.guardian, 12, 8)} label="guardian account" />],
              ["Pinned guardian key hash", <Hash key="k" value={st.guardianKeyHash} shown={short(st.guardianKeyHash, 12, 8)} label="guardian key hash" />],
              ["Deposit cap", cap ? fmtQor(cap) : "none"],
              ["Approvals executed (counter)", snap ? snap.lock.nonce : fs.lockNonce],
              ["Guardian key", g ? `ML-DSA-87, ${fmtInt(g.keyLength)} bytes` : "ML-DSA-87 (recorded)"],
              ["Network", `Diana testnet, chain ${evidence.chainId}`],
            ]}
          />
        </Disclosure>
        <p>
          <a className="c-link" href="#/app/upgrades">
            See this contract&rsquo;s upgrades <Icon name="arrow" size={13} />
          </a>
        </p>
      </Card>
    </>
  );
}
