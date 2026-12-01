import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import type { Tone } from "./protection";

/** Copy a full value to the clipboard. The shown text may be shortened; the full value is the title. */
export function Hash({ value, shown, label }: { value: string; shown?: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="c-hash">
      <code title={value}>{shown ?? value}</code>
      <button
        type="button"
        className="c-iconbtn"
        aria-label={`Copy ${label ?? "value"}: ${value}`}
        title={done ? "Copied" : "Copy"}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setDone(true);
            window.setTimeout(() => setDone(false), 1400);
          } catch {
            /* clipboard unavailable: the full value stays in the title attribute */
          }
        }}
      >
        <Icon name={done ? "check" : "copy"} size={13} />
      </button>
      <span className="c-sr" role="status">
        {done ? "Copied" : ""}
      </span>
    </span>
  );
}

/** A block of text or a command with a Copy button. */
export function CopyBlock({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="c-code">
      <button
        type="button"
        className="c-btn c-btn--sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setDone(true);
            window.setTimeout(() => setDone(false), 1400);
          } catch {
            /* clipboard unavailable: the text stays selectable */
          }
        }}
      >
        <Icon name={done ? "check" : "copy"} size={13} /> {done ? "Copied" : "Copy"}
      </button>
      <pre tabIndex={0} aria-label={label}>
        {text}
      </pre>
    </div>
  );
}

export function Card({
  title,
  aside,
  children,
  className = "",
  pad = true,
}: {
  title?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  pad?: boolean;
}) {
  const id = useId();
  return (
    <section className={`c-card ${className}`} aria-labelledby={title ? id : undefined}>
      {title ? (
        <header className="c-card__h">
          <h2 id={id}>{title}</h2>
          {aside}
        </header>
      ) : null}
      <div className={pad ? "c-card__b" : ""}>{children}</div>
    </section>
  );
}

export function Badge({ tone = "neutral", icon, children }: { tone?: Tone; icon?: IconName; children: ReactNode }) {
  return (
    <span className={`c-badge c-badge--${tone}`}>
      {icon ? <Icon name={icon} size={12} /> : null}
      {children}
    </span>
  );
}

/** Where a value came from. A value on screen always has one. */
export function Src({ kind, age }: { kind: "live" | "stale" | "recorded"; age?: string }) {
  return (
    <span className={`c-src c-src--${kind}`}>
      <span className="c-src__dot" aria-hidden="true" />
      {kind}
      {age ? <span className="c-src__age"> · {age}</span> : null}
    </span>
  );
}

export function PageHead({ title, sub, actions }: { title: string; sub: string; actions?: ReactNode }) {
  return (
    <header className="c-pagehead">
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {actions ? <div className="c-pagehead__a">{actions}</div> : null}
    </header>
  );
}

export function Check({ ok }: { ok: boolean | null }) {
  return (
    <span className={`c-check c-check--${ok === null ? "na" : ok ? "ok" : "bad"}`}>
      <Icon name={ok === null ? "dash" : ok ? "check" : "x"} size={12} />
      <span className="c-sr">{ok === null ? "Not verified" : ok ? "Passed" : "Failed"}</span>
    </span>
  );
}

export interface TabDef {
  id: string;
  label: string;
  count?: number | string;
}

/** WAI-ARIA tabs: arrow keys, Home/End, roving tabindex. */
export function Tabs({
  tabs,
  active,
  onChange,
  label,
  idBase,
}: {
  tabs: TabDef[];
  active: string;
  onChange: (id: string) => void;
  label: string;
  idBase: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    let n = i;
    if (e.key === "ArrowRight") n = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") n = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = tabs.length - 1;
    else return;
    e.preventDefault();
    onChange(tabs[n].id);
    refs.current[n]?.focus();
  };
  return (
    <div className="c-tabs" role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="tab"
          id={`${idBase}-tab-${t.id}`}
          aria-selected={active === t.id}
          aria-controls={`${idBase}-panel-${t.id}`}
          tabIndex={active === t.id ? 0 : -1}
          className="c-tab"
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {t.label}
          {t.count !== undefined ? <span className="c-tab__n">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Disclosure({ summary, children, icon, defaultOpen }: { summary: ReactNode; children: ReactNode; icon?: IconName; defaultOpen?: boolean }) {
  return (
    <details className="c-disc" open={defaultOpen}>
      <summary>
        {icon ? <Icon name={icon} size={14} /> : null}
        <span>{summary}</span>
        <Icon name="down" size={14} className="c-disc__chev" />
      </summary>
      <div className="c-disc__b">{children}</div>
    </details>
  );
}

/** Key / value list used for compact technical facts. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="c-facts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
