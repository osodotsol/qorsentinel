import { useState } from "react";
import { PendingLink } from "./ui";

export function Wordmark({ href = "#top" }: { href?: string }) {
  return (
    <a className="wordmark" href={href} aria-label="QorSentinel, home">
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <path d="M2 2h18v18H2z" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M2 2l18 18" stroke="currentColor" strokeWidth="1" opacity="0.45" />
        <rect x="8" y="8" width="6" height="6" fill="#39E6A0" />
      </svg>
      <span>
        Qor<b>Sentinel</b>
      </span>
    </a>
  );
}

const links = [
  { href: "#how", label: "How it works" },
  { href: "#/app/lab", label: "Security Lab" },
  { href: "#/app/evidence", label: "Verification" },
];

export function Nav() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <header className="nav" id="top">
      <div className="nav__bar wrap">
        <Wordmark />
        <nav id="primary-nav" className={`nav__links ${open ? "is-open" : ""}`} aria-label="Primary">
          {links.map((l) => (
            <a key={l.href} href={l.href} onClick={close}>
              {l.label}
            </a>
          ))}
          <PendingLink
            className="nav__pending"
            tag="soon"
            why="The repository has no public remote yet. This link will be added when it is published."
          >
            GitHub
          </PendingLink>
          <a className="btn nav__launch nav__launch--m" href="#/app/overview" onClick={close}>
            Launch App
          </a>
        </nav>
        <a className="btn nav__launch nav__launch--d" href="#/app/overview">
          Launch App
        </a>
        <button
          type="button"
          className="nav__toggle"
          aria-expanded={open}
          aria-controls="primary-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((o) => !o)}
        >
          <span aria-hidden="true">{open ? "✕" : "☰"}</span>
        </button>
      </div>
    </header>
  );
}
