/** Engine mode's New case: a paralegal opens a case from a checklist that's on. The engine makes them its paralegal,
 * invites the applicant and the employer's signatory, and starts the case at Documents intake. */
import { ArrowLeft } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { shownDate, typedDate } from "../immigration/ui";
import { CASE_TYPES, type Checklist, createCase, type EcmUser, FIRM_GROUPS, listChecklists, listGroups, listUsers, type NewCase } from "./api";
import { nameFromEmail } from "./auth";
import { inDays, today } from "./cases";
import { fromEmployer } from "./checklists";
import { type Loaded, useSession } from "./session";

const ATTORNEYS = FIRM_GROUPS.find((g) => g.role === "attorney")!.name;
const CLASSIFICATION: Record<string, string> = { "h1b-new": "H-1B", "h1b-extension": "H-1B", l1a: "L-1A", o1a: "O-1A" };
/** How long the applicant and the employer get for their documents, unless the paralegal sets another date. */
const DUE_IN_DAYS = 14;

type Form = {
  checklist_id: string;
  employer_name: string;
  signatory_name: string;
  signatory_email: string;
  applicant_name: string;
  applicant_email: string;
  attorney_user_id: string;
  due: string;
  premium: boolean;
  job_title: string;
  soc_code: string;
  annual_wage: string;
  worksite: string;
  start: string;
  end: string;
};
type TextKey = Exclude<keyof Form, "premium">;
type Problems = Partial<Record<keyof Form, string>>;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const SOC = /^\d{2}-\d{4}(\.\d{2})?$/;
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** What stops the case being opened. The engine checks the same things; this says them beside the field. */
function check(f: Form): Problems {
  const found: Problems = {};
  if (!f.checklist_id) found.checklist_id = "Pick the visa type.";
  if (!f.employer_name.trim()) found.employer_name = "Enter the employer's name.";
  if (!f.signatory_name.trim()) found.signatory_name = "Enter the signatory's name, as they sign.";
  if (!EMAIL.test(f.signatory_email)) found.signatory_email = "Enter an email address, like name@example.com.";
  if (!f.applicant_name.trim()) found.applicant_name = "Enter the applicant's name, as on their passport.";
  if (!EMAIL.test(f.applicant_email)) found.applicant_email = "Enter an email address, like name@example.com.";
  else if (f.applicant_email.toLowerCase() === f.signatory_email.toLowerCase()) found.applicant_email = "Use a different address from the signatory's.";
  if (!f.attorney_user_id) found.attorney_user_id = "Pick the attorney.";
  if (!isDate(f.due) || f.due <= today()) found.due = "Enter a date after today, as MM/DD/YYYY.";
  if (f.soc_code && !SOC.test(f.soc_code)) found.soc_code = "Use the form 15-1252.";
  if (f.start && !isDate(f.start)) found.start = "Enter the date as MM/DD/YYYY.";
  if (f.end && !isDate(f.end)) found.end = "Enter the date as MM/DD/YYYY.";
  else if (isDate(f.start) && isDate(f.end) && f.end <= f.start) found.end = "The end date must be after the start date.";
  return found;
}

