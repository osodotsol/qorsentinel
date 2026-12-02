import { useEffect, useState } from "react";

// Tiny hash router (no dependency, works on GitHub Pages). Landing in-page anchors such as "#how" never
// start with "#/app", so they stay on the landing page.
export type AppPage = "overview" | "contracts" | "upgrades" | "demo" | "evidence";
export type Route = { kind: "landing" } | { kind: "app"; page: AppPage };

export const APP_PAGES: { page: AppPage; label: string; href: string; group: "Workspace" | "Resources" }[] = [
  { page: "overview", label: "Overview", href: "#/app/overview", group: "Workspace" },
  { page: "contracts", label: "Contracts", href: "#/app/contracts", group: "Workspace" },
  { page: "upgrades", label: "Secure Updates", href: "#/app/upgrades", group: "Workspace" },
  { page: "demo", label: "Security Lab", href: "#/app/demo", group: "Resources" },
  { page: "evidence", label: "Verification", href: "#/app/evidence", group: "Resources" },
];

/** Earlier route names keep working (the landing page and old links use them). */
const ALIASES: Record<string, AppPage> = { lab: "demo", authorize: "upgrades", secure: "upgrades" };

export function parse(hash: string): Route {
  const m = /^#\/app(?:\/([a-z]+))?/.exec(hash);
  if (!m) return { kind: "landing" };
  const page = ALIASES[m[1] ?? ""] ?? APP_PAGES.find((p) => p.page === m[1])?.page ?? "overview";
  return { kind: "app", page };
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
