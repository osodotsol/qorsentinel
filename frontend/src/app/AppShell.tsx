import type { ReactNode } from "react";
import { Wordmark } from "../components/Nav";
import { APP_PAGES, type AppPage } from "../lib/route";
import { SnapshotProvider, useSnapshot } from "./useSnapshot";
import { Overview } from "./Overview";
import { Lab } from "./Lab";
import { Authorize } from "./Authorize";
import { EvidencePage } from "./EvidencePage";
import { evidence } from "../data/evidence";

function NetPill() {
  const { freshness } = useSnapshot();
  const text =
    freshness === "live" || freshness === "stale"
      ? "Diana · 9800"
      : freshness === "loading"
        ? "Connecting…"
        : "Diana · unreachable";
  return (
    <span className={`netpill netpill--${freshness}`} role="status">
      <span className="netpill__dot" aria-hidden="true" />
      {text}
    </span>
  );
}

function Shell({ page, children }: { page: AppPage; children: ReactNode }) {
  return (
    <>
      <a className="skip" href="#app-main">
        Skip to content
      </a>
      <header className="appbar">
        <div className="wrap appbar__in">
          <Wordmark href="#top" />
          <nav className="appbar__nav" aria-label="Console">
            {APP_PAGES.map((p) => (
              <a key={p.page} href={p.href} aria-current={p.page === page ? "page" : undefined}>
                {p.label}
              </a>
            ))}
          </nav>
          <div className="appbar__right">
            <NetPill />
            <a className="appbar__back" href="#top">
              ← Site
            </a>
          </div>
        </div>
      </header>
      <main id="app-main" className="app wrap" tabIndex={-1}>
        {children}
      </main>
      <footer className="appfoot wrap label">
        <span>Read-only console · no keys, no signing, no transactions</span>
        <span>
          Testnet only · evidence {evidence.utc.slice(0, 10)} · commit {evidence.commit.slice(0, 7)}
        </span>
      </footer>
    </>
  );
}

export function AppShell({ page }: { page: AppPage }) {
  return (
    <SnapshotProvider>
      <div className="gridlines" aria-hidden="true" />
      <Shell page={page}>
        {page === "overview" ? <Overview /> : null}
        {page === "lab" ? <Lab /> : null}
        {page === "authorize" ? <Authorize /> : null}
        {page === "evidence" ? <EvidencePage /> : null}
      </Shell>
    </SnapshotProvider>
  );
}
