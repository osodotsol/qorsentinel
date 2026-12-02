import { useEffect, useState } from "react";

// Tiny hash router (no dependency, works on GitHub Pages). Landing in-page anchors such as "#how" never
// start with "#/app", so they stay on the landing page.
export type AppPage = "overview" | "contracts" | "upgrades" | "demo" | "evidence";
/** `view` selects a view inside a page (for example "history" on Secure Updates); `item` selects one record in it. */
export type Route = { kind: "landing" } | { kind: "app"; page: AppPage; view?: string; item?: string };

export const APP_PAGES: { page: AppPage; label: string; href: string; group: "Workspace" | "Resources" }[] = [
  { page: "overview", label: "Overview", href: "#/app/overview", group: "Workspace" },
  { page: "contracts", label: "Contracts", href: "#/app/contracts", group: "Workspace" },
  { page: "upgrades", label: "Secure Updates", href: "#/app/upgrades", group: "Workspace" },
  { page: "demo", label: "Security Lab", href: "#/app/demo", group: "Resources" },
  { page: "evidence", label: "Verification", href: "#/app/evidence", group: "Resources" },
];

/** Direct links used across the console. */
export const HREF = {
  newUpdate: "#/app/upgrades/new",
  history: "#/app/upgrades/history",
  approval: "#/app/upgrades/history/approval",
  contracts: "#/app/contracts",
  evidenceTx: (id: string) => `#/app/evidence/transactions/${id}`,
} as const;

/** Earlier route names keep working (the landing page and old links use them). */
const ALIASES: Record<string, AppPage> = { lab: "demo", authorize: "upgrades", secure: "upgrades" };

export function parse(hash: string): Route {
  const m = /^#\/app(?:\/([a-z]+))?(?:\/([a-z]+))?(?:\/([A-Za-z0-9-]+))?/.exec(hash);
  if (!m) return { kind: "landing" };
  const page = ALIASES[m[1] ?? ""] ?? APP_PAGES.find((p) => p.page === m[1])?.page ?? "overview";
  return { kind: "app", page, view: m[2], item: m[3] };
}

export function useRoute(): Route {
  const [r, setR] = useState<Route>(() => parse(window.location.hash));
  useEffect(() => {
    const on = () => {
      const next = parse(window.location.hash);
      setR((prev) => {
        // moving between landing and app, or between app pages: start at the top
        if (prev.kind !== next.kind || (prev.kind === "app" && next.kind === "app" && prev.page !== next.page)) {
          window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
        }
        return next;
      });
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return r;
}
