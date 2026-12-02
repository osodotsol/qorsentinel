import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { APP_PAGES, type AppPage } from "../lib/route";
import { SnapshotProvider, useSnapshot } from "./useSnapshot";
import { Overview } from "./Overview";
import { Contracts } from "./Contracts";
import { Demo } from "./Demo";
import { Upgrades } from "./Upgrades";
import { EvidencePage } from "./EvidencePage";
import { evidence, short } from "../data/evidence";
import { Icon, type IconName } from "./icons";
import { Hash } from "./kit";
import { fmtAge } from "./protection";

const NAV_ICON: Record<AppPage, IconName> = { overview: "overview", contracts: "vault", upgrades: "upgrade", demo: "lab", evidence: "evidence" };
const PAGE_TITLE: Record<AppPage, string> = { overview: "Overview", contracts: "Contracts", upgrades: "Secure Updates", demo: "Security Lab", evidence: "Verification" };

function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <rect x="2" y="2" width="18" height="18" rx="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M2.8 2.8l16.4 16.4" stroke="currentColor" strokeWidth="1" opacity="0.4" />
      <rect x="8" y="8" width="6" height="6" rx="1" fill="#34d399" />
    </svg>
  );
}

function NetPill() {
  const { freshness, ageSec } = useSnapshot();
  const text =
    freshness === "live"
      ? "Live data"
      : freshness === "stale"
        ? `Updated ${fmtAge(ageSec)}`
        : freshness === "loading"
          ? "Connecting…"
          : "Offline: showing records";
  return (
    <span className={`c-pill c-pill--${freshness}`} role="status" aria-live="polite">
      <span className="c-pill__dot" aria-hidden="true" />
      {text}
    </span>
  );
}

function Sidebar({ page, open, onClose }: { page: AppPage; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const { freshness } = useSnapshot();
  useEffect(() => {
    if (open) ref.current?.querySelector<HTMLElement>("a,button")?.focus();
  }, [open]);
  // keep Tab inside the drawer while it is open on small screens
  const trap = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") return onClose();
    if (e.key !== "Tab") return;
    const f = [...(ref.current?.querySelectorAll<HTMLElement>("a[href],button:not([disabled])") ?? [])];
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  return (
    <aside ref={ref} id="c-sidebar" className={`c-side ${open ? "is-open" : ""}`} aria-label="Console navigation" onKeyDown={trap}>
      <div className="c-side__top">
        <a className="c-brand" href="#/app/overview" onClick={onClose} aria-label="QorSentinel, Overview">
          <Logo />
          <span>
            Qor<b>Sentinel</b>
          </span>
        </a>
        <button type="button" className="c-iconbtn c-side__close" aria-label="Close navigation" onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </div>

      <nav className="c-nav" aria-label="Console">
        {(["Workspace", "Resources"] as const).map((g) => (
          <div key={g} className="c-nav__g" role="group" aria-label={g}>
            <p className="c-nav__gl">{g}</p>
            {APP_PAGES.filter((p) => p.group === g).map((p) => (
              <a key={p.page} href={p.href} aria-current={p.page === page ? "page" : undefined} onClick={onClose}>
                <Icon name={NAV_ICON[p.page]} size={17} />
                {p.label}
              </a>
            ))}
          </div>
        ))}
      </nav>

      <div className="c-side__bottom">
        <section className="c-env" aria-label="Preconfigured workspace">
          <p className="c-env__k">Preconfigured testnet workspace</p>
          <p className="c-env__t">
            <Icon name="vault" size={15} /> Vault Contract
          </p>
          <p className="c-env__s">
            <span className={`c-dot c-dot--${freshness}`} aria-hidden="true" />
            Diana testnet · chain {evidence.chainId}
          </p>
          <div className="c-env__a">
            <Hash value={evidence.stack.proxy} shown={short(evidence.stack.proxy, 8, 6)} label="vault proxy address" />
          </div>
          <p className="c-env__n">Operated by the QorSentinel project. Adding your own contracts is not available yet.</p>
        </section>
        <a className="c-nav__back" href="#top" onClick={onClose}>
          <Icon name="back" size={16} />
          Back to Website
        </a>
      </div>
    </aside>
  );
}

function Shell({ page, children }: { page: AppPage; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  // Each page starts at the top of its own scroll area; keyboard users land on the new content.
  useEffect(() => {
    main.current?.scrollTo({ top: 0 });
    if (first.current) first.current = false;
    else main.current?.focus({ preventScroll: true });
  }, [page]);

  return (
    <div className="c-root">
      <a className="c-skip" href="#c-main" onClick={(e) => (e.preventDefault(), main.current?.focus())}>
        Skip to content
      </a>
      <Sidebar page={page} open={open} onClose={() => setOpen(false)} />
      {open ? <div className="c-scrim" onClick={() => setOpen(false)} aria-hidden="true" /> : null}
      <div className="c-body">
        <header className="c-top">
          <button
            type="button"
            className="c-iconbtn c-top__menu"
            aria-label="Open navigation"
            aria-expanded={open}
            aria-controls="c-sidebar"
            onClick={() => setOpen(true)}
          >
            <Icon name="menu" size={19} />
          </button>
          <nav className="c-crumb" aria-label="Breadcrumb">
            <span>QorSentinel</span>
            <Icon name="chevron" size={13} />
            <span aria-current="page">{PAGE_TITLE[page]}</span>
          </nav>
          <div className="c-top__r">
            <NetPill />
            <span className="c-chip">Testnet only</span>
          </div>
        </header>
        <main id="c-main" ref={main} className="c-main" tabIndex={-1}>
          <div className="c-main__in">{children}</div>
          <footer className="c-foot">
            <span>QorSentinel · Diana testnet only</span>
            <span>Live values are marked live; saved test results are marked recorded.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

export function AppShell({ page, view, item }: { page: AppPage; view?: string; item?: string }) {
  return (
    <SnapshotProvider>
      <Shell page={page}>
        {page === "overview" ? <Overview /> : null}
        {page === "contracts" ? <Contracts /> : null}
        {page === "upgrades" ? <Upgrades view={view} item={item} /> : null}
        {page === "demo" ? <Demo /> : null}
        {page === "evidence" ? <EvidencePage view={view} item={item} /> : null}
      </Shell>
    </SnapshotProvider>
  );
}
