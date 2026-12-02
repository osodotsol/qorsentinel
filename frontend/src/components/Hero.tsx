import { useEffect, useRef } from "react";
import { HeroArt } from "./HeroArt";
import { EvidenceStrip } from "./EvidenceStrip";
import { Arrow } from "./ui";
import { armed, evidence, fmtUtc } from "../data/evidence";

const recordedOn = new Date(evidence.utc).toLocaleDateString("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function SentinelPanel() {
  const rows: [string, string, boolean?][] = [
    ["Protection", armed ? "Active" : "Not confirmed", armed],
    ["Security", "Post-quantum"],
    ["Network", "QoreChain Diana"],
  ];
  return (
    <aside className="panel" aria-label="Protection status from the recorded testnet evidence">
      <div className="panel__head">
        <span className="label">Status</span>
        <span className="panel__badge">
          <span aria-hidden="true">✓</span> Verified testnet demo
        </span>
      </div>
      <dl className="panel__rows">
        {rows.map(([k, v, ok]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className={ok ? "ok" : undefined}>
              {ok ? <span className="dot dot--pulse" aria-hidden="true" /> : null}
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <p className="panel__note">Recorded snapshot, {recordedOn} · not a live read</p>
      <details className="panel__more">
        <summary>Details</summary>
        <dl>
          <div>
            <dt>Algorithm</dt>
            <dd>ML-DSA-87</dd>
          </div>
          <div>
            <dt>Chain ID</dt>
            <dd>{evidence.chainId}</dd>
          </div>
          <div>
            <dt>Recorded</dt>
            <dd>{fmtUtc(evidence.utc)}</dd>
          </div>
        </dl>
      </details>
    </aside>
  );
}

/** Pointer parallax: writes two CSS variables; CSS does the movement. Off for touch and reduced motion. */
function useParallax(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)").matches) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
        el.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
      });
    };
    const onLeave = () => {
      el.style.setProperty("--px", "0");
      el.style.setProperty("--py", "0");
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [ref]);
}

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  useParallax(ref);
  return (
    <section className="hero" aria-labelledby="hero-title" ref={ref}>
      <div className="hero__hatch hatch" aria-hidden="true" />
      <div className="hero__cross" aria-hidden="true" />
      <div className="hero__glow" aria-hidden="true" />
      <div className="hero__art">
        <div className="hero__float">
          <HeroArt />
        </div>
      </div>
      <div className="wrap hero__body">
        <div className="hero__copy">
          <p className="label hero__eyebrow hero__in" style={{ animationDelay: "0ms" }}>
            <span className="sq" aria-hidden="true" /> Security for the post-quantum era
          </p>
          <h1 id="hero-title" className="h-display hero__title hero__in" style={{ animationDelay: "80ms" }}>
            Protect what you build.
            <br />
            <span className="hero__title-2">Control what changes.</span>
          </h1>
          <p className="hero__lede hero__in" style={{ animationDelay: "160ms" }}>
            QorSentinel protects smart contracts from unauthorized upgrades, even if an administrator&rsquo;s key is stolen.
          </p>
          <p className="hero__sub hero__in" style={{ animationDelay: "220ms" }}>
            <span className="dot" aria-hidden="true" /> Powered by post-quantum security. Proven on QoreChain.
          </p>
          <div className="hero__cta hero__in" style={{ animationDelay: "280ms" }}>
            <a className="btn btn--primary" href="#/app/lab">
              Explore Security Lab <Arrow />
            </a>
            <a className="btn" href="#how">
              See How It Works
            </a>
          </div>
        </div>
        <SentinelPanel />
      </div>
      <EvidenceStrip />
    </section>
  );
}
