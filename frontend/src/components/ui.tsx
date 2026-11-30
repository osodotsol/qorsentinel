import { useEffect, useRef, useState, type ReactNode } from "react";

/** Scroll reveal. Content is visible without JS and under reduced motion. */
export function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setOn(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setOn(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={`reveal ${on ? "in" : ""} ${className}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}

export function SectionHead({
  no,
  label,
  title,
  children,
}: {
  no: string;
  label: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Reveal className="sec-head">
      <p className="label">
        {no} — {label}
      </p>
      <h2 className="h-section">{title}</h2>
      {children ? <p className="lede">{children}</p> : null}
    </Reveal>
  );
}

/**
 * A control whose destination does not exist yet. It is never a working-looking link:
 * it is announced as unavailable and says why.
 */
export function PendingLink({
  children,
  why,
  className = "btn",
  tag = "Soon",
}: {
  children: ReactNode;
  why: string;
  className?: string;
  tag?: string;
}) {
  return (
    <span
      className={className}
      role="link"
      aria-disabled="true"
      tabIndex={0}
      title={why}
      aria-label={`${typeof children === "string" ? children : ""} — unavailable: ${why}`}
    >
      {children}
      <span className="pending">{tag}</span>
    </span>
  );
}

export function CopyHash({ value, shown }: { value: string; shown: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="hash">
      <code title={value}>{shown}</code>
      <button
        type="button"
        className="hash__copy"
        aria-label={`Copy ${value}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setDone(true);
            window.setTimeout(() => setDone(false), 1400);
          } catch {
            /* clipboard unavailable: the full value is in the title attribute */
          }
        }}
      >
        {done ? "copied" : "copy"}
      </button>
    </span>
  );
}

export const Arrow = () => (
  <span className="arrow" aria-hidden="true">
    →
  </span>
);
