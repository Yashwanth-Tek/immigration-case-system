/** The firm admin's screens: checklist templates per visa type, people, and employers. */
import { ArrowDown, ArrowUp, Building2, Check, ListChecks, Plus, Trash2, Users } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import {
  blankEmployer,
  cleanEmployerField,
  type EmployerInput,
  employerProblems,
  FIRM_DOMAIN,
  isAdmin,
  type PersonInput,
  personProblems,
  RULES,
  STAFF_ROLE_CHOICES,
  type TemplateLine,
  templateProblems,
  workload,
} from "../admin";
import { EMPLOYERS, type Role, ROLES, STAGES, type State, type User, USERS, type VisaType, VISA_TYPES } from "../data";
import { useStore } from "../store";

type Section = "checklists" | "people" | "employers";
const SECTIONS: { key: Section; label: string; icon: ReactNode }[] = [
  { key: "checklists", label: "Checklists", icon: <ListChecks size={15} /> },
  { key: "people", label: "People", icon: <Users size={15} /> },
  { key: "employers", label: "Employers", icon: <Building2 size={15} /> },
];

export default function Admin() {
  const { state, me } = useStore();
  const [params, setParams] = useSearchParams();
  const section = SECTIONS.find((s) => s.key === params.get("s"))?.key ?? "checklists";
  if (!isAdmin(me)) {
    return (
      <section className="card empty-page">
        <h1>Admin</h1>
        <p>Only the firm admin sees these screens. Switch "Working as" to Grace Lin to try them.</p>
        <Link to="/">Back to Home</Link>
      </section>
    );
  }
  return (
    <div className="admin">
      <h1>Admin</h1>
      <p className="muted">Checklists for new cases, the people who sign in, and the employers the firm files for. Changes stay in this browser.</p>
      <div className="page-tabs" role="tablist" aria-label="Admin">
        {SECTIONS.map((s) => (
          <button key={s.key} role="tab" aria-selected={section === s.key} className={section === s.key ? "on" : ""} onClick={() => setParams(s.key === "checklists" ? {} : { s: s.key }, { replace: true })}>
            {s.icon} {s.label}
          </button>
        ))}
      </div>
      {section === "checklists" && <Checklists state={state} />}
      {section === "people" && <People state={state} />}
      {section === "employers" && <Employers state={state} />}
    </div>
  );
}

// ---------------------------------------------------------------- checklists

function linesFor(state: State, visa: VisaType): TemplateLine[] {
  return state.templates.filter((t) => t.visa_type === visa).map((t) => ({ label: t.label, uploaded_by: t.uploaded_by, rule: t.rule, doc_type: t.doc_type }));
}

function Checklists({ state }: { state: State }) {
  const [visa, setVisa] = useState<VisaType>("H1B_NEW");
  return (
    <>
      <div className="segmented" role="group" aria-label="Visa type">
        {(Object.keys(VISA_TYPES) as VisaType[]).map((v) => (
          <button key={v} className={visa === v ? "on" : ""} aria-pressed={visa === v} onClick={() => setVisa(v)}>
            {VISA_TYPES[v]}
          </button>
        ))}
      </div>
      <TemplateEditor key={visa} visa={visa} initial={linesFor(state, visa)} label={state.templates.find((t) => t.visa_type === visa)?.visa_label ?? ""} />
    </>
  );
}

