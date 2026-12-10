/** The case's Signing tab: the signature requests (stage 4 to 5) and filing with USCIS (5 to 6). */
import { Check, FileSignature, PenLine, Send } from "lucide-react";
import { type FormEvent, useState } from "react";

import { type Case, type Envelope, STAGE_ORDER, type State, userById } from "../data";
import {
  blankFiling,
  canFile,
  canRecordSignature,
  canSignOwn,
  envelopesOf,
  FILING_METHODS,
  type FilingInput,
  filingProblems,
  SIGNER_LABEL,
} from "../filing";
import { personName } from "../rules";
import { useStore } from "../store";
import { Badge, day, dayTime, Facts } from "../ui";

export default function CaseFiling({ c, state }: { c: Case; state: State }) {
  const envelopes = envelopesOf(c, state);
  const at = STAGE_ORDER.indexOf(c.stage);
  if (envelopes.length === 0 && at < STAGE_ORDER.indexOf("sent_for_signing")) {
    return (
      <section className="card">
        <h2>Signing</h2>
        <p className="empty-line">Signature requests go out when the attorney approves the I-129 draft.</p>
      </section>
    );
  }
  return (
    <div className="filing">
      <Signatures c={c} envelopes={envelopes} />
      {(c.stage === "signed" || c.filed_on) && <Filing c={c} />}
    </div>
  );
}

// ---------------------------------------------------------------- signatures

function Signatures({ c, envelopes }: { c: Case; envelopes: Envelope[] }) {
  const signed = envelopes.filter((e) => e.status === "signed").length;
  return (
    <section className="card">
      <div className="card-head">
        <h2>
          <FileSignature size={17} /> Signatures
        </h2>
        <span className="muted">
          {signed} of {envelopes.length} signed
          {c.stage === "sent_for_signing" && signed < envelopes.length && " · the case moves to Signed when all are in"}
        </span>
      </div>
      {envelopes.length === 0 ? (
        <p className="empty-line">No signature requests on this case{c.source === "import" ? ": it was imported after filing" : ""}.</p>
      ) : (
        <ul className="sign-list">
          {envelopes.map((env) => (
            <SignRow key={env.envelope_id} c={c} env={env} />
          ))}
        </ul>
      )}
      {c.side_state === "on_hold" && <p className="muted small">On hold: signing is paused.</p>}
    </section>
  );
}

