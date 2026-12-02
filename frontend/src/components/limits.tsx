/** Material qualifications. Shown in the footer, on the Verification page and wherever a claim needs context. */
export const LIMITS: { title: string; text: string }[] = [
  { title: "Testnet only", text: "QorSentinel runs on QoreChain's Diana testnet (chain 9800). There is no mainnet deployment." },
  {
    title: "Single network data provider",
    text: "Every blockchain fact on this site comes from one operator's endpoint and is not independently confirmed. The testnet contracts are disposable.",
  },
  { title: "Deployment validation gate incomplete (K2)", text: "The testnet contracts did not go through the project's pre-transfer deployment gate (K2)." },
  {
    title: "No independent professional audit",
    text: "None is claimed. AI-assisted reviews exist for parts of the work and are listed on the Verification page; none is an audit or a release clearance.",
  },
  {
    title: "QCAI findings are the project's own dispositions",
    text: "Both stages of the automated QoreChain Contract Auditor (QCAI) scored 85/100 with four findings each. The project analysed every finding and concluded that none needs a contract change, but QCAI did not confirm those conclusions and the second run did not clear the findings.",
  },
  {
    title: "Approver key loss or rotation",
    text: "If the Security Approver's pinned key is lost or rotated, the lock stops working for good and software updates become impossible. No exit path is built.",
  },
  {
    title: "Compatible contracts only",
    text: "Protection covers updates through the protected path, for contracts that have no alternate upgrade route.",
  },
  {
    title: "Single-use, expiring approvals",
    text: "An approval authorizes exactly one update and expires at a fixed time.",
  },
  {
    title: "Approval is not a safety review",
    text: "An approval confirms that the Security Approver agreed to the update. It does not establish that the new software is safe.",
  },
  { title: "No customer contract onboarding", text: "The workspace has one preconfigured contract. Adding your own contracts is not available." },
  {
    title: "No browser signing or execution",
    text: "The browser prepares unsigned requests only. Approvals were signed offline with the project's command-line tool; wallet signing from the browser has not been tested, and the site submits no transactions.",
  },
  { title: "Not production-ready", text: "This is a hackathon project. It is not a production service and makes no claim of complete quantum immunity." },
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
