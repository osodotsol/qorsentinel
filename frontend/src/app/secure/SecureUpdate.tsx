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
const V2 = evidence.stack.implementations.v2;
const TZ = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "local time";
  } catch {
    return "local time";
  }
})();
/** The exact expiry in both the viewer's local time and UTC. */
function expiryText(utcValue: string): { local: string; utc: string } | null {
  const sec = parseUtc(utcValue);
  if (sec === null) return null;
  const d = new Date(Number(sec) * 1000);
  return {
    local: `${d.toLocaleString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} (${TZ})`,
    utc: `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`,
  };
}
type Mode = "1" | "6" | "24" | "custom" | null;

function Flow({ step, exported }: { step: 0 | 1; exported: boolean }) {
  const items = [
    { n: "Prepare", d: "Describe the update" },
    { n: "Review", d: "Check the exact change" },
    { n: "Export", d: "Send it to the guardian" },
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

type Phase = "idle" | "checking" | "done";

export function SecureUpdate() {
  const uid = useId();
  const [impl, setImpl] = useState("");
  const [calldata, setCalldata] = useState("");
  const [description, setDescription] = useState("");
  const [expiry, setExpiry] = useState("");
  const [mode, setMode] = useState<Mode>(null);
  const [exported, setExported] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [phase, setPhase] = useState<Phase>("idle");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [createdAt, setCreatedAt] = useState<Date | null>(null);

  const reset = () => {
    // any edit invalidates an earlier check: nothing stale can be exported
    setOutcome(null);
    setPhase("idle");
    setExported(false);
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
    setDescription("Test example: reinstall the same V2 software (not a new version)");
    setErrors({});
    preset("1");
  };
  const exp = expiryText(expiry);
  const isExample = impl.trim().toLowerCase() === V2.toLowerCase();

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
    setExported(true);
  };

  return (
    <>
      <Flow step={prepared ? 1 : 0} exported={exported} />

      <Card title="Step 1 · Prepare the request" aside={<Badge tone="neutral">Vault Contract only · testnet</Badge>}>
        <p className="c-plain">
          Describe the update you want. This page checks it against the network and prepares the exact text the guardian must approve. It{" "}
          <strong>cannot sign, approve, submit or send anything</strong>.
        </p>
        <p className="c-note c-note--guardian">
          <strong>Guardian</strong> means the independent security approver: a separate holder of a post-quantum key who must approve every update before the
          lock will install it. The development team cannot approve its own update.
        </p>
        <Facts
          rows={[
            ["Protected vault (proxy)", <Hash key="p" value={target.proxy} shown={short(target.proxy, 10, 8)} label="proxy address" />],
            ["Lock that checks approvals", <Hash key="l" value={target.lock} shown={short(target.lock, 10, 8)} label="lock address" />],
          ]}
        />
        <div className="c-actions c-actions--example">
          <button type="button" className="c-btn" onClick={loadExample}>
            <Icon name="replay" size={14} /> Load test example
          </button>
          <span className="c-faint c-actions__note">Fills in the form. It does not check, sign or export anything.</span>
        </div>
        {isExample ? (
          <p className="c-callout" role="note">
            <Icon name="alert" size={14} />
            <span>
              <strong>This is a same-code reinstall, not a new software version.</strong> The vault already runs this version 2 software, so the request
              would approve installing identical code again. Use it to try the workflow end to end.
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
          <Field
            id={`${uid}-impl`}
            label="New software address"
            hint="The address of the new version of the contract, already deployed on Diana testnet."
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
          <Disclosure summary="Where do I get this address?">
            <p className="c-note">
              Your developer deploys the new version first and gives you its address (it appears in their deployment output and in the block explorer). This
              page cannot deploy software. It checks that code really exists at the address you enter, and the guardian must confirm it is the code they
              reviewed.
            </p>
          </Disclosure>
          <Field
            id={`${uid}-desc`}
            label="Description (optional)"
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
            {exp ? (
              <dl className="c-exp" aria-live="polite">
                <div>
                  <dt>Your local time</dt>
                  <dd>{exp.local}</dd>
                </div>
                <div>
                  <dt>UTC (what is signed)</dt>
                  <dd>{exp.utc}</dd>
                </div>
              </dl>
            ) : null}
            <p id={`${uid}-exp-hint`} className="c-field__hint">
              After this time the lock refuses the approval. Shorter is safer; at most 7 days. A preset fixes the exact time when you click it.
            </p>
            {errors.deadline ? (
              <p id={`${uid}-exp-err`} className="c-field__err" role="alert">
                <Icon name="alert" size={13} /> {errors.deadline === "Set an explicit expiry time." ? "Choose when the approval expires." : errors.deadline}
              </p>
            ) : null}
          </fieldset>
          <Disclosure summary="Advanced settings: upgrade instructions" icon="terminal" key={`adv-${errors.calldata ? "e" : "n"}`} defaultOpen={calldata !== "" || !!errors.calldata}>
            <Field
              id={`${uid}-data`}
              label="Upgrade instructions (hexadecimal, optional)"
              hint="A setup call to run during the update, as hex starting with 0x. Leave empty for none, which is right for most updates. The guardian approves these exact bytes, and they are shown again in the review."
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
              <Icon name={phase === "checking" ? "refresh" : "shieldcheck"} size={14} /> {phase === "checking" ? "Checking the network…" : "Check and review"}
            </button>
            <span className="c-faint c-actions__note">Read-only network checks. Nothing is sent, signed or exported.</span>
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
          <Card title="Step 2 · Review the exact update" aside={<Badge tone="warn" icon="alert">Unsigned · not approved</Badge>}>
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
                [
                  "Instructions (hexadecimal)",
                  prepared.calldata === "0x" ? <span className="c-mono">0x (none)</span> : <Hash key="h" value={prepared.calldata} shown={short(prepared.calldata, 18, 10)} label="upgrade instructions" />,
                ],
                ["Instructions hash", <Hash key="e" value={prepared.fields.calldataHash} shown={short(prepared.fields.calldataHash, 12, 8)} label="instructions hash" />],
                ["Approval counter (nonce)", `${prepared.fields.nonce}: the number of updates this lock has executed`],
                ["Expires (UTC)", new Date(Number(prepared.fields.deadline) * 1000).toISOString().replace(".000Z", "Z")],
                ["Expires (your local time)", `${new Date(Number(prepared.fields.deadline) * 1000).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })} (${TZ})`],
                ["Description (not signed)", prepared.description === "" ? <span className="c-faint">none</span> : <span className="c-wrap">{prepared.description}</span>],
              ]}
            />
            <p className="c-note">
              Checked at block {Number(prepared.checkedBlock).toLocaleString("en-US")} by one network endpoint. Values can change before the guardian signs, so the guardian&rsquo;s tool reads them again.
            </p>
          </Card>

          <Card title="Step 2 · The message to approve" aside={<Badge tone="ok" icon="check">Matches the lock&rsquo;s own message</Badge>}>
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

          <Card title="Step 3 · Export the request" aside={<Badge tone="warn" icon="alert">Request only, not an approval</Badge>}>
            <p className="c-plain">
              Nothing is exported until you choose to. The file is a <strong>request</strong>: it carries no signature, and the lock will not accept it.
            </p>
            <div className="c-actions">
              <button type="button" className="c-btn c-btn--primary" onClick={download}>
                <Icon name="download" size={14} /> Download request (.json)
              </button>
              {exported ? <Badge tone="neutral" icon="check">Downloaded</Badge> : null}
            </div>
            <h3 className="c-h3">What happens next</h3>
            <ol className="c-list c-list--num">
              <li>Send the downloaded file and the command below to the guardian.</li>
              <li>
                The guardian checks the items listed further down on their own, then signs <strong>offline</strong> with their own key. This console never
                holds a key.
              </li>
              <li>
                The signed approval must then be submitted to the lock by someone with network access. Importing a signed approval and submitting it are{" "}
                <strong>not part of this console yet</strong>; the approval only takes effect once it is submitted and accepted on the network.
              </li>
            </ol>
            <h3 className="c-h3">Command for the guardian</h3>
            <CopyBlock text={command} label="Approval command" />
            <p className="c-note">Run it from the repository root on the machine that holds the guardian key. The tool shows the same text, asks the guardian to type APPROVE, and only then signs.</p>
            <h3 className="c-h3">The guardian must verify independently</h3>
            <p className="c-note">
              The values above came from this page and one public network endpoint. Do not copy them without checking. The tool refuses to sign if the chain disagrees with them.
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
