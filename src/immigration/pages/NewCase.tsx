/** New case: 4 steps (employer and visa, applicant, team and petition, check and create). The case opens at stage 1,
 * Documents intake, waiting on the applicant's and employer's uploads.
 * Import (firm admin): the same steps plus "Where it is now", for a case already filed before it came to this app. */
import { ArrowLeft, ArrowRight, Check, Download, Mail, Plus } from "lucide-react";
import { type CSSProperties, type FormEvent, type ReactNode, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { applicantName, applicantOf, EMPLOYERS, STAGES, type State, USERS, userById, type VisaType, VISA_TYPES } from "../data";
import { blankImport, canImport, IMPORT_STAGES, type ImportInput, type ImportProblems, importStageProblems } from "../filing";
import {
  allApplicants,
  blankCase,
  canCreateCase,
  checklistFor,
  defaultEnd,
  nextCaseId,
  stepProblems,
  US_STATUSES,
  VISA_HINTS,
  whereNow,
} from "../newCase";
import { useStore } from "../store";
import { day, Facts, money } from "../ui";

const NEW_STEPS = ["Employer and visa", "Applicant", "Team and petition", "Check and create"];
const IMPORT_STEPS = ["Employer and visa", "Applicant", "Team and petition", "Where it is now", "Check and import"];

export default function NewCase({ importing = false }: { importing?: boolean }) {
  const { state, me, createCase, importCase } = useStore();
  const navigate = useNavigate();
  const STEPS = importing ? IMPORT_STEPS : NEW_STEPS;
  const last = STEPS.length;
  const ATTORNEYS = USERS.filter((u) => u.role === "attorney");
  const PARALEGALS = USERS.filter((u) => u.role === "paralegal");
  const [input, setInput] = useState<ImportInput>(() => blankImport(blankCase(me)));
  const [step, setStep] = useState(1);
  const [tried, setTried] = useState(false);
  const [saveError, setSaveError] = useState("");
  /** Whether the end date was typed in; until then it follows the start date. */
  const [endTouched, setEndTouched] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  if (importing ? !canImport(me) : !canCreateCase(me)) {
    return (
      <section className="card empty-page">
        <h1>{importing ? "Import a case" : "New case"}</h1>
        <p>
          {importing
            ? 'The firm admin imports cases started elsewhere. Switch "Working as" to Grace Lin to try it.'
            : 'Paralegals and the firm admin open new cases. Switch "Working as" to Tom Becker, Aisha Rahman or Grace Lin to try it.'}
        </p>
        <Link to="/cases">Back to cases</Link>
      </section>
    );
  }

  const issues: ImportProblems = step <= 3 ? stepProblems(step, input, state, importing) : importing && step === 4 ? importStageProblems(input, state) : {};
  const set = <K extends keyof ImportInput>(key: K, value: ImportInput[K]) => setInput((x) => ({ ...x, [key]: value }));
  const field = (name: keyof ImportInput) => ({
    id: `nc-${name}`,
    "aria-invalid": tried && !!issues[name] ? true : undefined,
    "aria-describedby": tried && issues[name] ? `nc-${name}-error` : undefined,
  });
  const error = (name: keyof ImportInput) =>
    tried && issues[name] ? (
      <small className="field-error" id={`nc-${name}-error`}>
        {issues[name]}
      </small>
    ) : null;

  const pickEmployer = (id: string) =>
    setInput((x) => {
      const e = EMPLOYERS[id];
      const oldAddress = EMPLOYERS[x.employer_id] ? addressOf(x.employer_id) : "";
      // The worksite starts as the employer's address, unless it was typed in.
      const worksite = !x.worksite || x.worksite === oldAddress ? (e ? addressOf(id) : "") : x.worksite;
      return { ...x, employer_id: id, worksite };
    });
  const setStart = (value: string) =>
    setInput((x) => ({ ...x, requested_start: value, requested_end: endTouched || !/^\d{4}-\d{2}-\d{2}$/.test(value) ? x.requested_end : defaultEnd(value) }));

  const go = (to: number) => {
    setTried(false);
    setSaveError("");
    setStep(to);
    window.scrollTo(0, 0);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (step < last) {
      const entries = Object.keys(issues);
      if (entries.length > 0) {
        setTried(true);
        form.current?.querySelector<HTMLElement>(`#nc-${entries[0]}`)?.focus();
        return;
      }
      go(step + 1);
      return;
    }
    const id = importing ? importCase(input) : createCase(input);
    if (id) navigate(`/cases/${id}`);
    else setSaveError(`The case couldn't be ${importing ? "imported" : "created"}. Go back through the steps and check the details.`);
  };

  return (
    <div className="new-case">
      <Link to="/cases" className="back">
        <ArrowLeft size={15} /> Cases
      </Link>
      <h1>{importing ? "Import a case" : "New case"}</h1>
      <p className="muted">
        {importing
          ? "For a petition already filed before it came to this app, for example from another firm. It comes in at the stage it's at, with no documents to collect."
          : "The case opens at stage 1, Documents intake. The applicant and the employer are invited to upload their documents."}
      </p>

      <ol className="wizard-steps" aria-label="Steps" style={{ "--steps": STEPS.length } as CSSProperties}>
        {STEPS.map((label, i) => (
          <li key={label} className={i + 1 === step ? "now" : i + 1 < step ? "done" : ""} aria-current={i + 1 === step ? "step" : undefined}>
            <span className="num">{i + 1 < step ? <Check size={13} /> : i + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      <form className="card case-form" ref={form} onSubmit={submit} noValidate aria-label={`Step ${step}: ${STEPS[step - 1]}`}>
        {step === 1 && (
          <>
            <fieldset className="pick" aria-describedby={tried && issues.employer_id ? "nc-employer_id-error" : undefined}>
              <legend>Employer (the petitioner)</legend>
              <div className="pick-grid">
                {Object.entries(EMPLOYERS).map(([id, e]) => (
                  <label key={id} className={input.employer_id === id ? "pick-card on" : "pick-card"}>
                    <input type="radio" name="employer" id={id === Object.keys(EMPLOYERS)[0] ? "nc-employer_id" : undefined} aria-label={e.name} checked={input.employer_id === id} onChange={() => pickEmployer(id)} />
                    <b>{e.name}</b>
                    <small className="muted">
                      {e.city}, {e.state} · {e.employees.toLocaleString("en-US")} employees
                    </small>
                    <small className="muted">Signs: {e.signatory}</small>
                  </label>
                ))}
              </div>
              {error("employer_id")}
              <p className="fine">A new employer? The firm admin adds it under Admin, Employers.</p>
            </fieldset>
            <fieldset className="pick" aria-describedby={tried && issues.visa_type ? "nc-visa_type-error" : undefined}>
              <legend>Visa type</legend>
              <div className="pick-grid">
                {(Object.keys(VISA_TYPES) as VisaType[]).map((v, i) => (
                  <label key={v} className={input.visa_type === v ? "pick-card on" : "pick-card"}>
                    <input type="radio" name="visa" id={i === 0 ? "nc-visa_type" : undefined} aria-label={VISA_TYPES[v]} checked={input.visa_type === v} onChange={() => set("visa_type", v)} />
                    <b>{VISA_TYPES[v]}</b>
                    <small className="muted">{VISA_HINTS[v]}</small>
                  </label>
                ))}
              </div>
              {error("visa_type")}
            </fieldset>
          </>
        )}

        {step === 2 && (
          <>
            <div className="segmented" role="radiogroup" aria-label="Applicant">
              <button type="button" role="radio" aria-checked={input.applicant_mode === "new"} className={input.applicant_mode === "new" ? "on" : ""} onClick={() => set("applicant_mode", "new")}>
                New applicant
              </button>
              <button type="button" role="radio" aria-checked={input.applicant_mode === "existing"} className={input.applicant_mode === "existing" ? "on" : ""} onClick={() => set("applicant_mode", "existing")}>
                Existing applicant
              </button>
            </div>
            {input.applicant_mode === "existing" ? (
              <div className="fields">
                <div className="field wide">
                  <label htmlFor="nc-applicant_id">Applicant</label>
                  <select {...field("applicant_id")} value={input.applicant_id} onChange={(ev) => set("applicant_id", ev.target.value)}>
                    <option value="">Pick an applicant</option>
                    {allApplicants(state).map((a) => (
                      <option key={a.applicant_id} value={a.applicant_id}>
                        {a.last_name}, {a.first_name} · {a.citizenship} · {a.in_us ? `in the US (${a.current_status})` : "outside the US"} · {a.email}
                      </option>
                    ))}
                  </select>
                  {error("applicant_id")}
                  <small className="muted">For someone the firm has worked with before, for example an extension or a new employer.</small>
                </div>
              </div>
            ) : (
              <div className="fields">
                <Field label="First name" name="first_name" error={error("first_name")}>
                  <input {...field("first_name")} autoComplete="off" value={input.first_name} onChange={(ev) => set("first_name", ev.target.value)} />
                </Field>
                <Field label="Middle name (optional)" name="middle_name">
                  <input id="nc-middle_name" autoComplete="off" value={input.middle_name} onChange={(ev) => set("middle_name", ev.target.value)} />
                </Field>
                <Field label="Last name" name="last_name" error={error("last_name")}>
                  <input {...field("last_name")} autoComplete="off" value={input.last_name} onChange={(ev) => set("last_name", ev.target.value)} />
                </Field>
                <Field label={importing ? "Email" : "Email (the invitation goes here)"} name="email" error={error("email")}>
                  <input {...field("email")} type="email" autoComplete="off" value={input.email} onChange={(ev) => set("email", ev.target.value)} placeholder="name@example.com" />
                </Field>
                <Field label="Phone (optional)" name="phone">
                  <input id="nc-phone" autoComplete="off" value={input.phone} onChange={(ev) => set("phone", ev.target.value)} />
                </Field>
                <Field label="Date of birth" name="date_of_birth" error={error("date_of_birth")}>
                  <input {...field("date_of_birth")} type="date" value={input.date_of_birth} onChange={(ev) => set("date_of_birth", ev.target.value)} />
                </Field>
                <Field label="Country of citizenship" name="citizenship" error={error("citizenship")}>
                  <input {...field("citizenship")} autoComplete="off" value={input.citizenship} onChange={(ev) => set("citizenship", ev.target.value)} />
                </Field>
                <div className="field">
                  <label htmlFor="nc-in_us">In the US now?</label>
                  <select {...field("in_us")} value={input.in_us} onChange={(ev) => set("in_us", ev.target.value as ImportInput["in_us"])}>
                    <option value="">Pick one</option>
                    <option value="yes">Yes, in the US</option>
                    <option value="no">No, outside the US</option>
                  </select>
                  {error("in_us")}
                </div>
                {input.in_us === "yes" && (
                  <div className="field">
                    <label htmlFor="nc-current_status">Current status</label>
                    <select {...field("current_status")} value={input.current_status} onChange={(ev) => set("current_status", ev.target.value)}>
                      <option value="">Pick one</option>
                      {US_STATUSES.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                    {error("current_status")}
                  </div>
                )}
                <p className="fine wide">
                  {importing ? "The documents were dealt with before the import, so only these details come in." : "Passport, I-94 and degree details are read from the documents once they're uploaded."}
                </p>
              </div>
            )}
          </>
        )}

        {step === 3 && (
          <div className="fields">
            <Field label="Attorney" name="attorney_id" error={error("attorney_id")}>
              <select {...field("attorney_id")} value={input.attorney_id} onChange={(ev) => set("attorney_id", ev.target.value)}>
                <option value="">Pick the attorney</option>
                {ATTORNEYS.map((u) => (
                  <option key={u.user_id} value={u.user_id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Paralegal" name="paralegal_id" error={error("paralegal_id")}>
              <select {...field("paralegal_id")} value={input.paralegal_id} onChange={(ev) => set("paralegal_id", ev.target.value)}>
                <option value="">Pick the paralegal</option>
                {PARALEGALS.map((u) => (
                  <option key={u.user_id} value={u.user_id}>
                    {u.name}
                    {u.user_id === me.user_id ? " (you)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <div className="field">
              <span className="label-like">Processing</span>
              <label className="check">
                <input type="checkbox" checked={input.premium_processing} onChange={(ev) => set("premium_processing", ev.target.checked)} /> Premium processing
              </label>
              <small className="muted">USCIS answers within 15 business days, for a fee.</small>
            </div>
            <Field label="Job title" name="job_title" error={error("job_title")}>
              <input {...field("job_title")} value={input.job_title} onChange={(ev) => set("job_title", ev.target.value)} placeholder="e.g. Software Engineer" />
            </Field>
            <Field label="Yearly wage (USD)" name="annual_wage" error={error("annual_wage")}>
              <input {...field("annual_wage")} inputMode="numeric" value={input.annual_wage} onChange={(ev) => set("annual_wage", ev.target.value)} placeholder="e.g. 125000" />
            </Field>
            <Field label="Requested start" name="requested_start" error={error("requested_start")}>
              <input {...field("requested_start")} type="date" value={input.requested_start} onChange={(ev) => setStart(ev.target.value)} />
            </Field>
            <Field label="Requested end" name="requested_end" error={error("requested_end")} hint={importing ? "As on the petition." : "Set to 3 years from the start; change it if needed."}>
              <input
                {...field("requested_end")}
                type="date"
                value={input.requested_end}
                onChange={(ev) => {
                  setEndTouched(true);
                  set("requested_end", ev.target.value);
                }}
              />
            </Field>
            <Field label="Worksite address" name="worksite" error={error("worksite")} wide>
              <input {...field("worksite")} value={input.worksite} onChange={(ev) => set("worksite", ev.target.value)} />
            </Field>
          </div>
        )}

        {importing && step === 4 && (
          <>
            <fieldset className="pick" aria-describedby={tried && issues.stage ? "nc-stage-error" : undefined}>
              <legend>Where the case is now</legend>
              <div className="pick-grid">
                {IMPORT_STAGES.map((s, i) => (
                  <label key={s.stage} className={input.stage === s.stage ? "pick-card on" : "pick-card"}>
                    <input type="radio" name="stage" id={i === 0 ? "nc-stage" : undefined} aria-label={s.label} checked={input.stage === s.stage} onChange={() => set("stage", s.stage)} />
                    <b>{s.label}</b>
                    <small className="muted">
                      Stage {STAGE_ORDER_NUM[s.stage]}: {STAGES[s.stage].label}. {s.hint}
                    </small>
                  </label>
                ))}
              </div>
              {error("stage")}
            </fieldset>
            {input.stage && (
              <div className="fields">
                <Field label="Filed with USCIS on" name="filed_on" error={error("filed_on")}>
                  <input {...field("filed_on")} type="date" value={input.filed_on} onChange={(ev) => set("filed_on", ev.target.value)} />
                </Field>
                {input.stage !== "submitted_to_uscis" && (
                  <>
                    <Field label="Receipt number" name="receipt_number" error={error("receipt_number")}>
                      <input {...field("receipt_number")} value={input.receipt_number} onChange={(ev) => set("receipt_number", ev.target.value)} placeholder="e.g. EAC2690012345" />
                    </Field>
                    <Field label="Receipt date" name="receipt_date" error={error("receipt_date")}>
                      <input {...field("receipt_date")} type="date" value={input.receipt_date} onChange={(ev) => set("receipt_date", ev.target.value)} />
                    </Field>
                  </>
                )}
                {input.stage === "decision" && (
                  <>
                    <Field label="Decision" name="decision" error={error("decision")}>
                      <select {...field("decision")} value={input.decision} onChange={(ev) => set("decision", ev.target.value as ImportInput["decision"])}>
                        <option value="">Pick one</option>
                        <option value="approved">Approved</option>
                        <option value="denied">Denied</option>
                      </select>
                    </Field>
                    <Field label="Decision date" name="decision_date" error={error("decision_date")}>
                      <input {...field("decision_date")} type="date" value={input.decision_date} onChange={(ev) => set("decision_date", ev.target.value)} />
                    </Field>
                    {input.decision === "approved" && (
                      <>
                        <Field label="Valid from" name="valid_from" error={error("valid_from")}>
                          <input {...field("valid_from")} type="date" value={input.valid_from} onChange={(ev) => set("valid_from", ev.target.value)} />
                        </Field>
                        <Field label="Valid to" name="valid_to" error={error("valid_to")}>
                          <input {...field("valid_to")} type="date" value={input.valid_to} onChange={(ev) => set("valid_to", ev.target.value)} />
                        </Field>
                      </>
                    )}
                  </>
                )}
                <Field label="Note (optional)" name="note" wide hint="Where it came from, anything the team should know.">
                  <input id="nc-note" value={input.note} onChange={(ev) => set("note", ev.target.value)} placeholder="e.g. Transferred from another firm; RFE answered there" />
                </Field>
              </div>
            )}
          </>
        )}

        {step === last && <Summary input={input} state={state} importing={importing} onEdit={go} />}

        <div role="alert">
          {saveError && <p className="form-problems">{saveError}</p>}
          {tried && Object.keys(issues).length > 0 && <p className="form-problems">Correct the highlighted fields to go on.</p>}
        </div>
        <div className="wizard-nav">
          {step > 1 ? (
            <button type="button" className="button secondary" onClick={() => go(step - 1)}>
              <ArrowLeft size={15} /> Back
            </button>
          ) : (
            <Link to="/cases" className="button secondary">
              Cancel
            </Link>
          )}
          <span className="muted small">
            Step {step} of {last}
          </span>
          <button type="submit" className="button">
            {step < last ? (
              <>
                Next <ArrowRight size={15} />
              </>
            ) : importing ? (
              <>
                <Download size={15} /> Import as {nextCaseId(state)}
              </>
            ) : (
              <>
                <Plus size={15} /> Create {nextCaseId(state)}
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

function addressOf(employerId: string): string {
  const e = EMPLOYERS[employerId];
  return e ? `${e.address}, ${e.city}, ${e.state} ${e.zip}` : "";
}

const STAGE_ORDER_NUM: Record<string, number> = { submitted_to_uscis: 6, uscis_processing: 7, decision: 8 };

function Field({ label, name, error, hint, wide, children }: { label: string; name: keyof ImportInput; error?: ReactNode; hint?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "field wide" : "field"}>
      <label htmlFor={`nc-${name}`}>{label}</label>
      {children}
      {error}
      {hint && !error && <small className="muted">{hint}</small>}
    </div>
  );
}

// ---------------------------------------------------------------- step 4

function Summary({ input, state, importing, onEdit }: { input: ImportInput; state: State; importing: boolean; onEdit: (step: number) => void }) {
  const e = EMPLOYERS[input.employer_id];
  const where = whereNow(input, state)!;
  const visa = input.visa_type as VisaType;
  const lines = checklistFor(visa, where.inUs, state.templates);
  const existing = input.applicant_mode === "existing" ? applicantOf(state, input.applicant_id) : undefined;
  const name = existing ? applicantName(existing) : [input.first_name, input.middle_name, input.last_name].filter((x) => x.trim()).join(" ");
  const email = existing ? existing.email : input.email.trim();
  const signatoryEmail = USERS.find((u) => u.role === "employer_signatory" && u.employer_id === input.employer_id)?.email;

  return (
    <div className="summary">
      <section>
        <div className="card-head">
          <h2>Case</h2>
          <button type="button" className="link" onClick={() => onEdit(1)}>
            Change
          </button>
        </div>
        <Facts
          rows={[
            ["Employer", e?.name],
            ["Visa type", VISA_TYPES[visa]],
            ["Processing", input.premium_processing ? "Premium" : "Regular"],
          ]}
        />
      </section>
      <section>
        <div className="card-head">
          <h2>Applicant</h2>
          <button type="button" className="link" onClick={() => onEdit(2)}>
            Change
          </button>
        </div>
        <Facts
          rows={[
            ["Name", `${name}${existing ? " (existing)" : " (new)"}`],
            ["Email", email],
            ["Where now", where.inUs ? `In the US, ${where.status}` : "Outside the US"],
            ["Date of birth", existing ? day(existing.date_of_birth) : day(input.date_of_birth)],
          ]}
        />
      </section>
      <section>
        <div className="card-head">
          <h2>Team and petition</h2>
          <button type="button" className="link" onClick={() => onEdit(3)}>
            Change
          </button>
        </div>
        <Facts
          rows={[
            ["Attorney", userById(input.attorney_id)?.name],
            ["Paralegal", userById(input.paralegal_id)?.name],
            ["Job", `${input.job_title.trim()}, ${money(Number(input.annual_wage.replace(/[$,\s]/g, "")))} a year`],
            ["Dates", `${day(input.requested_start)} to ${day(input.requested_end)}`],
            ["Worksite", input.worksite],
          ]}
        />
      </section>
      {importing && (
        <section>
          <div className="card-head">
            <h2>Where it is now</h2>
            <button type="button" className="link" onClick={() => onEdit(4)}>
              Change
            </button>
          </div>
          <Facts
            rows={[
              ["Stage", input.stage ? `${STAGE_ORDER_NUM[input.stage]}. ${STAGES[input.stage].label}` : "—"],
              ["Filed", day(input.filed_on)],
              ["Receipt", input.stage === "submitted_to_uscis" ? "Not yet" : `${input.receipt_number.toUpperCase()} · ${day(input.receipt_date)}`],
              ...(input.stage === "decision"
                ? ([["Decision", `${input.decision === "approved" ? "Approved" : "Denied"} on ${day(input.decision_date)}${input.decision === "approved" ? `, valid ${day(input.valid_from)} to ${day(input.valid_to)}` : ""}`]] as [string, string][])
                : []),
            ]}
          />
          <p className="fine">Its {lines.length} checklist lines come in as "Not needed (imported)": the documents were dealt with before.</p>
        </section>
      )}
      {!importing && (
      <section>
        <h2>Document checklist ({lines.length})</h2>
        <div className="checklist-preview">
          {(["applicant", "employer"] as const).map((who) => (
            <div key={who}>
              <h3 className="sub">From the {who}</h3>
              <ul>
                {lines
                  .filter((l) => l.uploaded_by === who)
                  .map((l) => (
                    <li key={l.slot}>{l.label}</li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
      )}
      {!importing && (
      <section className="wide invites">
        <h2>
          <Mail size={16} /> Invitations
        </h2>
        <ul>
          <li>
            <b>{name}</b> ({email}), to upload their documents
          </li>
          <li>
            <b>{e?.signatory}</b>
            {signatoryEmail ? ` (${signatoryEmail})` : ""}, {e?.signatory_title}, to upload the company's documents
          </li>
        </ul>
        <p className="fine">The sample app doesn't send email. Once sign-in is connected, these go out when the case is created.</p>
      </section>
      )}
    </div>
  );
}
