import { counts } from "../data/evidence";

const two = (n: number) => String(n).padStart(2, "0");

/** Proof band at the bottom of the hero. All numbers come from the committed evidence file. */
export function EvidenceStrip() {
  const cells = [
    {
      big: two(counts.rejected),
      title: "Unauthorized attempts stopped",
      sub: `${counts.contractLevel} rejected by the contracts, ${counts.windowLevel} refused by the network's scoped window`,
    },
    {
      big: two(counts.upgrades),
      title: "Secure upgrade verified",
      sub: "Approved with a post-quantum signature",
      ok: true,
    },
    {
      big: `${counts.matched}/${counts.total}`,
      title: "Testnet scenarios passed",
      sub: "Every recorded outcome as expected",
      ok: true,
    },
  ];
  return (
    <div className="strip" role="region" aria-label="Recorded testnet results">
      <div className="wrap">
        <ul className="strip__grid">
          {cells.map((c, i) => (
            <li key={c.title} className="strip__cell hero__in" style={{ animationDelay: `${360 + i * 70}ms` }}>
              <span className={`strip__big h-display ${c.ok ? "ok" : ""}`}>{c.big}</span>
              <span className="strip__text">
                <span className="strip__title">{c.title}</span>
                <span className="strip__sub">{c.sub}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="strip__note">
          Recorded on QoreChain&rsquo;s Diana testnet from a disposable demonstration stack with single-operator trust. Not an audit.{" "}
          <a href="#/app/evidence">See the evidence</a>
          {counts.consistent ? "" : " · Warning: the evidence summary and scenario list disagree."}
        </p>
      </div>
    </div>
  );
}
