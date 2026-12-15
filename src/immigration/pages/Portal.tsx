/** The applicant's and employer's own pages: their cases, what each needs from them (upload, check the details,
 * sign) and where it is. They don't see the firm's working screens. */
import { AlertTriangle, ArrowLeft, ArrowRight, Check, FileText, Mail, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { applicantName, applicantOf, type Case, EMPLOYERS, SLOT_STATUS, type State, userById, VISA_TYPES } from "../data";
import { FIELD_GROUPS, FIELDS, latestDraft } from "../draft";
import { APPLICANT_CHECK_GROUPS, canSeeInPortal, ownLines, portalCases, portalStatus } from "../portal";
import { canApplicantAnswer } from "../review";
import { useStore } from "../store";
import { Badge, day, StageBar, usDates } from "../ui";
import { SignRow } from "./CaseFiling";
import { UploadButton } from "./DocActions";

export function PortalHome() {
  const { state, me } = useStore();
  const cases = portalCases(state, me)
    .map((c) => ({ c, status: portalStatus(c, state, me) }))
    .sort((x, y) => Number(y.status.needsYou) - Number(x.status.needsYou) || x.c.case_id.localeCompare(y.c.case_id));
  const needs = cases.filter((x) => x.status.needsYou).length;
  const employer = me.role === "employer_signatory" ? EMPLOYERS[me.employer_id] : undefined;
  return (
    <div className="portal">
      <section className="hello">
        <div>
          <p className="eyebrow">{employer ? employer.name : "Your immigration case"}</p>
          <h1>Hello, {me.name.split(" ")[0]}</h1>
          <p className="muted">{needs ? `${needs === 1 ? "One case needs" : `${needs} cases need`} something from you.` : "Nothing needs you right now. We'll email you when it does."}</p>
        </div>
      </section>
      {cases.length === 0 && <p className="card empty-line">No cases yet.</p>}
      <ul className="portal-cases">
        {cases.map(({ c, status }) => (
          <li key={c.case_id}>
            <Link to={`/my/${c.case_id}`} className={`card portal-case ${status.needsYou ? "needs" : ""}`}>
              <span>
                <span className="case-id">{c.case_id}</span>
                <b>{me.role === "applicant" ? `${VISA_TYPES[c.visa_type]} petition` : applicantName(applicantOf(state, c.applicant_id))}</b>
                <small className="muted block">
                  {me.role === "applicant" ? `${c.job_title} at ${EMPLOYERS[c.employer_id]?.name}` : `${VISA_TYPES[c.visa_type]} · ${c.job_title}`}
                </small>
              </span>
              <span className={`waiting ${status.tone}`}>
                <b>{status.needsYou ? "For you" : "Status"}</b>
                <span>{status.title}</span>
              </span>
              <ArrowRight size={16} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PortalCase() {
  const { id } = useParams();
  const { state, me } = useStore();
  const c = state.cases.find((x) => x.case_id === id);
  if (!c || !canSeeInPortal(c, me)) {
    return (
      <div className="card empty-page">
        <h1>Case not found</h1>
        <Link to="/">Back to your cases</Link>
      </div>
    );
  }
  const status = portalStatus(c, state, me);
  const a = applicantOf(state, c.applicant_id);
  const e = EMPLOYERS[c.employer_id];
  const attorney = userById(c.attorney_id);
  const paralegal = userById(c.paralegal_id);
  const myEnvelopes = state.envelopes.filter((env) => env.case_id === c.case_id && env.signer_user_id === me.user_id);
  const lines = ownLines(c, state, me);
  return (
    <div className="portal">
      <Link to="/" className="back">
        <ArrowLeft size={15} /> Your cases
      </Link>
      <header className="case-head">
        <div>
          <p className="eyebrow">
            {c.case_id} · {c.form} · {VISA_TYPES[c.visa_type]}
          </p>
          <h1>{me.role === "applicant" ? `${c.job_title} at ${e?.name}` : applicantName(a)}</h1>
          <p className="muted">{me.role === "applicant" ? `${e?.city}, ${e?.state}` : `${c.job_title} · starts ${day(c.requested_start)}`}</p>
        </div>
      </header>
      <section className="card stage-card">
        <StageBar c={c} />
        <div className={`alert ${status.needsYou ? "blue" : status.tone === "amber" || status.tone === "red" ? status.tone : "plain"}`}>
          <span>
            <b>{status.title}.</b> {status.detail}
          </span>
        </div>
      </section>

      {canApplicantAnswer(c, state, me) && <CheckDetails c={c} state={state} />}
      {myEnvelopes.length > 0 && (
        <section className="card">
          <h2>Signatures</h2>
          <ul className="sign-list">
            {myEnvelopes.map((env) => (
              <SignRow key={env.envelope_id} c={c} env={env} />
            ))}
          </ul>
        </section>
      )}
      {lines.length > 0 && (c.stage === "documents_intake" || lines.some((s) => s.status !== "not_required_import")) && <YourDocuments c={c} state={state} />}
      <WithUscis c={c} state={state} />
      <section className="card">
        <h2>
          <Mail size={17} /> Your team at the firm
        </h2>
        <ul className="people">
          {[attorney && { who: attorney, role: "Attorney" }, paralegal && { who: paralegal, role: "Paralegal, your day-to-day contact" }]
            .filter((x): x is { who: NonNullable<typeof attorney>; role: string } => !!x)
            .map(({ who, role }) => (
              <li key={who.user_id}>
                <span>
                  <b>{who.name}</b>
                  <small className="muted block">
                    {role} · {who.email}
                  </small>
                </span>
              </li>
            ))}
        </ul>
      </section>
    </div>
  );
}

function YourDocuments({ c, state }: { c: Case; state: State }) {
  const { me } = useStore();
  const [uploaded, setUploaded] = useState("");
  const lines = ownLines(c, state, me);
  const docs = state.docs.filter((d) => d.case_id === c.case_id);
  // "In" means uploaded and not sent back: being checked, accepted, or not needed.
  const inCount = lines.filter((s) => s.status !== "not_uploaded" && s.status !== "rejected").length;
  return (
    <section className="card">
      <div className="card-head">
        <h2>{me.role === "applicant" ? "Your documents" : "Company documents"}</h2>
        <span className="muted small">
          {inCount} of {lines.length} in
        </span>
      </div>
      <div className="doc-progress" role="progressbar" aria-label="Documents in" aria-valuemin={0} aria-valuemax={lines.length} aria-valuenow={inCount}>
        <i style={{ width: `${lines.length ? (inCount / lines.length) * 100 : 0}%` }} />
      </div>
      {c.stage !== "documents_intake" && <p className="muted small">All in. Thank you.</p>}
      <ul className="checklist">
        {lines.map((s) => {
          const files = docs.filter((d) => d.slot === s.slot);
          const rejected = s.status === "rejected" ? files.filter((d) => d.expected_status === "rejected").pop() : undefined;
          return (
            <li key={s.slot}>
              <div className="slot-head">
                <span>
                  <b>{s.label}</b>
                  {files.length > 0 && <small className="muted block">{files.map((d) => d.file.split("/").pop()).join(", ")}</small>}
                </span>
                <Badge tone={SLOT_STATUS[s.status].tone}>{s.status === "needs_review" ? "The firm is checking it" : SLOT_STATUS[s.status].label}</Badge>
              </div>
              {rejected?.review_reason && (
                <p className="alert red small-alert">
                  <AlertTriangle size={14} /> Please upload a new one: {usDates(rejected.review_reason)}
                </p>
              )}
              <UploadButton c={c} slot={s} onUploaded={() => setUploaded(`Uploaded: ${s.label}. The firm checks it next.`)} />
            </li>
          );
        })}
      </ul>
      <p className="saved" role="status">
        {uploaded && (
          <>
            <Check size={14} /> {uploaded}
          </>
        )}
      </p>
    </section>
  );
}

function CheckDetails({ c, state }: { c: Case; state: State }) {
  const { recordApplicant } = useStore();
  const [asking, setAsking] = useState(false);
  const [comment, setComment] = useState("");
  const [tried, setTried] = useState(false);
  const draft = latestDraft(c, state);
  if (!draft) return null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!comment.trim()) return;
    recordApplicant(c.case_id, false, comment, "");
  };
  const show = (key: string) => {
    const v = String(draft.fields[key] ?? "");
    if (!v) return <em className="muted">blank</em>;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return day(v);
    return v.replace(/^(change_of_status|consular_notification|new_employment)$/, (m) => m.replace(/_/g, " "));
  };
  return (
    <section className="card check-details">
      <h2>Check your details</h2>
      <p className="muted small">This is what goes on the petition (form I-129). If anything is wrong, ask for a change and say what it should be.</p>
      <div className="detail-groups">
        {FIELD_GROUPS.filter((g) => APPLICANT_CHECK_GROUPS.includes(g)).map((group) => (
          <div key={group}>
            <h3 className="sub">{group === "Beneficiary" ? "You" : group}</h3>
            <dl className="facts compact source-facts">
              {FIELDS.filter((f) => f.group === group && (String(draft.fields[f.key] ?? "") !== "" || f.optional !== true)).map((f) => (
                <div key={f.key}>
                  <dt>{f.label}</dt>
                  <dd>{show(f.key)}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      {!asking ? (
        <div className="row">
          <button className="button" onClick={() => recordApplicant(c.case_id, true, "", "")}>
            <Check size={15} /> Everything is right
          </button>
          <button className="button secondary" onClick={() => setAsking(true)}>
            <X size={15} /> Something needs changing
          </button>
        </div>
      ) : (
        <form className="override-form" onSubmit={submit} noValidate>
          <label htmlFor="portal-changes">What should be changed?</label>
          <input
            id="portal-changes"
            autoFocus
            value={comment}
            onChange={(ev) => setComment(ev.target.value)}
            placeholder="e.g. My middle name is missing: it's Lan"
            aria-invalid={tried && !comment.trim() ? true : undefined}
          />
          {tried && !comment.trim() && <small className="field-error">Say what should be changed.</small>}
          <span className="row">
            <button type="button" className="button secondary small" onClick={() => setAsking(false)}>
              Cancel
            </button>
            <button type="submit" className="button small">
              Send to the firm
            </button>
          </span>
        </form>
      )}
    </section>
  );
}

function WithUscis({ c, state }: { c: Case; state: State }) {
  if (!c.receipt_number && !c.filed_on) return null;
  const rfe = state.rfes.filter((r) => r.case_id === c.case_id).pop();
  return (
    <section className="card">
      <h2>
        <FileText size={17} /> With USCIS
      </h2>
      <dl className="facts">
        <div>
          <dt>Filed</dt>
          <dd>{c.filed_on ? day(c.filed_on) : "—"}</dd>
        </div>
        <div>
          <dt>Receipt number</dt>
          <dd>{c.receipt_number || "Waiting for the receipt notice"}</dd>
        </div>
        {rfe && (
          <div>
            <dt>Request for Evidence</dt>
            <dd>
              {rfe.topic} · {rfe.status === "open" ? `answer due ${day(rfe.response_due)}` : `answered ${day(rfe.responded_on)}`}
            </dd>
          </div>
        )}
        <div>
          <dt>Decision</dt>
          <dd>{c.decision ? `${c.decision === "approved" ? "Approved" : "Denied"} on ${day(c.decision_date)}` : "Not yet"}</dd>
        </div>
      </dl>
      <p className="fine">The firm checks the USCIS case status for you and updates this page.</p>
    </section>
  );
}
