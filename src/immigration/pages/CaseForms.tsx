/** The case's I-129 tab: fill the draft, check it field by field against the documents, fix it, and take it
 * through the three review steps. */
import { AlertTriangle, Check, CircleDot, FileText, Pencil, Send, ShieldCheck, X } from "lucide-react";
import { type FormEvent, useState } from "react";

import { type Case, type CaseDoc, DOC_LABELS, type State, userById } from "../data";
import {
  CHECK_LABELS,
  crossChecks,
  type FieldDef,
  FIELD_GROUPS,
  FIELDS,
  isRequired,
  latestDraft,
  matchesSource,
  SOURCE_LABEL,
  sourceValue,
} from "../draft";
import {
  canApproveStep1,
  canAttorneyDecide,
  canEditDraft,
  canFillForms,
  canRecordApplicant,
  changesAsked,
  CHANNELS,
  nextStep,
  reviewBlockers,
  reviewSteps,
} from "../review";
import { personName } from "../rules";
import { useStore } from "../store";
import { Badge, day, usDates } from "../ui";
import { useFileUrl } from "./DocActions";

const CODE_FIELDS = ["basis", "requested_action"];

/** How a value reads on screen: dates as MM/DD/YYYY, codes like change_of_status as words. */
function shown(def: FieldDef, value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return day(value);
  if (CODE_FIELDS.includes(def.key) && /^[a-z_]+$/.test(value)) return value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");
  return value;
}

export default function CaseForms({ c, state }: { c: Case; state: State }) {
  const draft = latestDraft(c, state);
  if (!draft) return <NoDraft c={c} state={state} />;
  return <DraftView c={c} state={state} />;
}

// ---------------------------------------------------------------- before there's a draft

