/** The case's USCIS tab: the portal check (there's no USCIS API), the filing facts, status history and any RFE. */
import { Check, ClipboardCheck, Copy, ExternalLink, FileText, Plus, RefreshCw, Send, X } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { type Case, type Rfe, STAGE_ORDER, type State, TODAY, userById } from "../data";
import { canSendRfe, canWorkOnRfe, midSentence, RFE_SEND_METHODS, type RfeSent, rfeSentProblems } from "../filing";
import { canLogUscis, checkDue, daysFromToday, lastStatusCheck, personName } from "../rules";
import { useStore } from "../store";
import { Badge, day, dueText, Facts, relative } from "../ui";
import { blankUpdate, problems, statusesFor, USCIS_PORTAL_URL, USCIS_STATUSES, type UscisStatus, type UscisUpdate } from "../uscis";

export default function CaseUscis({ c, state }: { c: Case; state: State }) {
  const [saved, setSaved] = useState("");
  const confirmation = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (c.stage === "decision" && saved) confirmation.current?.focus();
  }, [c.stage, saved]);
  const events = state.uscis.filter((x) => x.case_id === c.case_id);
  const rfes = state.rfes.filter((r) => r.case_id === c.case_id);
  const filed = STAGE_ORDER.indexOf(c.stage) >= STAGE_ORDER.indexOf("submitted_to_uscis");
  if (!filed && events.length === 0) {
    return (
      <section className="card">
        <h2>USCIS</h2>
        <p className="empty-line">Not filed yet. The receipt number, status checks and any RFE show here once the petition is filed.</p>
      </section>
    );
  }
  return (
    <div className="uscis">
      {c.stage !== "decision" && <PortalCheck c={c} state={state} onFeedback={setSaved} />}
      <p className="uscis-feedback" role="status" tabIndex={-1} ref={confirmation}>{saved}</p>
      <section className="card">
        <h2>Filing</h2>
        <Facts
          rows={[
            ["Receipt number", c.receipt_number || "Waiting for the receipt notice"],
            ["Received by USCIS", day(c.receipt_date)],
            ["Processing", c.premium_processing ? "Premium (15 business days)" : "Regular"],
            ["Decision", c.decision ? `${c.decision === "approved" ? "Approved" : "Denied"} on ${day(c.decision_date)}` : "Not yet"],
            ["Valid", c.valid_from ? `${day(c.valid_from)} to ${day(c.valid_to)}` : "—"],
          ]}
        />
        <p className="fine">Receipt numbers starting TST are made up for the sample.</p>
      </section>
      <StatusHistory c={c} state={state} />
      {rfes.map((r) => (
        <RfeCard key={r.rfe_id} c={c} rfe={r} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- the portal check

function PortalCheck({ c, state, onFeedback }: { c: Case; state: State; onFeedback: (message: string) => void }) {
  const { me, logUscis } = useStore();
  const [form, setForm] = useState<UscisUpdate | null>(null);
  const [copyFeedback, setCopyFeedback] = useState("");
  const formButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const due = checkDue(c, state);
  const last = lastStatusCheck(c, state);
  const canLog = canLogUscis(c, me);
  const checkedToday = last?.checked_on === TODAY && last.result === "no_change" && last.by === me.user_id;

  useEffect(() => {
    if (form || !restoreFocus.current) return;
    restoreFocus.current = false;
    formButton.current?.focus();
  }, [form]);

  const closeForm = () => {
    restoreFocus.current = true;
    setForm(null);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(c.receipt_number);
      setCopyFeedback("Receipt number copied.");
    } catch {
      setCopyFeedback("Clipboard unavailable. Select and copy the receipt number manually.");
    }
  };
  const noChange = () => {
    if (checkedToday) return;
    if (logUscis(c.case_id, blankUpdate("no_change"))) {
      onFeedback(c.receipt_number ? "Logged today's check: no change." : "Logged today's check: no receipt yet.");
    }
  };
  const open = (status: UscisUpdate["status"]) => {
    onFeedback("");
    setForm(blankUpdate(status));
  };

  return (
    <section className="card portal-check">
      <div className="card-head">
        <h2>
          <ClipboardCheck size={17} /> USCIS status check
        </h2>
        {due && (
          <span className={`deadline ${due.due ? "red" : "grey"}`} title={due.why}>
            {dueText(due.daysLeft, due.dueOn)}
            <small> ({due.why.toLowerCase()})</small>
          </span>
        )}
      </div>
      <p className="muted small">There's no USCIS API: look the receipt number up on the USCIS portal and log what it shows.</p>

      <div className="portal-row">
        {c.receipt_number ? (
          <>
            <span className="receipt">{c.receipt_number}</span>
            <button className="button secondary small" onClick={copy} aria-label="Copy receipt number">
              {copyFeedback === "Receipt number copied." ? <Check size={14} /> : <Copy size={14} />} Copy
            </button>
            <a className="button secondary small" href={USCIS_PORTAL_URL} target="_blank" rel="noreferrer">
              <ExternalLink size={14} /> Open USCIS case status
            </a>
          </>
        ) : (
          <span className="muted">No receipt number yet. When the receipt notice (I-797C) arrives, log it as "Case received".</span>
        )}
      </div>
      <p className="copy-feedback" role="status">{copyFeedback}</p>

      <p className="last-check">
        {last ? (
          <>
            Last checked <b>{relative(daysFromToday(last.checked_on))}</b> ({day(last.checked_on)}) by {personName(last.by)}
            {" · "}
            {last.result === "no_change" ? "no change" : USCIS_STATUSES[last.result as UscisStatus]?.label ?? last.result}
            {last.note && <span className="muted"> · {last.note}</span>}
          </>
        ) : (
          <>{c.source === "import" ? `Not checked here yet. Imported on ${day(c.opened_on)}: check it now to start the log.` : `Not checked yet since filing on ${day(c.stage_entered_on)}.`}</>
        )}
      </p>
      {c.side_state === "rfe_received" && (
        <p className="muted small">Reminders are paused while the RFE is open: the attorney is answering it. Log "Response to RFE received" once the portal shows it.</p>
      )}
      {c.side_state === "on_hold" && <p className="muted small">Reminders are paused while the case is on hold.</p>}

      {canLog && !form && (
        <div className="row">
          <button className="button secondary" aria-disabled={checkedToday} onClick={noChange}>
            <RefreshCw size={15} /> {checkedToday ? "Check logged today" : c.receipt_number ? "Checked, no change" : "Checked, no receipt yet"}
          </button>
          <button className="button" ref={formButton} onClick={() => open(c.receipt_number ? statusesFor(c, state)[0] : "case_received")}>
            {c.receipt_number ? "Log a status update" : "Log the receipt notice"}
          </button>
        </div>
      )}
      {!canLog && <p className="fine">Status is logged by the case's paralegal ({personName(c.paralegal_id)}) or the firm admin.</p>}

      {canLog && form && (
        <UpdateForm
          c={c}
          state={state}
          initial={form}
          onCancel={closeForm}
          onSave={(u) => {
            if (!logUscis(c.case_id, u)) return false;
            closeForm();
            onFeedback(savedMessage(c, u));
            return true;
          }}
        />
      )}
    </section>
  );
}

function savedMessage(c: Case, u: UscisUpdate): string {
  if (u.status === "no_change") return "Logged the check: no change.";
  const label = USCIS_STATUSES[u.status].label;
  if (u.status === "approved" || u.status === "denied") return `Logged "${label}". The case moved to Decision.`;
  if (u.status === "rfe_issued") return `Logged the RFE. It's now waiting on the attorney, due ${day(u.rfe_due)}.`;
  if (c.stage === "submitted_to_uscis") return `Logged "${label}". The case moved to USCIS processing.`;
  return `Logged "${label}".`;
}

// ---------------------------------------------------------------- the update form

function UpdateForm({
  c,
  state,
  initial,
  onCancel,
  onSave,
}: {
  c: Case;
  state: State;
  initial: UscisUpdate;
  onCancel: () => void;
  onSave: (u: UscisUpdate) => boolean;
}) {
  const [u, setU] = useState<UscisUpdate>(initial);
  const [tried, setTried] = useState(false);
  const [saveError, setSaveError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const errorSummary = useRef<HTMLDivElement>(null);
  const submitted = useRef(false);
  const set = <K extends keyof UscisUpdate>(key: K, value: UscisUpdate[K]) => setU((x) => ({ ...x, [key]: value }));
  const options = statusesFor(c, state);
  const issues = problems(u);
  const isStatus = u.status !== "no_change";
  const entries = Object.entries(issues);
  const field = (name: keyof UscisUpdate) => ({
    id: `uscis-${name}`,
    "aria-invalid": tried && !!issues[name] ? true : undefined,
    "aria-describedby": tried && issues[name] ? `uscis-${name}-error` : undefined,
  });
  const error = (name: keyof UscisUpdate) =>
    tried && issues[name] && <small className="field-error" id={`uscis-${name}-error`}>{issues[name]}</small>;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (submitted.current) return;
    setTried(true);
    if (entries.length > 0) {
      form.current?.querySelector<HTMLElement>(`#uscis-${entries[0][0]}`)?.focus();
      return;
    }
    submitted.current = true;
    if (!onSave(u)) {
      submitted.current = false;
      setSaveError("The case changed while you were editing. Reopen the form to choose an available status.");
      errorSummary.current?.focus();
    }
  };

  return (
    <form className="uscis-form" ref={form} onSubmit={submit} aria-label="Log USCIS status" noValidate>
      <div className="fields">
        <div className="field">
          <label htmlFor="uscis-checked_on">Checked the portal on</label>
          <input {...field("checked_on")} required autoFocus type="date" value={u.checked_on} max={TODAY} onChange={(ev) => set("checked_on", ev.target.value)} />
          {error("checked_on")}
        </div>
        <div className="field">
          <label htmlFor="uscis-status">What the portal shows</label>
          <select id="uscis-status" value={u.status} aria-describedby="uscis-status-help" onChange={(ev) => {
            const status = ev.target.value as UscisUpdate["status"];
            setU((current) => ({ ...current, status, notice_file: status === "no_change" ? "" : current.notice_file }));
          }}>
            {options.map((s) => (
              <option key={s} value={s}>
                {USCIS_STATUSES[s].label}
              </option>
            ))}
            {c.receipt_number && <option value="no_change">No change</option>}
          </select>
          <small className="muted" id="uscis-status-help">{isStatus ? USCIS_STATUSES[u.status as UscisStatus]?.hint : "Records the check only"}</small>
        </div>
        {isStatus && (
          <div className="field">
            <label htmlFor="uscis-status_date">Status date on the portal</label>
            <input {...field("status_date")} required type="date" value={u.status_date} max={u.checked_on || TODAY} onChange={(ev) => set("status_date", ev.target.value)} />
            {error("status_date")}
          </div>
        )}
        {u.status === "case_received" && (
          <div className="field">
            <label htmlFor="uscis-receipt_number">Receipt number</label>
            <input {...field("receipt_number")} required value={u.receipt_number} onChange={(ev) => set("receipt_number", ev.target.value)} placeholder="e.g. EAC2690012345" />
            {error("receipt_number")}
          </div>
        )}
        {u.status === "rfe_issued" && (
          <>
            <div className="field">
              <label htmlFor="uscis-rfe_topic">What the RFE is about</label>
              <input {...field("rfe_topic")} required value={u.rfe_topic} onChange={(ev) => set("rfe_topic", ev.target.value)} placeholder="e.g. Specialty occupation" />
              {error("rfe_topic")}
            </div>
            <div className="field">
              <label htmlFor="uscis-rfe_due">Response due</label>
              <input {...field("rfe_due")} required type="date" value={u.rfe_due} min={u.status_date} onChange={(ev) => set("rfe_due", ev.target.value)} />
              {error("rfe_due")}
            </div>
            <div className="field wide">
              <label htmlFor="uscis-rfe-issues">What USCIS asked (optional)</label>
              <textarea id="uscis-rfe-issues" rows={2} value={u.rfe_issues} onChange={(ev) => set("rfe_issues", ev.target.value)} />
            </div>
          </>
        )}
        {u.status === "approved" && (
          <>
            <div className="field">
              <label htmlFor="uscis-valid_from">Valid from</label>
              <input {...field("valid_from")} required type="date" value={u.valid_from} onChange={(ev) => set("valid_from", ev.target.value)} />
              {error("valid_from")}
            </div>
            <div className="field">
              <label htmlFor="uscis-valid_to">Valid to</label>
              <input {...field("valid_to")} required type="date" value={u.valid_to} min={u.valid_from} onChange={(ev) => set("valid_to", ev.target.value)} />
              {error("valid_to")}
            </div>
          </>
        )}
        {isStatus && (
          <div className="field">
            <label htmlFor="uscis-notice">Notice file (I-797), optional</label>
            <input id="uscis-notice" type="file" accept=".pdf,image/*" aria-describedby="uscis-notice-help" onChange={(ev) => set("notice_file", ev.target.files?.[0]?.name ?? "")} />
            <small className="muted" id="uscis-notice-help">The sample records the file name only.</small>
          </div>
        )}
        <div className="field wide">
          <label htmlFor="uscis-note">Note {u.status === "other" ? "" : "(optional)"}</label>
          <input {...field("note")} required={u.status === "other"} value={u.note} onChange={(ev) => set("note", ev.target.value)} />
          {error("note")}
        </div>
      </div>
      <div ref={errorSummary} role="alert" tabIndex={-1}>
        {saveError && <p className="form-problems">{saveError}</p>}
        {tried && entries.length > 0 && <p className="form-problems">Correct the highlighted fields to save this update.</p>}
      </div>
      <div className="row">
        <button type="button" className="button secondary small" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button small">
          Save
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- history

function StatusHistory({ c, state }: { c: Case; state: State }) {
  type Row = { at: string; date: string; title: string; who?: string; note?: string; file?: string; tone: string };
  const rows: Row[] = state.uscis
    .filter((x) => x.case_id === c.case_id)
    .map((u) => ({
      at: u.date,
      date: u.date,
      title: u.detail,
      who: u.logged_by ? userById(u.logged_by)?.name : undefined,
      note: u.note,
      file: u.notice_file,
      tone: "violet",
    }));
  for (const check of state.checks.filter((x) => x.case_id === c.case_id && x.result === "no_change")) {
    rows.push({ at: check.at, date: check.checked_on, title: "Checked the portal: no change", who: personName(check.by), note: check.note, tone: "grey" });
  }
  rows.sort((x, y) => y.at.localeCompare(x.at));
  return (
    <section className="card">
      <h2>Status history</h2>
      {rows.length === 0 ? (
        <p className="empty-line">Nothing logged yet.</p>
      ) : (
        <ol className="timeline">
          {rows.map((r, i) => (
            <li key={i} className={r.tone}>
              <span className="when">{day(r.date)}</span>
              <div>
                <b>{r.title}</b>
                {r.who && <span className="muted"> · {r.who}</span>}
                {r.note && <p className="muted">{r.note}</p>}
                {r.file && (
                  <p className="muted">
                    <FileText size={12} /> {r.file}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the RFE and its response

function RfeCard({ c, rfe }: { c: Case; rfe: Rfe }) {
  const { me, rfeEvidence, rfeSent } = useStore();
  const [item, setItem] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<RfeSent>({ sent_on: TODAY, method: RFE_SEND_METHODS[0], file: "", note: "" });
  const [tried, setTried] = useState(false);
  const open = rfe.status === "open";
  const closedWithoutResponse = open && c.stage === "decision";
  const work = open && canWorkOnRfe(c, me);
  const canSend = open && canSendRfe(c, me);
  const evidence = rfe.evidence ?? [];
  const left = evidence.filter((e) => !e.done).length;
  const issues = rfeSentProblems(rfe, sent);
  const daysLeft = daysFromToday(rfe.response_due);

  const add = (event: FormEvent) => {
    event.preventDefault();
    if (rfeEvidence(c.case_id, rfe.rfe_id, { add: item })) setItem("");
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(issues).length) return;
    if (rfeSent(c.case_id, rfe.rfe_id, sent)) setSending(false);
  };

  return (
    <section className="card rfe">
      <div className="card-head">
        <h2>Request for Evidence</h2>
        {closedWithoutResponse ? (
          <Badge tone="grey">Case decided</Badge>
        ) : (
          <Badge tone={open ? "red" : "violet"}>{open ? `Open · due ${relative(daysLeft)}` : `Answered ${day(rfe.responded_on)}`}</Badge>
        )}
      </div>
      <Facts
        rows={[
          ["Topic", rfe.topic],
          ["What USCIS asked", rfe.issues || "—"],
          ["Issued", day(rfe.issued_on)],
          ["Response due", day(rfe.response_due)],
          ...(!open && rfe.sent_by
            ? ([
                ["Response sent", `${day(rfe.responded_on)} by ${personName(rfe.sent_by)}, ${midSentence(rfe.sent_method ?? "")}`],
                ["Response file", rfe.response_file || "—"],
              ] as [string, string][])
            : []),
          ...(rfe.response_received_on ? ([["Received by USCIS", day(rfe.response_received_on)]] as [string, string][]) : []),
        ]}
      />
      {rfe.response_note && <p className="note">{rfe.response_note}</p>}

      {(evidence.length > 0 || work) && (
        <>
          <h3 className="sub">
            Evidence for the response {evidence.length > 0 && open && <span className="muted">· {left === 0 ? "all gathered" : `${left} to go`}</span>}
          </h3>
          <ul className="evidence">
            {evidence.map((e, i) => (
              <li key={`${e.item}-${i}`} className={e.done ? "done" : ""}>
                <label className="check">
                  <input type="checkbox" checked={e.done} disabled={!work} onChange={() => rfeEvidence(c.case_id, rfe.rfe_id, { toggle: i })} /> {e.item}
                </label>
                <small className="muted">added by {personName(e.by)}</small>
                {work && (
                  <button type="button" className="icon-button" aria-label={`Remove ${e.item}`} onClick={() => rfeEvidence(c.case_id, rfe.rfe_id, { remove: i })}>
                    <X size={14} />
                  </button>
                )}
              </li>
            ))}
            {evidence.length === 0 && <li className="muted">Nothing listed yet. Add what the response needs, for example expert letters or an org chart.</li>}
          </ul>
          {work && (
            <form className="add-row" onSubmit={add}>
              <label htmlFor={`ev-${rfe.rfe_id}`} className="sr-only">
                Evidence to add
              </label>
              <input id={`ev-${rfe.rfe_id}`} value={item} onChange={(ev) => setItem(ev.target.value)} placeholder="e.g. Letter from an independent expert" />
              <button type="submit" className="button secondary small" disabled={!item.trim()}>
                <Plus size={14} /> Add
              </button>
            </form>
          )}
        </>
      )}

      {open && !work && <p className="fine">The attorney ({personName(c.attorney_id)}) and paralegal ({personName(c.paralegal_id)}) prepare the response.</p>}
      {canSend && !sending && (
        <div className="row">
          <button className="button" onClick={() => setSending(true)}>
            <Send size={15} /> Record the response as sent
          </button>
          {left > 0 && <small className="muted">{left} evidence item{left === 1 ? "" : "s"} not ticked yet.</small>}
        </div>
      )}
      {open && work && !canSend && <p className="fine">The attorney sends the response.</p>}
      {canSend && sending && (
        <form className="uscis-form" onSubmit={send} noValidate aria-label="Record the RFE response">
          <div className="fields">
            <div className="field">
              <label htmlFor="rfe-sent_on">Sent on</label>
              <input
                id="rfe-sent_on"
                type="date"
                autoFocus
                value={sent.sent_on}
                max={TODAY}
                onChange={(ev) => setSent({ ...sent, sent_on: ev.target.value })}
                aria-invalid={tried && !!issues.sent_on ? true : undefined}
              />
              {tried && issues.sent_on && <small className="field-error">{issues.sent_on}</small>}
            </div>
            <div className="field">
              <label htmlFor="rfe-method">How</label>
              <select id="rfe-method" value={sent.method} onChange={(ev) => setSent({ ...sent, method: ev.target.value })}>
                {RFE_SEND_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="rfe-file">Response file (optional)</label>
              <input id="rfe-file" type="file" accept=".pdf" onChange={(ev) => setSent({ ...sent, file: ev.target.files?.[0]?.name ?? "" })} />
              <small className="muted">The sample records the file name only.</small>
            </div>
            <div className="field wide">
              <label htmlFor="rfe-note">Note (optional)</label>
              <input id="rfe-note" value={sent.note} onChange={(ev) => setSent({ ...sent, note: ev.target.value })} />
            </div>
          </div>
          {sent.sent_on > rfe.response_due && <p className="form-problems">This is after the response due date ({day(rfe.response_due)}).</p>}
          <div className="row">
            <button type="button" className="button secondary small" onClick={() => setSending(false)}>
              Cancel
            </button>
            <button type="submit" className="button small">
              Record as sent
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
