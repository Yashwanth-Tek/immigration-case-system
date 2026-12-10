/** The firm admin's screens: checklist templates per visa type, people, and employers. */
import { ArrowDown, ArrowUp, Building2, Check, ListChecks, Plus, Trash2, Users } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import {
  blankEmployer,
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
import { EMPLOYERS, type Role, ROLES, type State, USERS, type VisaType, VISA_TYPES } from "../data";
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
  const [message, setMessage] = useState("");
  const issues = personProblems(p);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(issues).length) return;
    if (addPerson(p)) {
      setMessage(`Added ${p.name.trim()}. They can now be picked for cases and under "Working as".`);
      setP(blank);
      setTried(false);
      setAdding(false);
    }
  };
  const err = (key: keyof PersonInput) => tried && issues[key] && <small className="field-error">{issues[key]}</small>;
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
          <form className="uscis-form" onSubmit={submit} noValidate aria-label="Add a person">
            <div className="fields">
              <div className="field">
                <label htmlFor="p-name">Name</label>
                <input id="p-name" autoFocus value={p.name} onChange={(ev) => setP({ ...p, name: ev.target.value })} aria-invalid={tried && !!issues.name ? true : undefined} />
                {err("name")}
              </div>
              <div className="field">
                <label htmlFor="p-email">Work email</label>
                <input id="p-email" type="email" value={p.email} onChange={(ev) => setP({ ...p, email: ev.target.value })} placeholder={`name@${FIRM_DOMAIN}`} aria-invalid={tried && !!issues.email ? true : undefined} />
                {err("email")}
              </div>
              <div className="field">
                <label htmlFor="p-role">Role</label>
                <select id="p-role" value={p.role} onChange={(ev) => setP({ ...p, role: ev.target.value as Role })} aria-invalid={tried && !!issues.role ? true : undefined}>
                  <option value="">Pick one</option>
                  {STAFF_ROLE_CHOICES.map((r) => (
                    <option key={r} value={r}>
                      {ROLES[r].label}
                    </option>
                  ))}
                </select>
                {err("role")}
              </div>
              <div className="field">
                <label htmlFor="p-title">Job title (optional)</label>
                <input id="p-title" value={p.title} onChange={(ev) => setP({ ...p, title: ev.target.value })} placeholder="e.g. Senior Paralegal" />
              </div>
            </div>
            <div className="row">
              <button type="button" className="button secondary small" onClick={() => setAdding(false)}>
                Cancel
              </button>
              <button type="submit" className="button small">
                Add
              </button>
            </div>
          </form>
        )}
      </section>
      {GROUP_ORDER.map((role) => {
        const people = USERS.filter((u) => u.role === role);
        const staff = role === "firm_admin" || role === "attorney" || role === "paralegal";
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
                  <th scope="col">{role === "employer_signatory" ? "Employer" : "Title"}</th>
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
                    <td>{role === "employer_signatory" ? EMPLOYERS[u.employer_id]?.name ?? "—" : u.title || "—"}</td>
                    {staff && role !== "firm_admin" && <td>{workload(state, u.user_id)}</td>}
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

// ---------------------------------------------------------------- employers

const EMPLOYER_FIELDS: { key: keyof EmployerInput; label: string; wide?: boolean; placeholder?: string }[] = [
  { key: "name", label: "Legal name", wide: true },
  { key: "fein", label: "FEIN", placeholder: "12-3456789" },
  { key: "naics", label: "NAICS code", placeholder: "541511" },
  { key: "address", label: "Street address", wide: true },
  { key: "city", label: "City" },
  { key: "state", label: "State", placeholder: "IL" },
  { key: "zip", label: "ZIP code" },
  { key: "phone", label: "Phone (optional)" },
  { key: "employees", label: "Employees in the US" },
  { key: "signatory", label: "Signatory's name" },
  { key: "signatory_title", label: "Signatory's title", placeholder: "e.g. VP, People" },
  { key: "signatory_email", label: "Signatory's email" },
];

function Employers({ state }: { state: State }) {
  const { addEmployer } = useStore();
  const [e, setE] = useState<EmployerInput>(blankEmployer);
  const [adding, setAdding] = useState(false);
  const [tried, setTried] = useState(false);
  const [message, setMessage] = useState("");
  const issues = employerProblems(e);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(issues).length) return;
    if (addEmployer(e)) {
      setMessage(`Added ${e.name.trim()}. It can now be picked on a new case, and ${e.signatory.trim()} can sign in.`);
      setE(blankEmployer());
      setTried(false);
      setAdding(false);
    }
  };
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
          <form className="uscis-form" onSubmit={submit} noValidate aria-label="Add an employer">
            <div className="fields">
              {EMPLOYER_FIELDS.map((f, i) => (
                <div key={f.key} className={f.wide ? "field wide" : "field"}>
                  <label htmlFor={`emp-${f.key}`}>{f.label}</label>
                  <input
                    id={`emp-${f.key}`}
                    autoFocus={i === 0}
                    value={e[f.key]}
                    placeholder={f.placeholder}
                    onChange={(ev) => setE({ ...e, [f.key]: ev.target.value })}
                    aria-invalid={tried && !!issues[f.key] ? true : undefined}
                  />
                  {tried && issues[f.key] && <small className="field-error">{issues[f.key]}</small>}
                </div>
              ))}
            </div>
            {tried && Object.keys(issues).length > 0 && <p className="form-problems">Correct the highlighted fields to add the employer.</p>}
            <div className="row">
              <button type="button" className="button secondary small" onClick={() => setAdding(false)}>
                Cancel
              </button>
              <button type="submit" className="button small">
                Add employer
              </button>
            </div>
          </form>
        )}
      </section>
      <div className="employer-grid">
        {Object.entries(EMPLOYERS).map(([id, emp]) => {
          const cases = state.cases.filter((c) => c.employer_id === id);
          const open = cases.filter((c) => c.stage !== "decision").length;
          const signer = USERS.find((u) => u.role === "employer_signatory" && u.employer_id === id);
          return (
            <section key={id} className="card">
              <h2>{emp.name}</h2>
              <dl className="facts compact source-facts">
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
            </section>
          );
        })}
      </div>
    </>
  );
}