export function SignRow({ c, env }: { c: Case; env: Envelope }) {
  const { me, sign } = useStore();
  const [mode, setMode] = useState<"" | "sign" | "record">("");
  const [text, setText] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [tried, setTried] = useState(false);
  const signer = userById(env.signer_user_id);
  const own = canSignOwn(c, env, me);
  const record = canRecordSignature(c, env, me);
  const nameMatches = text.trim().toLowerCase() === (signer?.name ?? "").toLowerCase();
  const problem = mode === "sign" ? (!nameMatches ? `Type your full name, ${signer?.name}, to sign.` : !agreed ? "Tick the box to sign." : "") : !text.trim() ? "Say how the signed copy came in." : "";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (problem) return;
    if (sign(c.case_id, env.envelope_id, mode === "sign" ? signer?.name ?? text : text)) setMode("");
  };

  return (
    <li>
      <div className="sign-row">
        <span>
          <b>{signer?.name ?? "—"}</b> <small className="muted">· {SIGNER_LABEL[env.signer_role] ?? env.signer_role}</small>
          <small className="muted block">{env.documents} · sent {day(env.sent_at)}</small>
          {env.status === "signed" && (
            <small className="muted block">
              {env.signed_via === "recorded" ? `Signed copy recorded by ${personName(env.recorded_by ?? "")}: ${env.signature}` : env.signature ? `Signed as "${env.signature}"` : "Signed"} ·{" "}
              {dayTime(env.signed_at)}
            </small>
          )}
        </span>
        <Badge tone={env.status === "signed" ? "green" : "blue"}>{env.status === "signed" ? "Signed" : "Waiting"}</Badge>
        {mode === "" && env.status === "sent" && (own || record) && (
          <span className="row">
            {own && (
              <button className="button small" onClick={() => setMode("sign")}>
                <PenLine size={14} /> Sign
              </button>
            )}
            {record && (
              <button className="button secondary small" onClick={() => setMode("record")}>
                Record a signed copy
              </button>
            )}
          </span>
        )}
      </div>
      {mode !== "" && (
        <form className="override-form" onSubmit={submit} noValidate>
          {mode === "sign" ? (
            <>
              <label htmlFor={`sig-${env.envelope_id}`}>Type your full name to sign: {env.documents}</label>
              <input id={`sig-${env.envelope_id}`} autoFocus value={text} onChange={(ev) => setText(ev.target.value)} placeholder={signer?.name} aria-invalid={tried && !!problem ? true : undefined} />
              <label className="check">
                <input type="checkbox" checked={agreed} onChange={(ev) => setAgreed(ev.target.checked)} /> I have read the documents and sign them electronically.
              </label>
            </>
          ) : (
            <>
              <label htmlFor={`sig-${env.envelope_id}`}>How did the signed copy come in?</label>
              <input id={`sig-${env.envelope_id}`} autoFocus value={text} onChange={(ev) => setText(ev.target.value)} placeholder="e.g. Signed PDF by email on 12/08" aria-invalid={tried && !!problem ? true : undefined} />
            </>
          )}
          {tried && problem && <small className="field-error">{problem}</small>}
          <span className="row">
            <button type="button" className="button secondary small" onClick={() => setMode("")}>
              Cancel
            </button>
            <button type="submit" className="button small">
              <Check size={14} /> {mode === "sign" ? "Sign" : "Record as signed"}
            </button>
          </span>
        </form>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- filing

function Filing({ c }: { c: Case }) {
  const { me, file } = useStore();
  const [f, setF] = useState<FilingInput>(() => blankFiling(c));
  const [open, setOpen] = useState(false);
  const [tried, setTried] = useState(false);
  const issues = filingProblems(c, f);
  const set = <K extends keyof FilingInput>(key: K, value: FilingInput[K]) => setF((x) => ({ ...x, [key]: value }));

  if (c.filed_on) {
    return (
      <section className="card">
        <h2>
          <Send size={17} /> Filed with USCIS
        </h2>
        <Facts
          rows={[
            ["Filed on", day(c.filed_on)],
            ["How", c.filing_method || (c.source === "import" ? "Before it came to this app" : "—")],
            ["Tracking or confirmation", c.filing_ref || "—"],
            ["By", c.filed_by ? personName(c.filed_by) : "—"],
            ["Processing", c.premium_processing ? "Premium" : "Regular"],
          ]}
        />
        <p className="fine">The receipt notice and status checks are on the USCIS tab.</p>
      </section>
    );
  }

  const allowed = canFile(c, me);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(issues).length) return;
    file(c.case_id, f);
  };
  const err = (key: keyof FilingInput) => tried && issues[key] && <small className="field-error" id={`file-${key}-error`}>{issues[key]}</small>;

  return (
    <section className="card">
      <h2>
        <Send size={17} /> File with USCIS
      </h2>
      <p className="muted small">
        All signatures are in. File the petition (I-129, G-28 and the supporting documents) and record it here. The case then waits for the receipt notice.
      </p>
      {!allowed && <p className="fine">The case's paralegal ({personName(c.paralegal_id)}) or the firm admin records the filing.</p>}
      {allowed && !open && (
        <button className="button" onClick={() => setOpen(true)}>
          <Send size={15} /> Record the filing
        </button>
      )}
      {allowed && open && (
        <form className="uscis-form" onSubmit={submit} noValidate aria-label="Record the filing">
          <div className="fields">
            <div className="field">
              <label htmlFor="file-filed_on">Filed on</label>
              <input
                id="file-filed_on"
                type="date"
                autoFocus
                value={f.filed_on}
                onChange={(ev) => set("filed_on", ev.target.value)}
                aria-invalid={tried && !!issues.filed_on ? true : undefined}
                aria-describedby={tried && issues.filed_on ? "file-filed_on-error" : undefined}
              />
              {err("filed_on")}
            </div>
            <div className="field">
              <label htmlFor="file-method">How</label>
              <select id="file-method" value={f.method} onChange={(ev) => set("method", ev.target.value)}>
                {FILING_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              {err("method")}
            </div>
            <div className="field">
              <label htmlFor="file-ref">Tracking or confirmation number (optional)</label>
              <input id="file-ref" value={f.ref} onChange={(ev) => set("ref", ev.target.value)} />
            </div>
            <div className="field">
              <span className="label-like">Processing</span>
              <label className="check">
                <input type="checkbox" checked={f.premium} onChange={(ev) => set("premium", ev.target.checked)} /> Premium processing (I-907 filed with it)
              </label>
            </div>
            <div className="field wide">
              <label htmlFor="file-note">Note (optional)</label>
              <input id="file-note" value={f.note} onChange={(ev) => set("note", ev.target.value)} />
            </div>
          </div>
          {tried && Object.keys(issues).length > 0 && <p className="form-problems" role="alert">Correct the highlighted fields to record the filing.</p>}
          <div className="row">
            <button type="button" className="button secondary small" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="button small">
              Record as filed
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
