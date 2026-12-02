/** Material qualifications. Shown in the footer, on the Verification page and wherever a claim needs context. */
export const LIMITS: { title: string; text: string }[] = [
  { title: "Testnet only", text: "This is a demonstration on QoreChain's Diana testnet (chain 9800). There is no mainnet deployment." },
  {
    title: "Single-operator trust",
    text: "Every blockchain fact on this site comes from one operator's endpoint. The demonstration stack is disposable.",
  },
  { title: "Not K2-gated", text: "The demonstration stack did not go through the project's pre-transfer deployment gate (K2)." },
  {
    title: "No independent professional audit",
    text: "None is claimed. Independent reviews exist for parts of the work and are listed on the Verification page; none is an audit or a release clearance.",
  },
  { title: "QCAI audit not run", text: "The two-stage QoreChain Contract Auditor (QCAI) audit has not been run, so no audit report exists." },
  {
    title: "Guardian key loss and rotation",
    text: "If the guardian's key is lost or rotated, the lock stops working for good and upgrades become impossible. No exit path is built.",
  },
  {
    title: "Compatible implementations only",
    text: "The guarantee covers upgrades through the protected path. It applies to implementations that have no alternate upgrade route.",
  },
  {
    title: "One approval, one upgrade",
    text: "An approval authorizes exactly one upgrade and expires. It confirms who agreed, not that the new code is safe.",
  },
  {
    title: "Browser-wallet signing unverified",
    text: "Approvals in the demonstration were signed offline with the project's command-line tool. Wallet signing from the browser has not been tested.",
  },
  { title: "Not production-ready", text: "This is a hackathon demonstration. It is not a production service and makes no claim of complete quantum immunity." },
];

export function Limits() {
  return (
    <ul className="limits">
      {LIMITS.map((l) => (
        <li key={l.title}>
          <strong>{l.title}.</strong> {l.text}
        </li>
      ))}
    </ul>
  );
}