function TemplateEditor({ visa, initial, label }: { visa: VisaType; initial: TemplateLine[]; label: string }) {
  const { saveTemplate } = useStore();
  const [lines, setLines] = useState<TemplateLine[]>(initial);
  const [message, setMessage] = useState("");
  const [tried, setTried] = useState(false);
  const problems = templateProblems(lines);
  const changed = JSON.stringify(lines) !== JSON.stringify(initial);
  const update = (i: number, change: Partial<TemplateLine>) => {
    setMessage("");
    setLines((x) => x.map((l, j) => (j === i ? { ...l, ...change } : l)));
  };
  const move = (i: number, by: number) =>
    setLines((x) => {
      const next = [...x];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  const save = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (problems.length) return;
    if (saveTemplate(visa, lines)) {
      setTried(false);
      setMessage("Saved. Cases opened from now on use this checklist; cases already open keep theirs.");
    }
  };

  return (
    <form className="card template" onSubmit={save} noValidate>
      <div className="card-head">
        <h2>{label}</h2>
        <span className="muted">{lines.length} documents</span>
      </div>
      <table className="template-table">
        <thead>
          <tr>
            <th scope="col">Document</th>
            <th scope="col">Who uploads it</th>
            <th scope="col">When</th>
            <th scope="col">
              <span className="sr-only">Order and remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td>
                <input aria-label={`Document ${i + 1} name`} value={l.label} onChange={(ev) => update(i, { label: ev.target.value })} aria-invalid={tried && !l.label.trim() ? true : undefined} />
              </td>
              <td>
                <select aria-label={`Who uploads ${l.label || `document ${i + 1}`}`} value={l.uploaded_by} onChange={(ev) => update(i, { uploaded_by: ev.target.value as TemplateLine["uploaded_by"] })}>
                  <option value="applicant">Applicant</option>
                  <option value="employer">Employer</option>
                </select>
              </td>
              <td>
                <select aria-label={`When ${l.label || `document ${i + 1}`} is needed`} value={l.rule} onChange={(ev) => update(i, { rule: ev.target.value })}>
                  {Object.entries(RULES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </td>
              <td className="row-actions">
                <button type="button" className="icon-button" aria-label={`Move ${l.label} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp size={14} />
                </button>
                <button type="button" className="icon-button" aria-label={`Move ${l.label} down`} disabled={i === lines.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown size={14} />
                </button>
                <button type="button" className="icon-button" aria-label={`Remove ${l.label}`} onClick={() => setLines((x) => x.filter((_, j) => j !== i))}>
                  <Trash2 size={14} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="button secondary small" onClick={() => setLines((x) => [...x, { label: "", uploaded_by: "applicant", rule: "required" }])}>
        <Plus size={14} /> Add a document
      </button>
      {tried && problems.length > 0 && (
        <ul className="form-problems" role="alert">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <p className="saved" role="status">
        {message && (
          <>
            <Check size={14} /> {message}
          </>
        )}
      </p>
      <div className="row">
        <button type="button" className="button secondary" disabled={!changed} onClick={() => setLines(initial)}>
          Undo changes
        </button>
        <button type="submit" className="button" disabled={!changed}>
          Save checklist
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- people

const GROUP_ORDER: Role[] = ["firm_admin", "attorney", "paralegal", "employer_signatory", "applicant"];

function People({ state }: { state: State }) {
  const { addPerson } = useStore();
  const blank: PersonInput = { name: "", email: "", role: "", title: "" };
  const [p, setP] = useState<PersonInput>(blank);
  const [adding, setAdding] = useState(false);
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState<ReadonlySet<keyof PersonInput>>(new Set());
  const [message, setMessage] = useState("");
  const issues = personProblems(p);
  const shown = (key: keyof PersonInput) => (tried || touched.has(key)) && !!issues[key];
  /** What every control in the form gets: the error link and, on leaving it, its problem shown. */
  const checked = (key: keyof PersonInput) => ({
    id: `p-${key}`,
    onBlur: () => setTouched(new Set(touched).add(key)),
    "aria-invalid": shown(key) ? true : undefined,
    "aria-describedby": shown(key) ? `p-${key}-error` : undefined,
  });
  const close = () => {
    setP(blank);
    setTried(false);
    setTouched(new Set());
    setAdding(false);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(issues).length) return;
    if (addPerson(p)) {
      setMessage(`Added ${p.name.trim().replace(/\s+/g, " ")}. They can now be picked for cases and under "Working as".`);
      close();
    }
  };
  const err = (key: keyof PersonInput) =>
    shown(key) && (
      <small className="field-error" id={`p-${key}-error`}>
        {issues[key]}
      </small>
    );
  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>Add someone at the firm</h2>
          {!adding && (
            <button className="button small" onClick={() => setAdding(true)}>
              <Plus size={14} /> Add a person
            </button>
          )}
        </div>
        <p className="muted small">Applicants and employer signatories are added with their case or employer, and invited by email.</p>
        <p className="saved" role="status">
          {message && (
            <>
              <Check size={14} /> {message}
            </>
          )}
        </p>
        {adding && (
          <form className="uscis-form admin-form" onSubmit={submit} noValidate aria-label="Add a person">
            <div className="fields">
              <div className="field span-3">
                <label htmlFor="p-name">Name</label>
                <input {...checked("name")} autoFocus autoComplete="off" maxLength={60} value={p.name} onChange={(ev) => setP({ ...p, name: ev.target.value })} placeholder="First and last name" />
                {err("name")}
              </div>
              <div className="field span-3">
                <label htmlFor="p-email">Work email</label>
                <input
                  {...checked("email")}
                  type="email"
                  autoComplete="off"
                  maxLength={80}
                  value={p.email}
                  onChange={(ev) => setP({ ...p, email: ev.target.value.replace(/\s/g, "") })}
                  placeholder={`name@${FIRM_DOMAIN}`}
                />
                {err("email")}
              </div>
              <div className="field span-3">
                <label htmlFor="p-role">Role</label>
                <select {...checked("role")} value={p.role} onChange={(ev) => setP({ ...p, role: ev.target.value as Role })}>
                  <option value="">Pick one</option>
                  {STAFF_ROLE_CHOICES.map((r) => (
                    <option key={r} value={r}>
                      {ROLES[r].label}
                    </option>
                  ))}
                </select>
                {err("role")}
              </div>
              <div className="field span-3">
                <label htmlFor="p-title">Job title (optional)</label>
                <input {...checked("title")} autoComplete="off" maxLength={80} value={p.title} onChange={(ev) => setP({ ...p, title: ev.target.value })} placeholder="e.g. Senior Paralegal" />
                {err("title")}
              </div>
            </div>
            {tried && Object.keys(issues).length > 0 && <p className="form-problems">Correct the highlighted fields to add the person.</p>}
            <div className="row">
              <button type="button" className="button secondary small" onClick={close}>
                Cancel
              </button>
              <button type="submit" className="button small">
                Add person
              </button>
            </div>
          </form>
        )}
      </section>
      {GROUP_ORDER.map((role) => {
        const people = USERS.filter((u) => u.role === role);
        const staff = role === "firm_admin" || role === "attorney" || role === "paralegal";
        if (!staff) return <OutsidePeople key={role} role={role} people={people} state={state} />;
        return (
          <section key={role} className="card">
            <div className="card-head">
              <h2>{ROLES[role].group}</h2>
              <span className="muted">{people.length}</span>
            </div>
            <table className="people-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Title</th>
                  {staff && role !== "firm_admin" && <th scope="col">Open cases</th>}
                </tr>
              </thead>
              <tbody>
                {people.map((u) => (
                  <tr key={u.user_id}>
                    <td>
                      <b>{u.name}</b>
                      {state.addedUsers.some((x) => x.user_id === u.user_id) && <small className="muted"> · added here</small>}
                    </td>
                    <td>{u.email}</td>
                    <td>{u.title || "—"}</td>
                    {staff && role !== "firm_admin" && <td data-label="Open cases">{workload(state, u.user_id)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </>
  );
}

/** Employer signatories and applicants: many, and looked up one at a time, so a dropdown (A to Z) with the person's
 * details under it rather than a long table. */
function OutsidePeople({ role, people, state }: { role: Role; people: User[]; state: State }) {
  const [chosen, setChosen] = useState("");
  const sorted = [...people].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const current = sorted.find((u) => u.user_id === chosen) ?? sorted[0];
  const signatory = role === "employer_signatory";
  const pickId = `pick-${role}`;
  const cases = current ? state.cases.filter((c) => (signatory ? c.employer_id === current.employer_id : c.applicant_id === current.applicant_id)) : [];
  return (
    <section className="card person-pick">
      <div className="card-head">
        <h2>{ROLES[role].group}</h2>
        <span className="muted small">{sorted.length} in the system, A to Z</span>
      </div>
      {current ? (
        <>
          <label htmlFor={pickId}>{ROLES[role].label}</label>
          <select id={pickId} value={current.user_id} onChange={(ev) => setChosen(ev.target.value)}>
            {sorted.map((u) => (
              <option key={u.user_id} value={u.user_id}>
                {signatory ? `${u.name} · ${EMPLOYERS[u.employer_id]?.name ?? "no employer"}` : u.name}
              </option>
            ))}
          </select>
          <dl className="facts compact source-facts" aria-live="polite">
            <div>
              <dt>Email</dt>
              <dd>
                {current.email}
                {state.addedUsers.some((x) => x.user_id === current.user_id) && <small className="muted"> · added here</small>}
              </dd>
            </div>
            {signatory ? (
              <div>
                <dt>Employer</dt>
                <dd>
                  {EMPLOYERS[current.employer_id]?.name ?? "—"}
                  {current.title && <small className="muted block">{current.title}</small>}
                </dd>
              </div>
            ) : null}
            <div>
              <dt>{signatory ? "Employer's cases" : "Cases"}</dt>
              <dd>
                {cases.length === 0
                  ? "None yet"
                  : cases.map((c, i) => (
                      <span key={c.case_id}>
                        {i > 0 && ", "}
                        <Link to={`/cases/${c.case_id}`}>{c.case_id}</Link> <span className="muted small">({STAGES[c.stage].label})</span>
                      </span>
                    ))}
              </dd>
            </div>
          </dl>
        </>
      ) : (
        <p className="muted">None yet.</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- employers

type EmployerField = {
  key: keyof EmployerInput;
  label: string;
  span: 1 | 2 | 3 | 4 | 6; // of the form's six columns
  placeholder?: string;
  hint?: string;
  inputMode?: "numeric" | "tel" | "email" | "text";
  autoComplete?: string;
  maxLength?: number;
  multiline?: boolean;
};

// Sized to what each holds: a ZIP needs five digits, not a full row.
const EMPLOYER_FIELDS: EmployerField[] = [
  { key: "name", label: "Legal name", span: 6, autoComplete: "organization", maxLength: 200 },
  { key: "fein", label: "FEIN", span: 2, placeholder: "12-3456789", inputMode: "numeric", maxLength: 10 },
  { key: "naics", label: "NAICS code", span: 2, placeholder: "541511", inputMode: "numeric", maxLength: 6 },
  { key: "employees", label: "Employees in the US", span: 2, placeholder: "250", inputMode: "numeric", maxLength: 7 },
  { key: "address", label: "Street address", span: 6, placeholder: "400 Main Street\nSuite 210", autoComplete: "street-address", maxLength: 300, multiline: true },
  { key: "city", label: "City", span: 2, autoComplete: "address-level2", maxLength: 80 },
  { key: "state", label: "State", span: 1, placeholder: "IL", autoComplete: "address-level1", maxLength: 2 },
  { key: "zip", label: "ZIP code", span: 1, placeholder: "60601", inputMode: "numeric", autoComplete: "postal-code", maxLength: 5 },
  { key: "phone", label: "Phone (optional)", span: 2, placeholder: "(312) 555-0100", inputMode: "tel", autoComplete: "tel", maxLength: 14 },
  { key: "signatory", label: "Signatory's name", span: 3, placeholder: "First and last name", maxLength: 120 },
  { key: "signatory_title", label: "Signatory's title", span: 3, placeholder: "e.g. VP, People", maxLength: 120 },
  { key: "signatory_email", label: "Signatory's email", span: 4, placeholder: "name@company.com", inputMode: "email", autoComplete: "email", maxLength: 254 },
];

function Employers({ state }: { state: State }) {
  const { addEmployer } = useStore();
  const [e, setE] = useState<EmployerInput>(blankEmployer);
  const [adding, setAdding] = useState(false);
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState<ReadonlySet<keyof EmployerInput>>(new Set());
  const [message, setMessage] = useState("");
  const [chosen, setChosen] = useState(""); // an employer's name: names are unique
  const issues = employerProblems(e);
  const shown = (key: keyof EmployerInput) => (tried || touched.has(key)) && issues[key];
  const close = () => {
    setE(blankEmployer());
    setTried(false);
    setTouched(new Set());
    setAdding(false);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(issues).length) return;
    if (addEmployer(e)) {
      setMessage(`Added ${e.name.trim()}. It can now be picked on a new case, and ${e.signatory.trim()} can sign in.`);
      setChosen(e.name.trim());
      close();
    }
  };
  const employers = Object.entries(EMPLOYERS).sort(([, a], [, b]) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const current = employers.find(([, emp]) => emp.name === chosen) ?? employers[0];
  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>Add an employer</h2>
          {!adding && (
            <button className="button small" onClick={() => setAdding(true)}>
              <Plus size={14} /> Add an employer
            </button>
          )}
        </div>
        <p className="muted small">The petitioner on the I-129. Its signatory signs in to upload the company's documents and sign the petition.</p>
        <p className="saved" role="status">
          {message && (
            <>
              <Check size={14} /> {message}
            </>
          )}
        </p>
        {adding && (
          <form className="uscis-form admin-form" onSubmit={submit} noValidate aria-label="Add an employer">
            <div className="fields">
              {EMPLOYER_FIELDS.map((f, i) => {
                const props = {
                  id: `emp-${f.key}`,
                  autoFocus: i === 0,
                  value: e[f.key],
                  placeholder: f.placeholder,
                  inputMode: f.inputMode,
                  autoComplete: f.autoComplete,
                  maxLength: f.maxLength,
                  onBlur: () => setTouched(new Set(touched).add(f.key)),
                  "aria-invalid": shown(f.key) ? true : undefined,
                  "aria-describedby": shown(f.key) ? `emp-${f.key}-error` : undefined,
                };
                const change = (value: string) => setE({ ...e, [f.key]: cleanEmployerField(f.key, value) });
                return (
                  <div key={f.key} className={`field span-${f.span}`}>
                    <label htmlFor={props.id}>{f.label}</label>
                    {f.multiline ? (
                      <textarea {...props} rows={2} onChange={(ev) => change(ev.target.value)} />
                    ) : (
                      <input {...props} type={f.key === "signatory_email" ? "email" : "text"} onChange={(ev) => change(ev.target.value)} />
                    )}
                    {shown(f.key) && (
                      <small id={`emp-${f.key}-error`} className="field-error">
                        {issues[f.key]}
                      </small>
                    )}
                  </div>
                );
              })}
            </div>
            {tried && Object.keys(issues).length > 0 && <p className="form-problems">Correct the highlighted fields to add the employer.</p>}
            <div className="row">
              <button type="button" className="button secondary small" onClick={close}>
                Cancel
              </button>
              <button type="submit" className="button small">
                Add employer
              </button>
            </div>
          </form>
        )}
      </section>
      <section className="card employer-pick">
        <div className="card-head">
          <h2>Employers</h2>
          <span className="muted small">{employers.length} in the system, A to Z</span>
        </div>
        <label htmlFor="employer-pick">Employer</label>
        <select id="employer-pick" value={current?.[1].name ?? ""} onChange={(ev) => setChosen(ev.target.value)}>
          {employers.map(([id, emp]) => (
            <option key={id} value={emp.name}>
              {emp.name}
            </option>
          ))}
        </select>
        {current && <EmployerFacts id={current[0]} state={state} />}
      </section>
    </>
  );
}

function EmployerFacts({ id, state }: { id: string; state: State }) {
  const emp = EMPLOYERS[id];
  const cases = state.cases.filter((c) => c.employer_id === id);
  const open = cases.filter((c) => c.stage !== "decision").length;
  const signer = USERS.find((u) => u.role === "employer_signatory" && u.employer_id === id);
  return (
    <dl className="facts compact source-facts" aria-live="polite">
      <div>
        <dt>FEIN</dt>
        <dd>{emp.fein}</dd>
      </div>
      <div>
        <dt>Address</dt>
        <dd>
          {emp.address}, {emp.city}, {emp.state} {emp.zip}
        </dd>
      </div>
      {emp.phone && (
        <div>
          <dt>Phone</dt>
          <dd>{emp.phone}</dd>
        </div>
      )}
      <div>
        <dt>Employees</dt>
        <dd>{emp.employees.toLocaleString("en-US")}</dd>
      </div>
      <div>
        <dt>Signatory</dt>
        <dd>
          {emp.signatory}, {emp.signatory_title}
          {signer && <small className="muted block">{signer.email}</small>}
        </dd>
      </div>
      <div>
        <dt>Cases</dt>
        <dd>
          {cases.length ? (
            <Link to={`/cases?q=${encodeURIComponent(emp.name)}&closed=1`}>
              {open} open, {cases.length - open} decided
            </Link>
          ) : (
            "None yet"
          )}
        </dd>
      </div>
    </dl>
  );
}
