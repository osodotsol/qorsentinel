import { useId, useMemo, useState, type ChangeEvent, type ReactNode } from "react";
import { Badge, Card, Check as CheckMark, CopyBlock, Disclosure, Facts, Hash } from "../kit";
import { Icon } from "../icons";
import { evidence, short } from "../../data/evidence";
import { browserReader } from "./reader";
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
} from "./prepare";

const target = evidence.stack;
const utcInput = (ms: number) => new Date(ms).toISOString().slice(0, 16); // YYYY-MM-DDTHH:mm
const parseUtc = (v: string): bigint | null => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const t = Date.parse(`${v}:00Z`);
  return Number.isNaN(t) ? null : BigInt(Math.floor(t / 1000));
};
const nowSec = () => BigInt(Math.floor(Date.now() / 1000));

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

type Phase = "idle" | "checking" | "done";

export function SecureUpdate() {
  const uid = useId();
  const [impl, setImpl] = useState("");
  const [calldata, setCalldata] = useState("");
  const [description, setDescription] = useState("");
  const [expiry, setExpiry] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [phase, setPhase] = useState<Phase>("idle");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [createdAt, setCreatedAt] = useState<Date | null>(null);

  const reset = () => {
    // any edit invalidates an earlier check: nothing stale can be exported
    setOutcome(null);
    setPhase("idle");
  };
  const on = (set: (v: string) => void) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    set(e.target.value);
    reset();
  };
  const preset = (hours: number) => {
    setExpiry(utcInput(Date.now() + hours * 3_600_000));
    reset();
  };

  const run = async () => {
    const v = validateInputs({ implementation: impl, calldata, description, deadline: parseUtc(expiry) }, nowSec());
    if (!v.ok) {
      setErrors(v.errors);
      reset();
      return;
    }
    setErrors({});
    setPhase("checking");
    setOutcome(null);
    const out = await prepareRequest(browserReader(), target, v.value);
    setOutcome(out);
    setCreatedAt(new Date());
    setPhase("done");
  };

  const prepared = outcome?.ok ? outcome.prepared : null;
  const file = useMemo(() => (prepared && createdAt ? buildRequestFile(prepared, createdAt) : null), [prepared, createdAt]);
  const command = prepared ? approveCommand(prepared) : "";

  const download = () => {
    if (!file) return;
    const blob = new Blob([JSON.stringify(file, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qorsentinel-upgrade-request-nonce${file.nonce}-${file.implementation.slice(2, 10).toLowerCase()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Card title="Prepare an update request" aside={<Badge tone="neutral">Demo Vault only · testnet</Badge>}>
        <p className="c-plain">
          Describe the update you want. This page checks it against the network and prepares the exact text the guardian must approve. It{" "}
          <strong>cannot sign or send anything</strong>: the guardian signs offline with their own key.
        </p>
        <Facts
          rows={[
            ["Protected vault (proxy)", <Hash key="p" value={target.proxy} shown={short(target.proxy, 10, 8)} label="proxy address" />],
            ["Lock that approves updates", <Hash key="l" value={target.lock} shown={short(target.lock, 10, 8)} label="lock address" />],
          ]}
        />
        <form
          className="c-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <Field
            id={`${uid}-impl`}
            label="1. New software address"
            hint="The deployed contract that will replace the vault's current software."
            error={errors.implementation}
          >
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
          <Field
            id={`${uid}-data`}
            label="Upgrade instructions (optional)"
            hint="A setup call to run during the update, as hex starting with 0x. Leave empty for none. The guardian approves these exact bytes."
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
          <Field
            id={`${uid}-desc`}
            label="2. Description (optional)"
            hint={`A note for people. It is not signed and has no effect on the approval. Up to ${MAX_DESCRIPTION_CHARS} characters.`}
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
          <Field
            id={`${uid}-exp`}
            label="3. Approval expires at (UTC)"
            hint="After this time the lock refuses the approval. Short is safer; at most 7 days. Time is UTC, not your local time."
            error={errors.deadline}
          >
            <div className="c-inline">
              <input
                id={`${uid}-exp`}
                type="datetime-local"
                className="c-input"
                value={expiry}
                onChange={on(setExpiry)}
                aria-describedby={`${uid}-exp-hint${errors.deadline ? ` ${uid}-exp-err` : ""}`}
                aria-invalid={!!errors.deadline}
              />
              {[1, 6, 24].map((h) => (
                <button key={h} type="button" className="c-btn c-btn--sm" onClick={() => preset(h)}>
                  In {h} h
                </button>
              ))}
            </div>
          </Field>
          <div className="c-actions">
            <button type="submit" className="c-btn c-btn--primary" disabled={phase === "checking"}>
              <Icon name={phase === "checking" ? "refresh" : "shieldcheck"} size={14} /> {phase === "checking" ? "Checking the network…" : "4. Check and review"}
            </button>
            <span className="c-faint c-actions__note">Read-only network checks. Nothing is sent.</span>
          </div>
        </form>
      </Card>

      {phase === "done" && outcome ? (
        <Card
          title="Network checks"
          aside={outcome.ok ? <Badge tone="ok" icon="check">All checks passed</Badge> : <Badge tone="bad" icon="x">Stopped: nothing produced</Badge>}
        >
          <div aria-live="polite">
            {!outcome.ok ? (
              <p className="c-alert">
                <Icon name="alert" size={15} /> The request was <strong>not</strong> prepared, because a check failed or could not be completed. {outcome.error}
              </p>
            ) : null}
            <ul className="c-checks">
              {outcome.ok ? outcome.prepared.checks.map((c) => <CheckRow key={c.id} {...c} />) : outcome.checks.map((c) => <CheckRow key={c.id} {...c} />)}
            </ul>
            {outcome.ok && outcome.prepared.warnings.length > 0 ? (
              <ul className="c-warns">
                {outcome.prepared.warnings.map((w) => (
                  <li key={w}>
                    <Icon name="alert" size={13} /> {w}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </Card>
      ) : null}

      {prepared && file ? (
        <>
          <Card title="5. Review the exact update" aside={<Badge tone="warn" icon="alert">Unsigned · not approved</Badge>}>
            <p className="c-plain">Nothing below has been approved. This is what the guardian is being asked to approve.</p>
            <Facts
              rows={[
                ["Vault being updated", <Hash key="a" value={prepared.fields.proxy} shown={short(prepared.fields.proxy, 10, 8)} label="proxy address" />],
                [
                  "Current software",
                  prepared.currentImplementation ? <Hash key="b" value={prepared.currentImplementation} shown={short(prepared.currentImplementation, 10, 8)} label="current implementation" /> : "Could not be read",
                ],
                ["New software", <Hash key="c" value={prepared.fields.implementation} shown={short(prepared.fields.implementation, 10, 8)} label="new implementation" />],
                ["New software code hash", <Hash key="d" value={prepared.fields.implementationCodehash} shown={short(prepared.fields.implementationCodehash, 12, 8)} label="code hash" />],
                ["Upgrade instructions", describeInstructions(prepared.calldata)],
                ["Instructions hash", <Hash key="e" value={prepared.fields.calldataHash} shown={short(prepared.fields.calldataHash, 12, 8)} label="instructions hash" />],
                ["Approval counter (nonce)", `${prepared.fields.nonce} — the number of updates this lock has executed`],
                ["Expires (UTC)", new Date(Number(prepared.fields.deadline) * 1000).toISOString().replace(".000Z", "Z")],
                ["Description (not signed)", prepared.description === "" ? <span className="c-faint">none</span> : <span className="c-wrap">{prepared.description}</span>],
              ]}
            />
            <p className="c-note">
              Checked at block {Number(prepared.checkedBlock).toLocaleString("en-US")} by one network endpoint. Values can change before the guardian signs, so the guardian&rsquo;s tool reads them again.
            </p>
          </Card>

          <Card title="6. The message to approve" aside={<Badge tone="ok" icon="check">Matches the lock&rsquo;s own message</Badge>}>
            <p className="c-plain">
              This text is what gets signed. It was built here and compared with the message the lock itself produces on the network:{" "}
              <strong>{prepared.messageBytes} bytes, identical byte for byte</strong>.
            </p>
            <CopyBlock text={prepared.text} label="Approval text" />
            <Disclosure summary="Technical details: exact bytes" icon="terminal">
              <Facts
                rows={[
                  ["Signed bytes", "prefix + text above"],
                  ["Prefix", <code key="p" className="c-wrap">qorechain-msg-v1|qorechain-diana|</code>],
                  ["Total length", `${prepared.messageBytes} bytes`],
                  ["Algorithm", "ML-DSA-87 (post-quantum), 4,627-byte signature"],
                ]}
              />
              <CopyBlock text={prepared.messageHex} label="Message as hexadecimal" />
            </Disclosure>
          </Card>

          <Card title="7. Export the request" aside={<Badge tone="warn" icon="alert">Request only, not an approval</Badge>}>
            <p className="c-plain">
              Send the file and command to the guardian. They sign <strong>offline</strong> with their own key; this console never holds a key and cannot import or submit a signed approval.
            </p>
            <div className="c-actions">
              <button type="button" className="c-btn c-btn--primary" onClick={download}>
                <Icon name="download" size={14} /> Download request (.json)
              </button>
            </div>
            <h3 className="c-h3">Command for the guardian</h3>
            <CopyBlock text={command} label="Approval command" />
            <p className="c-note">Run from the repository root on the machine that holds the guardian key. The tool asks the guardian to type APPROVE and signs only after showing the same text.</p>
            <h3 className="c-h3">The guardian must verify independently</h3>
            <p className="c-note">
              The values above came from this page and a public network endpoint. Do not copy them without checking. The tool refuses to sign if the chain disagrees with them.
            </p>
            <ol className="c-list c-list--num">
              {GUARDIAN_CHECKLIST.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
          </Card>
        </>
      ) : null}
    </>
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
