import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type ReactNode, type RefObject } from "react";
import { Badge, Card, Check as CheckMark, CopyBlock, Disclosure, Facts, Hash } from "../kit";
import { Icon } from "../icons";
import { evidence, short } from "../../data/evidence";
import { browserReader } from "./reader";
import { exportAllowed, preparedOf } from "./gate";
import {
  GUARDIAN_CHECKLIST,
  MAX_DESCRIPTION_CHARS,
  approveCommand,
  buildRequestFile,
  describeInstructions,
  prepareRequest,
  validateInputs,
  type FieldErrors,
  type Outcome,
  type Prepared,
} from "./prepare";

const target = evidence.stack;
const utcInput = (ms: number) => new Date(ms).toISOString().slice(0, 16); // YYYY-MM-DDTHH:mm
const parseUtc = (v: string): bigint | null => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}:00Z`);
  return Number.isNaN(t) ? null : BigInt(Math.floor(t / 1000));
};
const nowSec = () => BigInt(Math.floor(Date.now() / 1000));
const V2 = evidence.stack.implementations.v2;
const TZ = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "local time";
  } catch {
    return "local time";
  }
})();
const localText = (sec: bigint) =>
  `${new Date(Number(sec) * 1000).toLocaleString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} (${TZ})`;
const utcText = (sec: bigint) => `${new Date(Number(sec) * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

type Mode = "1" | "6" | "24" | "custom" | null;
type Stage = "prepare" | "review" | "export";
type Phase = "idle" | "checking" | "done";
const STAGE_INDEX: Record<Stage, number> = { prepare: 0, review: 1, export: 2 };

function Flow({ stage, exported }: { stage: Stage; exported: boolean }) {
  const step = STAGE_INDEX[stage];
  const items = [
    { n: "Prepare", d: "Describe the update" },
    { n: "Review", d: "Check the exact change" },
    { n: "Export", d: "Share with the approver" },
  ];
  const state = (i: number) => (i < step || (i === 2 && exported) ? "done" : i === step ? "on" : "todo");
  return (
    <ol className="c-flow" aria-label="Steps">
      {items.map((it, i) => (
        <li key={it.n} className={`c-flow__i is-${state(i)}`} aria-current={state(i) === "on" ? "step" : undefined}>
          <span className="c-flow__n">{state(i) === "done" ? <Icon name="check" size={12} /> : i + 1}</span>
          <span className="c-flow__t">
            <strong>{it.n}</strong>
            <span>{it.d}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint: string; error?: string; children: ReactNode }) {
  return (
    <div className={`c-field ${error ? "has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      <p id={`${id}-hint`} className="c-field__hint">
        {hint}
      </p>
      {error ? (
        <p id={`${id}-err`} className="c-field__err" role="alert">
          <Icon name="alert" size={13} /> {error}
        </p>
      ) : null}
    </div>
  );
}

function CheckRow({ label, ok, detail }: { label: string; ok: boolean; detail: string }) {
  return (
    <li className={ok ? "is-ok" : "is-bad"}>
      <CheckMark ok={ok} />
      <span className="c-checks__t">
        <strong>{label}</strong>
        <span className="c-wrap">{detail}</span>
      </span>
    </li>
  );
}

function Warnings({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="c-warns" aria-label="Warnings">
      {items.map((w) => (
        <li key={w}>
          <Icon name="alert" size={13} /> {w}
        </li>
      ))}
    </ul>
  );
}

const SAME_CODE = "This example would reinstall the currently installed software, not introduce a new version.";

export function SecureUpdate() {
  const uid = useId();
  const [impl, setImpl] = useState("");
  const [calldata, setCalldata] = useState("");
  const [description, setDescription] = useState("");
  const [expiry, setExpiry] = useState("");
  const [mode, setMode] = useState<Mode>(null);
  const [stage, setStage] = useState<Stage>("prepare");
  const [exported, setExported] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [phase, setPhase] = useState<Phase>("idle");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [createdAt, setCreatedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(nowSec);
  // Bumped by every edit: a check that finishes after the request changed is discarded, never shown or exported.
  const gen = useRef(0);
  const headRef = useRef<HTMLSpanElement>(null);
  const firstStage = useRef(true);

  useEffect(() => {
    if (stage === "prepare") return;
    const t = window.setInterval(() => setNow(nowSec()), 5000);
    return () => window.clearInterval(t);
  }, [stage]);

  // Keyboard and screen-reader users land on the new stage's heading.
  useEffect(() => {
    if (firstStage.current) {
      firstStage.current = false;
      return;
    }
    headRef.current?.focus({ preventScroll: false });
  }, [stage]);

  const reset = () => {
    // any edit invalidates an earlier check: nothing stale can be reviewed or exported
    gen.current += 1;
    setOutcome(null);
    setPhase("idle");
    setExported(false);
    setStage("prepare");
  };
  const on = (set: (v: string) => void) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    set(e.target.value);
    reset();
  };
  const preset = (m: "1" | "6" | "24") => {
    setMode(m);
    setExpiry(utcInput(Date.now() + Number(m) * 3_600_000));
    reset();
  };
  const loadExample = () => {
    setImpl(V2);
    setCalldata("");
    setDescription("Example: reinstall the current version 2 software (not a new version)");
    setErrors({});
    preset("1");
  };
  const expirySec = parseUtc(expiry);
  const isExample = impl.trim().toLowerCase() === V2.toLowerCase();

  const run = async () => {
    const v = validateInputs({ implementation: impl, calldata, description, deadline: parseUtc(expiry) }, nowSec());
    if (!v.ok) {
      setErrors(v.errors);
      reset();
      return;
    }
    setErrors({});
    gen.current += 1;
    const mine = gen.current;
    setPhase("checking");
    setOutcome(null);
    const out = await prepareRequest(browserReader(), target, v.value);
    if (mine !== gen.current) return; // the request was edited while checking: drop this result
    setOutcome(out);
    setCreatedAt(new Date());
    setPhase("done");
    setNow(nowSec());
    if (out.ok) setStage("review");
  };

  const prepared = preparedOf(outcome);
  const expired = !!prepared && !exportAllowed(prepared, now);
  const file = useMemo(() => (prepared && createdAt ? buildRequestFile(prepared, createdAt) : null), [prepared, createdAt]);

  const download = () => {
    // Re-checked at the moment of export: an expired request is never written out.
    if (!file || !exportAllowed(prepared, nowSec())) {
      setNow(nowSec());
      return;
    }
    const blob = new Blob([JSON.stringify(file, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qorsentinel-upgrade-request-nonce${file.nonce}-${file.implementation.slice(2, 10).toLowerCase()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setExported(true);
  };

  const toExport = () => {
    const t = nowSec();
    setNow(t);
    if (exportAllowed(prepared, t)) setStage("export");
  };

  return (
    <>
      <Flow stage={stage} exported={exported} />

      {stage === "prepare" ? (
        <Card title={<span ref={headRef} tabIndex={-1}>Prepare</span>}>
          <div className="c-target">
            <span className="c-contract__ico" aria-hidden="true">
              <Icon name="vault" size={18} />
            </span>
            <div className="c-target__t">
              <p className="c-contract__n">Vault Contract</p>
              <p className="c-faint">
                <Hash value={target.proxy} shown={short(target.proxy, 8, 6)} label="Vault Contract address" /> · Diana testnet
              </p>
            </div>
            <button type="button" className="c-btn c-btn--sm" onClick={loadExample}>
              <Icon name="replay" size={13} /> Load Example
            </button>
          </div>
          <Disclosure summary="Who approves this update?">
            <p className="c-note">
              Every update must be approved by the <strong>Security Approver</strong>: an independent holder of a post-quantum key, separate from the development
              team. The Security Lock installs software only with that approval. This page prepares the request; it cannot sign, approve or submit anything.
            </p>
            <Facts
              rows={[
                ["Security Lock (UpgradeLock)", <Hash key="l" value={target.lock} shown={short(target.lock, 10, 8)} label="Security Lock address" />],
                ["Approver address (guardian)", <Hash key="g" value={target.guardian} shown={short(target.guardian, 10, 8)} label="Security Approver address" />],
              ]}
            />
          </Disclosure>

          {isExample ? (
            <p className="c-callout" role="note">
              <Icon name="alert" size={14} />
              <span>
                <strong>Same software.</strong> {SAME_CODE}
              </span>
            </p>
          ) : null}

          <form
            className="c-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void run();
            }}
          >
            <Field id={`${uid}-impl`} label="New software address" hint="The address of the new version, already deployed on the Diana testnet." error={errors.implementation}>
              <input
                id={`${uid}-impl`}
                className="c-input c-mono"
                value={impl}
                onChange={on(setImpl)}
                placeholder="0x…"
                spellCheck={false}
                autoComplete="off"
                aria-describedby={`${uid}-impl-hint${errors.implementation ? ` ${uid}-impl-err` : ""}`}
                aria-invalid={!!errors.implementation}
              />
            </Field>
            <Disclosure summary="Where do I get this address?">
              <p className="c-note">
                Your developer deploys the new version first and gives you its address (from their deployment output or the block explorer). This page cannot deploy
                software. It checks that code exists at the address, and the Security Approver must confirm it is the code they reviewed.
              </p>
            </Disclosure>
            <Field
              id={`${uid}-desc`}
              label="What's changing? (Optional)"
              hint={`For your records only. It is not signed and has no effect on the approval. Up to ${MAX_DESCRIPTION_CHARS} characters.`}
              error={errors.description}
            >
              <input
                id={`${uid}-desc`}
                className="c-input"
                value={description}
                onChange={on(setDescription)}
                maxLength={MAX_DESCRIPTION_CHARS + 40}
                aria-describedby={`${uid}-desc-hint${errors.description ? ` ${uid}-desc-err` : ""}`}
                aria-invalid={!!errors.description}
              />
            </Field>
            <fieldset className="c-field c-expiry" aria-describedby={`${uid}-exp-hint${errors.deadline ? ` ${uid}-exp-err` : ""}`}>
              <legend>Approval expires</legend>
              <div className="c-seg" role="group" aria-label="Expiry presets">
                {(["1", "6", "24"] as const).map((m) => (
                  <button key={m} type="button" className={`c-seg__b ${mode === m ? "is-on" : ""}`} aria-pressed={mode === m} onClick={() => preset(m)}>
                    In {m} {m === "1" ? "hour" : "hours"}
                  </button>
                ))}
                <button
                  type="button"
                  className={`c-seg__b ${mode === "custom" ? "is-on" : ""}`}
                  aria-pressed={mode === "custom"}
                  onClick={() => {
                    setMode("custom");
                    if (expiry === "") setExpiry(utcInput(Date.now() + 3_600_000));
                    reset();
                  }}
                >
                  Custom time
                </button>
              </div>
              {mode === "custom" ? (
                <div className="c-inline">
                  <label htmlFor={`${uid}-exp`} className="c-sr">
                    Custom expiry, UTC
                  </label>
                  <input id={`${uid}-exp`} type="datetime-local" className="c-input" value={expiry} onChange={on(setExpiry)} aria-invalid={!!errors.deadline} />
                  <span className="c-faint">Enter UTC time, not local time.</span>
                </div>
              ) : null}
              {expirySec !== null ? (
                <div className="c-expshow" aria-live="polite">
                  <p className="c-expshow__l">{localText(expirySec)}</p>
                  <p className="c-faint">Exact expiry (signed): {utcText(expirySec)}</p>
                </div>
              ) : null}
              <p id={`${uid}-exp-hint`} className="c-field__hint">
                After this time the Security Lock refuses the approval. Shorter is safer; at most 7 days. A preset fixes the exact time when you click it.
              </p>
              {errors.deadline ? (
                <p id={`${uid}-exp-err`} className="c-field__err" role="alert">
                  <Icon name="alert" size={13} /> {errors.deadline === "Set an explicit expiry time." ? "Choose when the approval expires." : errors.deadline}
                </p>
              ) : null}
            </fieldset>
            <Disclosure summary="Advanced settings: installation instructions" icon="terminal" key={`adv-${errors.calldata ? "e" : "n"}`} defaultOpen={calldata !== "" || !!errors.calldata}>
              <Field
                id={`${uid}-data`}
                label="Installation instructions (hexadecimal, optional)"
                hint="A setup call to run during the update, as hex starting with 0x. Leave empty for none, which is right for most updates. The Security Approver approves these exact bytes, and they are shown again in the review."
                error={errors.calldata}
              >
                <input
                  id={`${uid}-data`}
                  className="c-input c-mono"
                  value={calldata}
                  onChange={on(setCalldata)}
                  placeholder="0x (none)"
                  spellCheck={false}
                  autoComplete="off"
                  aria-describedby={`${uid}-data-hint${errors.calldata ? ` ${uid}-data-err` : ""}`}
                  aria-invalid={!!errors.calldata}
                />
              </Field>
            </Disclosure>
            <div className="c-actions">
              <button type="submit" className="c-btn c-btn--primary" disabled={phase === "checking"}>
                <Icon name={phase === "checking" ? "refresh" : "shieldcheck"} size={14} className={phase === "checking" ? "c-spin" : ""} />{" "}
                {phase === "checking" ? "Checking the network…" : "Check and Review"}
              </button>
              <span className="c-faint c-actions__note">Read-only network checks. Nothing is sent, signed or exported.</span>
            </div>
          </form>

          {phase === "done" && outcome && !outcome.ok ? (
            <div className="c-failbox" aria-live="polite">
              <p className="c-alert">
                <Icon name="alert" size={15} /> <span>The request was <strong>not</strong> prepared because a check failed or could not be completed. {outcome.error}</span>
              </p>
              <ul className="c-checks">
                {outcome.checks.map((c) => (
                  <CheckRow key={c.id} {...c} />
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      ) : null}

      {stage === "review" && prepared ? (
        <Review prepared={prepared} expired={expired} headRef={headRef} onEdit={reset} onContinue={toExport} />
      ) : null}

      {stage === "export" && prepared && file ? (
        <Card title={<span ref={headRef} tabIndex={-1}>Export</span>} aside={<Badge tone="warn" icon="alert">Unsigned request</Badge>}>
          {expired ? (
            <p className="c-alert" role="alert">
              <Icon name="alert" size={15} /> <span>This request has expired and can no longer be exported. Edit the request to choose a new expiry.</span>
            </p>
          ) : (
            <p className="c-plain">
              Your request is ready. It is <strong>not an approval</strong>: it carries no signature, and the Security Lock will not accept it on its own.
            </p>
          )}
          <div className="c-actions">
            <button type="button" className="c-btn c-btn--primary" onClick={download} disabled={expired}>
              <Icon name="download" size={14} /> Download Request (.json)
            </button>
            {exported ? (
              <Badge tone="neutral" icon="check">
                Downloaded
              </Badge>
            ) : null}
            <button type="button" className="c-btn c-btn--ghost" onClick={() => setStage("review")}>
              <Icon name="prev" size={14} /> Back to Review
            </button>
            {expired ? (
              <button type="button" className="c-btn" onClick={reset}>
                Edit Request
              </button>
            ) : null}
          </div>
          <h3 className="c-h3">Next steps</h3>
          <ol className="c-list c-list--num">
            <li>Share the unsigned request with the Security Approver.</li>
            <li>The approver independently verifies it and signs it offline with their own key.</li>
            <li>The signed approval is submitted to the network with appropriate external tooling.</li>
          </ol>
          <p className="c-scope">
            <Icon name="shield" size={14} />
            <span>This browser interface does not sign approvals or submit transactions, and it does not send the request anywhere. You share the file yourself.</span>
          </p>
          <Disclosure summary="Offline Approval Instructions" icon="terminal">
            <h3 className="c-h3">Command for the Security Approver</h3>
            <CopyBlock text={approveCommand(prepared)} label="Approval command" />
            <p className="c-note">
              Run it from the repository root on the machine that holds the approver key. The tool shows the same text, asks the approver to type APPROVE, and only then
              signs.
            </p>
            <h3 className="c-h3">The approver must verify independently</h3>
            <p className="c-note">
              The values above came from this page and one public network endpoint (checked at block {Number(prepared.checkedBlock).toLocaleString("en-US")}). Do not
              copy them without checking. Values can change before signing, so the tool reads them again and refuses to sign if the network disagrees.
            </p>
            <ol className="c-list c-list--num">
              {GUARDIAN_CHECKLIST.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
          </Disclosure>
        </Card>
      ) : null}
    </>
  );
}

function Review({
  prepared,
  expired,
  headRef,
  onEdit,
  onContinue,
}: {
  prepared: Prepared;
  expired: boolean;
  headRef: RefObject<HTMLSpanElement | null>;
  onEdit: () => void;
  onContinue: () => void;
}) {
  const passed = prepared.checks.filter((c) => c.ok).length;
  const p = prepared;
  const same = !!p.currentImplementation && p.currentImplementation.toLowerCase() === p.fields.implementation.toLowerCase();
  return (
    <Card title={<span ref={headRef} tabIndex={-1}>Review</span>} aside={<Badge tone="warn" icon="alert">Unsigned · not approved</Badge>}>
      <p className="c-reviewsum" aria-live="polite">
        <Icon name="shieldcheck" size={16} />
        <span>
          <strong>
            {passed} of {p.checks.length} network checks passed.
          </strong>{" "}
          The request matches the protected contract on the network. These checks do not show that the proposed software is safe.
        </span>
      </p>

      {same ? (
        <p className="c-callout" role="note">
          <Icon name="alert" size={14} />
          <span>
            <strong>Same software.</strong> This request would reinstall the currently installed software, not introduce a new version.
          </span>
        </p>
      ) : null}
      <Warnings items={p.warnings.filter((w) => !(same && w.startsWith("The new software is already installed")))} />
      {expired ? (
        <p className="c-alert" role="alert">
          <Icon name="alert" size={15} /> <span>This request has expired. Edit the request to choose a new expiry and check it again.</span>
        </p>
      ) : null}

      <Facts
        rows={[
          ["Protected contract", <span key="pc">Vault Contract · <Hash value={p.fields.proxy} shown={short(p.fields.proxy, 8, 6)} label="Vault Contract address" /></span>],
          [
            "Current software",
            p.currentImplementation ? <Hash key="b" value={p.currentImplementation} shown={short(p.currentImplementation, 10, 8)} label="current software address" /> : "Could not be read",
          ],
          ["Proposed software", <Hash key="c" value={p.fields.implementation} shown={short(p.fields.implementation, 10, 8)} label="proposed software address" />],
          ["Security Approver", "Key registered and trusted by the Security Lock"],
          ["Installation instructions", <span key="ii" className="c-wrap">{describeInstructions(p.calldata)}</span>],
          [
            "Approval expires",
            <span key="ex">
              <strong>{localText(p.fields.deadline)}</strong>
              <br />
              <span className="c-faint">{utcText(p.fields.deadline)}</span>
            </span>,
          ],
          ["What's changing", p.description === "" ? <span className="c-faint">Not given</span> : <span className="c-wrap">{p.description}</span>],
          ["Status", <Badge key="st" tone="warn">Unsigned · not approved</Badge>],
        ]}
      />

      <div className="c-stack">
        <Disclosure summary={`Network checks (${passed} of ${p.checks.length} passed)`} icon="shieldcheck">
          <ul className="c-checks">
            {p.checks.map((c) => (
              <CheckRow key={c.id} {...c} />
            ))}
          </ul>
          <p className="c-note">Checked at block {Number(p.checkedBlock).toLocaleString("en-US")} through one network endpoint.</p>
        </Disclosure>
        <Disclosure summary="Addresses, hashes and instructions" icon="terminal">
          <Facts
            rows={[
              ["Vault Contract (proxy)", <Hash key="a" value={p.fields.proxy} label="Vault Contract address" />],
              ["Security Lock", <Hash key="l" value={p.fields.lock} label="Security Lock address" />],
              ["Current software", p.currentImplementation ? <Hash key="b" value={p.currentImplementation} label="current software address" /> : "Could not be read"],
              ["Proposed software", <Hash key="c" value={p.fields.implementation} label="proposed software address" />],
              ["Proposed software code hash", <Hash key="d" value={p.fields.implementationCodehash} label="code hash" />],
              ["Instructions (hexadecimal)", p.calldata === "0x" ? <span className="c-mono">0x (none)</span> : <Hash key="h" value={p.calldata} shown={short(p.calldata, 18, 10)} label="installation instructions" />],
              ["Instructions hash", <Hash key="e" value={p.fields.calldataHash} label="instructions hash" />],
              ["Approval counter (nonce)", `${p.fields.nonce}: the number of updates this lock has executed`],
              ["Expiry (unix seconds)", p.fields.deadline.toString()],
              ["Approver address (guardian)", <Hash key="g" value={p.guardian} label="Security Approver address" />],
              ["Trusted key fingerprint", <Hash key="k" value={p.guardianKeyHash} label="trusted key fingerprint" />],
            ]}
          />
        </Disclosure>
        <Disclosure summary="Exact approval message" icon="terminal">
          <p className="c-note">
            This text is what the Security Approver signs. It was built here and compared with the message the Security Lock produces on the network:{" "}
            <strong>{p.messageBytes} bytes, identical byte for byte</strong>.
          </p>
          <CopyBlock text={p.text} label="Approval text" />
          <Facts
            rows={[
              ["Signed bytes", "prefix + text above"],
              ["Prefix", <code key="p" className="c-wrap">qorechain-msg-v1|qorechain-diana|</code>],
              ["Total length", `${p.messageBytes} bytes`],
              ["Algorithm", "ML-DSA-87 (post-quantum), 4,627-byte signature"],
            ]}
          />
          <CopyBlock text={p.messageHex} label="Message as hexadecimal" />
        </Disclosure>
      </div>

      <div className="c-actions">
        <button type="button" className="c-btn" onClick={onEdit}>
          <Icon name="prev" size={14} /> Edit Request
        </button>
        <button type="button" className="c-btn c-btn--primary" onClick={onContinue} disabled={expired}>
          Continue to Export <Icon name="next" size={14} />
        </button>
      </div>
    </Card>
  );
}