export default function EngineNewCase() {
  const { roles, me, name, token } = useSession();
  const navigate = useNavigate();
  const paralegal = roles.includes("paralegal");
  const [lists, setLists] = useState<Loaded<Checklist[]>>({ state: "loading" });
  const [attorneys, setAttorneys] = useState<Loaded<EcmUser[]>>({ state: "loading" });
  const [form, setForm] = useState<Form>({
    checklist_id: "",
    employer_name: "",
    signatory_name: "",
    signatory_email: "",
    applicant_name: "",
    applicant_email: "",
    attorney_user_id: "",
    due: inDays(DUE_IN_DAYS),
    premium: false,
    job_title: "",
    soc_code: "",
    annual_wage: "",
    worksite: "",
    start: "",
    end: "",
  });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    if (!paralegal) return;
    let live = true;
    token()
      .then(listChecklists)
      .then(
        (value) => live && setLists({ state: "ok", value: value.filter((c) => c.active) }),
        (error: Error) => live && setLists({ state: "failed", problem: error.message }),
      );
    token()
      .then(async (t) => {
        const [groups, users] = await Promise.all([listGroups(t), listUsers(t)]);
        const members = groups.find((g) => g.name === ATTORNEYS)?.member_ids ?? [];
        return users.filter((u) => members.includes(u.id) && u.type === "person" && u.status === "active");
      })
      .then(
        (value) => {
          if (!live) return;
          setAttorneys({ state: "ok", value });
          if (value.length === 1) setForm((f) => ({ ...f, attorney_user_id: f.attorney_user_id || value[0].id }));
        },
        (error: Error) => live && setAttorneys({ state: "failed", problem: error.message }),
      );
    return () => {
      live = false;
    };
  }, [paralegal, token]);

  const head = (
    <>
      <Link to="/cases" className="back">
        <ArrowLeft size={15} /> Cases
      </Link>
      <h1>New case</h1>
    </>
  );

  if (!paralegal) {
    return (
      <div className="new-case">
        {head}
        <p className="card empty-page">
          Paralegals open new cases. {roles.includes("firm_admin") ? "Add yourself to Paralegals under Admin to open one." : "A firm admin adds you to Paralegals."}
        </p>
      </div>
    );
  }
  if (lists.state !== "ok" || lists.value.length === 0) {
    return (
      <div className="new-case">
        {head}
        {lists.state === "loading" ? (
          <p className="card" role="status">
            Loading the case types…
          </p>
        ) : lists.state === "failed" ? (
          <p className="alert red" role="alert">
            {lists.problem}
          </p>
        ) : (
          <p className="card empty-page">
            No case type can be opened yet: none has a checklist that's on.{" "}
            {roles.includes("firm_admin") ? (
              <>
                Set them up under <Link to="/admin">Admin</Link>, Checklists.
              </>
            ) : (
              "A firm admin sets them up under Admin, Checklists."
            )}
          </p>
        )}
      </div>
    );
  }

  const problems = check(form);
  const err = (key: keyof Form) => (tried ? problems[key] : undefined);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const picked = lists.value.find((c) => c.id === form.checklist_id);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    setFailed("");
    if (Object.keys(problems).length > 0 || !picked) return;
    const details: NewCase["details"] = { petition: picked.name, classification: CLASSIFICATION[picked.case_type] };
    if (form.job_title.trim()) details.job_title = form.job_title.trim();
    if (form.soc_code) details.soc_code = form.soc_code;
    if (form.annual_wage.trim()) details.annual_wage = form.annual_wage.trim();
    if (form.worksite.trim()) details.worksite = form.worksite.trim();
    if (form.start) details.start_date = form.start;
    if (form.end) details.end_date = form.end;
    setBusy(true);
    try {
      const made = await createCase(await token(), {
        checklist_id: picked.id,
        applicant: { email: form.applicant_email, name: form.applicant_name.trim() },
        employer_name: form.employer_name.trim(),
        signatory: { email: form.signatory_email, name: form.signatory_name.trim() },
        attorney_user_id: form.attorney_user_id,
        // The end of that day, so the date in the emails is the date typed here.
        due_at: `${form.due}T23:59:00Z`,
        premium_processing: form.premium,
        details,
      });
      navigate(`/cases?case=${made.case_number}`);
    } catch (error) {
      setFailed((error as Error).message);
      setBusy(false);
    }
  };

  const text = (key: TextKey, label: string, more: { hint?: string; email?: boolean; date?: boolean; wide?: boolean; placeholder?: string; max?: number } = {}) => (
    <Field id={`nc-${key}`} label={label} error={err(key)} hint={more.hint} wide={more.wide}>
      <input
        id={`nc-${key}`}
        type={more.email ? "email" : "text"}
        inputMode={more.date ? "numeric" : undefined}
        autoComplete="off"
        maxLength={more.max ?? (more.date ? 10 : 200)}
        placeholder={more.date ? "MM/DD/YYYY" : more.placeholder}
        value={more.date ? shownDate(form[key]) : form[key]}
        onChange={(e) => set(key, more.date ? typedDate(e.target.value) : more.email ? e.target.value.replace(/\s/g, "") : e.target.value)}
        aria-invalid={err(key) ? true : undefined}
        aria-describedby={err(key) ? `nc-${key}-error` : undefined}
      />
    </Field>
  );

  return (
    <div className="new-case">
      {head}
      <p className="muted">
        The case opens at stage 1, Documents intake. The applicant and the employer's signatory are invited by email to upload their documents.
      </p>
      <form className="card case-form" onSubmit={(e) => void submit(e)} noValidate aria-label="New case">
        <section aria-labelledby="nc-visa-title">
          <div className="card-head">
            <h2 id="nc-visa-title">Visa type</h2>
          </div>
          <div className="fields">
            <Field id="nc-checklist_id" label="Visa type" error={err("checklist_id")}>
              <select
                id="nc-checklist_id"
                value={form.checklist_id}
                onChange={(e) => set("checklist_id", e.target.value)}
                aria-invalid={err("checklist_id") ? true : undefined}
                aria-describedby={err("checklist_id") ? "nc-checklist_id-error" : undefined}
              >
                <option value="">Pick the visa type</option>
                {lists.value.map((c) => (
                  <option key={c.id} value={c.id}>
                    {CASE_TYPES[c.case_type] ?? c.case_type}
                  </option>
                ))}
              </select>
            </Field>
            {text("due", "Documents due", { date: true, hint: `${DUE_IN_DAYS} days from today unless you change it.` })}
            <div className="field">
              <span className="label-like">Filing</span>
              <label className="check">
                <input type="checkbox" checked={form.premium} onChange={(e) => set("premium", e.target.checked)} /> Premium processing
              </label>
            </div>
            {picked && (
              <div className="field wide">
                <span className="label-like">
                  Documents this case asks for ({picked.items.length}): {picked.name}
                </span>
                <div className="checklist-preview">
                  <DocumentList title="From the applicant" items={picked.items.filter((item) => !fromEmployer(item))} />
                  <DocumentList title="From the employer" items={picked.items.filter(fromEmployer)} />
                </div>
              </div>
            )}
          </div>
        </section>

        <section aria-labelledby="nc-employer-title">
          <div className="card-head">
            <h2 id="nc-employer-title">Employer (the petitioner)</h2>
          </div>
          <div className="fields">
            {text("employer_name", "Employer name")}
            {text("signatory_name", "Signatory's full name", { hint: "As they sign: they type it to sign." })}
            {text("signatory_email", "Signatory's email (the invitation goes here)", { email: true, max: 254 })}
          </div>
        </section>

        <section aria-labelledby="nc-applicant-title">
          <div className="card-head">
            <h2 id="nc-applicant-title">Applicant</h2>
          </div>
          <div className="fields">
            {text("applicant_name", "Applicant's full name", { hint: "As on their passport: they type it to sign." })}
            {text("applicant_email", "Applicant's email (the invitation goes here)", { email: true, max: 254 })}
          </div>
        </section>

        <section aria-labelledby="nc-team-title">
          <div className="card-head">
            <h2 id="nc-team-title">Team</h2>
          </div>
          <div className="fields">
            <div className="field">
              <span className="label-like">Paralegal</span>
              <span>{name} (you)</span>
              <small className="muted">Whoever opens the case is its paralegal.</small>
            </div>
            <Field
              id="nc-attorney_user_id"
              label="Attorney"
              error={attorneys.state === "failed" ? `The attorneys couldn't be loaded. ${attorneys.problem}` : err("attorney_user_id")}
              hint={attorneys.state === "ok" && attorneys.value.length === 0 ? "Nobody is in Attorneys yet. A firm admin adds them under Admin." : "Approves the I-129 draft and signs."}
            >
              <select
                id="nc-attorney_user_id"
                value={form.attorney_user_id}
                onChange={(e) => set("attorney_user_id", e.target.value)}
                disabled={attorneys.state !== "ok"}
                aria-invalid={err("attorney_user_id") ? true : undefined}
                aria-describedby={err("attorney_user_id") || attorneys.state === "failed" ? "nc-attorney_user_id-error" : undefined}
              >
                <option value="">{attorneys.state === "loading" ? "Loading…" : "Pick the attorney"}</option>
                {attorneys.state === "ok" &&
                  attorneys.value.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.display_name?.trim() || nameFromEmail(u.email)}
                      {u.id === me.user_id ? " (you)" : ""}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
        </section>

        <section aria-labelledby="nc-petition-title">
          <div className="card-head">
            <h2 id="nc-petition-title">Petition details</h2>
            <span className="muted small">Optional. Anything left out shows as a gap on the I-129 draft.</span>
          </div>
          <div className="fields">
            {text("job_title", "Job title")}
            {text("soc_code", "SOC code", { placeholder: "15-1252", max: 10 })}
            {text("annual_wage", "Yearly wage (USD)", { max: 30 })}
            {text("start", "Requested start", { date: true })}
            {text("end", "Requested end", { date: true })}
            {text("worksite", "Worksite address", { wide: true, max: 300 })}
          </div>
        </section>

        {tried && Object.keys(problems).length > 0 && (
          <p className="form-problems" role="alert">
            Correct the highlighted fields to go on.
          </p>
        )}
        {failed && (
          <p className="alert red" role="alert">
            <span>
              <b>The case wasn't opened.</b> {failed}
            </span>
          </p>
        )}
        <div className="wizard-nav">
          <Link to="/cases" className="button secondary">
            Cancel
          </Link>
          <button className="button" type="submit" disabled={busy}>
            {busy ? "Opening the case…" : "Open the case"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Field({ id, label, error, hint, wide, children }: { id: string; label: string; error?: string; hint?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "field wide" : "field"}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <small className="field-error" id={`${id}-error`}>
          {error}
        </small>
      ) : (
        hint && <small className="muted">{hint}</small>
      )}
    </div>
  );
}

function DocumentList({ title, items }: { title: string; items: { label: string; required: boolean }[] }) {
  return (
    <div>
      <b>
        {title} ({items.length})
      </b>
      {items.length === 0 ? (
        <p className="muted">Nothing.</p>
      ) : (
        <ul>
          {items.map((item, i) => (
            <li key={`${item.label}-${i}`}>
              {item.label}
              {!item.required && <span className="muted"> (optional)</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