function NoDraft({ c, state }: { c: Case; state: State }) {
  const { me, fillForms } = useStore();
  const slots = state.checklist.filter((s) => s.case_id === c.case_id);
  const done = slots.filter((s) => s.status === "accepted").length;
  if (c.stage !== "documents_intake") {
    return (
      <section className="card">
        <h2>I-129 draft</h2>
        <p className="empty-line">No draft in the app for this case{c.source === "import" ? ": it was imported after filing" : ""}.</p>
      </section>
    );
  }
  const ready = canFillForms(c, state, me);
  return (
    <section className="card fill-forms">
      <h2>Fill the I-129</h2>
      <p>
        The draft is filled from the case, the employer record and what's read from the documents. You check every field against the documents next.
      </p>
      <p className="muted small">
        {done} of {slots.length} documents accepted.{" "}
        {done < slots.length ? "Every checklist line needs to be accepted first." : ""}
      </p>
      {ready ? (
        <button className="button" onClick={() => fillForms(c.case_id)}>
          <FileText size={15} /> Fill the I-129
        </button>
      ) : (
        done === slots.length && <p className="fine">The case's paralegal or the firm admin fills the forms.</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the draft

function DraftView({ c, state }: { c: Case; state: State }) {
  const { me, saveDraft } = useStore();
  const draft = latestDraft(c, state)!;
  const [selected, setSelected] = useState<string>(() => firstProblemField(c, state) ?? "beneficiary_family_name");
  const [edits, setEdits] = useState<Record<string, string> | null>(null);
  const [message, setMessage] = useState("");
  const editable = canEditDraft(c, state, me);
  // While editing, the checks run on what's typed.
  const values = edits ? { ...draft.fields, ...edits } : draft.fields;
  const checks = crossChecks(c, state, values);
  const def = FIELDS.find((f) => f.key === selected) ?? FIELDS[0];

  const startEditing = () => {
    setMessage("");
    setEdits(Object.fromEntries(FIELDS.map((f) => [f.key, String(draft.fields[f.key] ?? "")])));
  };
  const save = () => {
    if (!edits) return;
    const saved = saveDraft(c.case_id, edits);
    setEdits(null);
    setMessage(saved ? `Saved as version ${draft.version + 1}.` : "Nothing changed, so no new version.");
  };

  return (
    <div className="forms">
      <ReviewPanel c={c} state={state} />

      <section className="card">
        <div className="card-head">
          <h2>Cross-checks</h2>
          <span className="muted small">Run on the draft{edits ? " as you type" : ""}, against the documents</span>
        </div>
        <ul className="check-list">
          {checks.map((check) => (
            <CheckRow key={check.check} c={c} state={state} check={check} override={draft.overrides?.[check.check]} canOverride={editable && !edits} />
          ))}
          {checks.length === 0 && <li className="muted">No checks apply: the documents they need aren't on this case.</li>}
        </ul>
      </section>

      <div className="draft-grid">
        <section className="card">
          <div className="card-head">
            <h2>
              I-129 draft <span className="muted">v{draft.version}</span>
            </h2>
            {editable &&
              (edits ? (
                <span className="row">
                  <button className="button secondary small" onClick={() => setEdits(null)}>
                    Cancel
                  </button>
                  <button className="button small" onClick={save}>
                    <Check size={14} /> Save as v{draft.version + 1}
                  </button>
                </span>
              ) : (
                <button className="button secondary small" onClick={startEditing}>
                  <Pencil size={14} /> Edit fields
                </button>
              ))}
          </div>
          <p className="muted small">
            {draft.created_by ? `v${draft.version} by ${personName(draft.created_by)}` : "Filled from the documents"} on {day(draft.generated_on)}. Click a field to see
            where it came from.
          </p>
          {message && (
            <p className="saved" role="status">
              <Check size={14} /> {message}
            </p>
          )}
          {FIELD_GROUPS.map((group) => (
            <fieldset key={group} className="field-group">
              <legend>{group}</legend>
              {FIELDS.filter((f) => f.group === group).map((f) => (
                <FieldRow
                  key={f.key}
                  def={f}
                  c={c}
                  state={state}
                  value={edits ? edits[f.key] : String(draft.fields[f.key] ?? "")}
                  selected={f.key === selected}
                  onSelect={() => setSelected(f.key)}
                  onChange={edits ? (v) => setEdits({ ...edits, [f.key]: v }) : undefined}
                />
              ))}
            </fieldset>
          ))}
        </section>
        <section className="card source-pane" aria-label="Where the selected field comes from">
          <SourcePane def={def} c={c} state={state} value={String(values[def.key] ?? "")} />
        </section>
      </div>

      <History c={c} state={state} />
    </div>
  );
}

function firstProblemField(c: Case, state: State): string | undefined {
  const draft = latestDraft(c, state);
  if (!draft) return undefined;
  return FIELDS.find(
    (f) => (isRequired(f, c, state) && String(draft.fields[f.key] ?? "") === "") || matchesSource(f, draft.fields[f.key] ?? "", c, state) === false,
  )?.key;
}

function FieldRow({
  def,
  c,
  state,
  value,
  selected,
  onSelect,
  onChange,
}: {
  def: FieldDef;
  c: Case;
  state: State;
  value: string;
  selected: boolean;
  onSelect: () => void;
  onChange?: (value: string) => void;
}) {
  const required = isRequired(def, c, state);
  const blank = value.trim() === "";
  const match = blank ? null : matchesSource(def, value, c, state);
  const source = def.source.from === "doc" ? DOC_LABELS[def.source.doc_type] ?? def.source.doc_type : SOURCE_LABEL[def.source.from];
  const id = `draft-${def.key}`;
  return (
    <div className={`draft-field${selected ? " on" : ""}${match === false ? " differs" : ""}${blank && required ? " blank" : ""}`}>
      <button type="button" className="field-name" onClick={onSelect} aria-pressed={selected}>
        {def.label}
        {!required && <small className="muted"> optional</small>}
      </button>
      {onChange ? (
        <input
          id={id}
          aria-label={def.label}
          type={def.type === "date" && /^\d{4}-\d{2}-\d{2}$|^$/.test(value) ? "date" : "text"}
          inputMode={def.type === "number" ? "numeric" : undefined}
          value={value}
          onFocus={onSelect}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <span className="field-value">{blank ? <em className="muted">blank</em> : shown(def, value)}</span>
      )}
      <span className="field-source">
        {match === false ? (
          <Badge tone="red">Differs from {source.toLowerCase()}</Badge>
        ) : blank && required ? (
          <Badge tone="amber">Needed</Badge>
        ) : (
          <small className="muted">{source}</small>
        )}
      </span>
    </div>
  );
}

function SourcePane({ def, c, state, value }: { def: FieldDef; c: Case; state: State; value: string }) {
  const src = sourceValue(def, c, state);
  const match = value.trim() === "" ? null : matchesSource(def, value, c, state);
  const show = (v: string) => shown(def, v) || "—";
  if (def.source.from !== "doc") {
    return (
      <div>
        <h2>{def.label}</h2>
        <p className="muted">
          From the {SOURCE_LABEL[def.source.from].toLowerCase()}, not a document: <b>{show(String(src.value))}</b>
        </p>
        <p className="fine">Change it in the draft if the petition needs something different.</p>
      </div>
    );
  }
  const docLabel = DOC_LABELS[def.source.doc_type] ?? def.source.doc_type;
  return (
    <div>
      <h2>{def.label}</h2>
      <dl className="facts compact source-facts">
        <div>
          <dt>In the draft</dt>
          <dd>{show(value)}</dd>
        </div>
        <div>
          <dt>Read from the {docLabel.toLowerCase()}</dt>
          <dd>{src.read ? show(String(src.value)) : <em className="muted">{src.doc ? "Not read yet (uploaded file)" : "No document"}</em>}</dd>
        </div>
      </dl>
      {match === true && (
        <p className="match ok">
          <Check size={14} /> Matches the document
        </p>
      )}
      {match === false && (
        <p className="match bad">
          <AlertTriangle size={14} /> Doesn't match the document
        </p>
      )}
      {src.doc ? <Preview doc={src.doc} /> : <p className="empty-line">There's no {docLabel.toLowerCase()} on this case.</p>}
    </div>
  );
}

function Preview({ doc }: { doc: CaseDoc }) {
  const { url, missing } = useFileUrl(doc);
  const name = doc.file.split("/").pop() ?? doc.file;
  if (missing) return <p className="preview-error">The file isn't in this browser.</p>;
  if (!url) return null;
  return (
    <div className="file-frame small-frame">
      {doc.file.toLowerCase().endsWith(".pdf") ? <iframe src={url} title={name} /> : <img src={url} alt={DOC_LABELS[doc.doc_type] ?? name} />}
    </div>
  );
}

// ---------------------------------------------------------------- checks

function CheckRow({
  c,
  check,
  override,
  canOverride,
}: {
  c: Case;
  state: State;
  check: { check: string; result: "pass" | "warn" | "fail"; detail: string };
  override?: { note: string; by: string; on: string };
  canOverride: boolean;
}) {
  const { overrideCheck } = useStore();
  const [note, setNote] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const tone = check.result === "pass" ? "green" : check.result === "warn" ? "amber" : override ? "violet" : "red";
  const label = check.result === "pass" ? "Pass" : check.result === "warn" ? "Warn" : override ? "Overridden" : "Fail";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!note?.trim()) return;
    overrideCheck(c.case_id, check.check, note);
    setNote(null);
  };
  return (
    <li>
      <div className="check-row">
        <Badge tone={tone}>{label}</Badge>
        <span>
          <b>{CHECK_LABELS[check.check] ?? check.check}</b>
          <small className="muted block">{usDates(check.detail)}</small>
          {check.result === "fail" && override && (
            <small className="block override-note">
              Going ahead: {override.note} ({personName(override.by)}, {day(override.on)})
            </small>
          )}
        </span>
        {check.result === "fail" && canOverride && note === null && (
          <button type="button" className="link" onClick={() => (override ? overrideCheck(c.case_id, check.check, "") : setNote(""))}>
            {override ? "Take back" : "Override"}
          </button>
        )}
      </div>
      {note !== null && (
        <form className="override-form" onSubmit={submit} noValidate>
          <label htmlFor={`override-${check.check}`}>Why is it fine to go ahead? The attorney sees this.</label>
          <input
            id={`override-${check.check}`}
            autoFocus
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="e.g. Name-change certificate uploaded with the degree"
            aria-invalid={tried && !note.trim() ? true : undefined}
          />
          {tried && !note.trim() && <small className="field-error">Give the reason.</small>}
          <span className="row">
            <button type="button" className="button secondary small" onClick={() => setNote(null)}>
              Cancel
            </button>
            <button type="submit" className="button small">
              Override
            </button>
          </span>
        </form>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- review steps

function ReviewPanel({ c, state }: { c: Case; state: State }) {
  const steps = reviewSteps(c, state);
  const next = nextStep(c, state);
  const asked = changesAsked(c, state);
  const inReview = c.stage === "forms_filled" || c.stage === "under_review";
  return (
    <section className="card review-panel">
      <div className="card-head">
        <h2>Review</h2>
        {c.side_state === "on_hold" && <Badge tone="grey">On hold: paused</Badge>}
      </div>
      <ol className="steps">
        {steps.map((s) => {
          const r = c.stage === "forms_filled" ? undefined : s.review;
          const now = inReview && next?.step === s.step;
          const done = r?.decision === "approved" || (!inReview && c.stage !== "documents_intake");
          return (
            <li key={s.step} className={done ? "done" : now ? "now" : ""}>
              <span className="num">{done ? <Check size={13} /> : now ? <CircleDot size={13} /> : s.step}</span>
              <span>
                <b>{s.label}</b>
                <small className="muted block">
                  {r?.decision === "approved"
                    ? `${r.reviewer_user_id ? (userById(r.reviewer_user_id)?.name ?? "") : ""}${r.recorded_by ? ` (recorded by ${personName(r.recorded_by)}${r.channel ? `, ${r.channel.toLowerCase()}` : ""})` : ""} · ${day(r.at)}`
                    : now
                      ? "Waiting"
                      : done
                        ? "Done"
                        : "Not yet"}
                </small>
              </span>
            </li>
          );
        })}
      </ol>
      {asked && (
        <div className="alert amber">
          <AlertTriangle size={16} />
          <div>
            <b>Changes asked by the {asked.reviewer_role}</b>
            {asked.recorded_by && <span className="muted"> (recorded by {personName(asked.recorded_by)})</span>}: {usDates(asked.comment)}
          </div>
        </div>
      )}
      {inReview && c.side_state !== "on_hold" && (
        // A new step, version or stage starts with a fresh form.
        <ReviewAction key={`${next?.step}:${latestDraft(c, state)?.version}:${c.stage}`} c={c} state={state} />
      )}
      {c.stage === "sent_for_signing" && <p className="muted small">Approved for signing. The signatures are on the Signing tab.</p>}
    </section>
  );
}

function ReviewAction({ c, state }: { c: Case; state: State }) {
  const { me, approveStep1, recordApplicant, attorneyDecision } = useStore();
  const [mode, setMode] = useState<"" | "changes">("");
  const [comment, setComment] = useState("");
  const [channel, setChannel] = useState(CHANNELS[0]);
  const [tried, setTried] = useState(false);
  const next = nextStep(c, state);
  if (!next) return null;

  if (next.step === 1) {
    if (!canApproveStep1(c, state, me)) return <p className="muted small">Waiting on the paralegal, {personName(c.paralegal_id)}, to check the draft.</p>;
    const blocking = reviewBlockers(c, state);
    return (
      <div className="review-action">
        {blocking.length > 0 && (
          <ul className="form-problems">
            {blocking.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        )}
        <button className="button" disabled={blocking.length > 0} onClick={() => approveStep1(c.case_id)}>
          <Send size={15} /> Approve and send for review
        </button>
        <small className="muted">Approves step 1. The applicant checks the draft next.</small>
      </div>
    );
  }

  const isApplicant = next.step === 2;
  const allowed = isApplicant ? canRecordApplicant(c, state, me) : canAttorneyDecide(c, state, me);
  if (!allowed) {
    return (
      <p className="muted small">
        {isApplicant
          ? `Waiting on the applicant to check the draft on their own page. The paralegal, ${personName(c.paralegal_id)}, can record an answer that came another way.`
          : `Waiting on the attorney, ${personName(c.attorney_id)}, to approve.`}
      </p>
    );
  }
  const submitChanges = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!comment.trim()) return;
    if (isApplicant) recordApplicant(c.case_id, false, comment, channel);
    else attorneyDecision(c.case_id, false, comment);
  };

  return (
    <div className="review-action">
      {isApplicant && <p className="muted small">The applicant checks the draft on their own page. Record it here only if they answered another way.</p>}
      {isApplicant && (
        <fieldset className="radio-row">
          <legend>The applicant answered by</legend>
          {CHANNELS.map((ch) => (
            <label key={ch}>
              <input type="radio" name={`channel-${c.case_id}`} value={ch} checked={channel === ch} onChange={() => setChannel(ch)} /> {ch}
            </label>
          ))}
        </fieldset>
      )}
      {mode === "" ? (
        <span className="row">
          <button className="button" onClick={() => (isApplicant ? recordApplicant(c.case_id, true, "", channel) : attorneyDecision(c.case_id, true, comment))}>
            {isApplicant ? (
              <>
                <Check size={15} /> Applicant confirmed the details
              </>
            ) : (
              <>
                <ShieldCheck size={15} /> Approve for signing
              </>
            )}
          </button>
          <button className="button secondary" onClick={() => setMode("changes")}>
            <X size={15} /> {isApplicant ? "Applicant asked for changes" : "Ask for changes"}
          </button>
        </span>
      ) : (
        <form className="override-form" onSubmit={submitChanges} noValidate>
          <label htmlFor="changes-comment">{isApplicant ? "What does the applicant want changed?" : "What needs changing?"}</label>
          <input
            id="changes-comment"
            autoFocus
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            aria-invalid={tried && !comment.trim() ? true : undefined}
            placeholder={isApplicant ? "e.g. My middle name is missing" : "e.g. Use the worksite in the LCA"}
          />
          {tried && !comment.trim() && <small className="field-error">Say what needs changing.</small>}
          <span className="row">
            <button type="button" className="button secondary small" onClick={() => setMode("")}>
              Cancel
            </button>
            <button type="submit" className="button small danger">
              Send back for changes
            </button>
          </span>
        </form>
      )}
      <small className="muted">
        {isApplicant ? "Step 2 of 3. Asking for changes sends the draft back to the paralegal." : "Step 3 of 3. Approving sends signature requests to the applicant, the employer and you."}
      </small>
    </div>
  );
}

// ---------------------------------------------------------------- versions

function History({ c, state }: { c: Case; state: State }) {
  const versions = state.drafts.filter((d) => d.case_id === c.case_id).sort((x, y) => y.version - x.version);
  if (versions.length < 2) return null;
  return (
    <section className="card">
      <h2>Versions</h2>
      <ol className="timeline">
        {versions.map((d) => (
          <li key={d.version} className={d.changes ? "amber" : "navy"}>
            <span className="when">
              v{d.version} · {day(d.generated_on)}
            </span>
            <div>
              <b>{d.changes ? `Edited by ${personName(d.created_by ?? "")}` : "First draft"}</b>
              {d.changes?.map((x) => {
                const def = FIELDS.find((f) => f.key === x.field);
                const show = (v: string) => (def ? shown(def, v) : v) || "blank";
                return (
                  <p key={x.field} className="muted">
                    {def?.label ?? x.field}: {show(x.from)} → {show(x.to)}
                  </p>
                );
              })}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
