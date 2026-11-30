import { useEffect, useState } from "react";

// Tiny hash router (no dependency, works on GitHub Pages). Landing in-page anchors such as "#how" never
// start with "#/app", so they stay on the landing page.
export type AppPage = "overview" | "lab" | "authorize" | "evidence";
export type Route = { kind: "landing" } | { kind: "app"; page: AppPage };

export const APP_PAGES: { page: AppPage; label: string; href: string }[] = [
  { page: "overview", label: "Overview", href: "#/app/overview" },
  { page: "lab", label: "Attack Lab", href: "#/app/lab" },
  { page: "authorize", label: "Authorization", href: "#/app/authorize" },
  { page: "evidence", label: "Evidence", href: "#/app/evidence" },
];

export function parse(hash: string): Route {
  const m = /^#\/app(?:\/([a-z]+))?/.exec(hash);
  if (!m) return { kind: "landing" };
  const page = APP_PAGES.find((p) => p.page === m[1])?.page ?? "overview";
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
