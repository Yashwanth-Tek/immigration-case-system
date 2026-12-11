/** The firm admin's screens (Phase 6): checklist templates per visa type, people, employers, and who works on a case.
 * Changes stay in this browser like everything else; templates only affect cases opened after the change. */
import { JOB_TEXT, NAME_TEXT, namePartsCapital, startsSmall } from "./checks";
import { type AddedEmployer, type Case, EMPLOYERS, FIRM, type Role, ROLES, type State, type Template, type User, USERS, userById, type VisaType } from "./data";

export function isAdmin(user: User): boolean {
  return user.role === "firm_admin";
}

export const RULES: Record<string, string> = {
  required: "Always",
  required_x2: "Two of them",
  if_in_us: "Only if in the US",
};

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

// ---------------------------------------------------------------- checklist templates

export type TemplateLine = { label: string; uploaded_by: "applicant" | "employer"; rule: string; doc_type?: string };

export function templateProblems(lines: TemplateLine[]): string[] {
  const found: string[] = [];
  if (lines.length === 0) found.push("A visa type needs at least one document.");
  if (lines.some((l) => !l.label.trim())) found.push("Every line needs a name.");
  const names = lines.map((l) => l.label.trim().toLowerCase()).filter(Boolean);
  if (new Set(names).size !== names.length) found.push("Two lines have the same name.");
  if (!lines.some((l) => l.uploaded_by === "applicant" && l.rule !== "if_in_us" && /passport/i.test(l.label)))
    found.push("Keep a passport line from the applicant: the I-129 draft reads the applicant's details from it.");
  return found;
}

/** Replaces one visa type's checklist. Existing doc types keep their key (the draft reads fields by it); new lines
 * get one from their name. */
export function applyTemplate(state: State, visa: VisaType, lines: TemplateLine[], user: User): State {
  if (!isAdmin(user) || templateProblems(lines).length) return state;
  const old = state.templates.filter((t) => t.visa_type === visa);
  const base = old[0];
  if (!base) return state;
  const used = new Set<string>();
  const next: Template[] = lines.map((l) => {
    let docType = l.doc_type || slug(l.label) || "document";
    while (used.has(docType)) docType = `${docType}_2`;
    used.add(docType);
    return { visa_type: visa, form: base.form, visa_label: base.visa_label, doc_type: docType, label: l.label.trim(), uploaded_by: l.uploaded_by, rule: l.rule };
  });
  // Keep the visa types in their order.
  const out: Template[] = [];
  let placed = false;
  for (const t of state.templates) {
    if (t.visa_type !== visa) out.push(t);
    else if (!placed) {
      out.push(...next);
      placed = true;
    }
  }
  return { ...state, templates: out };
}

// ---------------------------------------------------------------- people

export type PersonInput = { name: string; email: string; role: Role | ""; title: string };

export const STAFF_ROLE_CHOICES: Role[] = ["attorney", "paralegal", "firm_admin"];

export function personProblems(p: PersonInput): Partial<Record<keyof PersonInput, string>> {
  const found: Partial<Record<keyof PersonInput, string>> = {};
  const name = p.name.trim().replace(/\s+/g, " ");
  if (!name) found.name = "Enter their first and last name.";
  else if (!NAME_TEXT.test(name)) found.name = "Use letters only in the name, no numbers or symbols. Hyphens and apostrophes are fine.";
  else if (!name.includes(" ")) found.name = "Enter the first and last name, like Maria Silva.";
  else if (!namePartsCapital(name)) found.name = "Start the first and last name with capital letters, like Maria Silva.";
  const email = p.email.trim().toLowerCase();
  if (!email) found.email = "Enter their work email.";
  else if (!isEmail(email)) found.email = `Enter a whole email address, like name@${FIRM_DOMAIN}.`;
  else if (!email.endsWith(`@${FIRM_DOMAIN.toLowerCase()}`)) found.email = `Use their firm email, ending in @${FIRM_DOMAIN}.`;
  else if (USERS.some((u) => u.email.toLowerCase() === email)) found.email = "Someone already signs in with this email.";
  if (!STAFF_ROLE_CHOICES.includes(p.role as Role)) found.role = "Pick their role.";
  const title = p.title.trim();
  if (title && (!JOB_TEXT.test(title) || !/\p{L}/u.test(title))) found.title = "Use letters, numbers and simple punctuation in the job title, like Senior Paralegal.";
  else if (title && startsSmall(title)) found.title = "Start the job title with a capital letter, like Senior Paralegal.";
  return found;
}

export function applyAddPerson(state: State, p: PersonInput, user: User): State {
  if (!isAdmin(user) || Object.keys(personProblems(p)).length) return state;
  const highest = Math.max(0, ...USERS.map((u) => (/^U\d+$/.test(u.user_id) ? Number(u.user_id.slice(1)) : 0)));
  const person: User = {
    user_id: `U${String(highest + 1).padStart(2, "0")}`,
    name: p.name.trim().replace(/\s+/g, " "),
    email: p.email.trim().toLowerCase(),
    role: p.role as Role,
    title: p.title.trim() || ROLES[p.role as Role].label,
    employer_id: "",
    applicant_id: "",
  };
  return { ...state, addedUsers: [...state.addedUsers, person] };
}

/** Open cases per attorney and paralegal. */
export function workload(state: State, userId: string): number {
  return state.cases.filter((c) => c.stage !== "decision" && (c.attorney_id === userId || c.paralegal_id === userId)).length;
}

// ---------------------------------------------------------------- employers

export type EmployerInput = {
  name: string;
  fein: string;
  naics: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  employees: string;
  signatory: string;
  signatory_title: string;
  signatory_email: string;
};

export function blankEmployer(): EmployerInput {
  return { name: "", fein: "", naics: "", address: "", city: "", state: "", zip: "", phone: "", employees: "", signatory: "", signatory_title: "", signatory_email: "" };
}

/** USPS codes for the states, DC and the territories USCIS takes petitions from. */
export const US_STATES = new Set(
  ("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR " +
    "PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI").split(" "),
);
const NAME_CHARS = /^[\p{L}][\p{L} .,'&()-]*$/u; // letters, spaces and . , ' & ( ) -: no digits

/** What each employer field keeps as it's typed: digits only where only digits belong, the FEIN's hyphen added, the
 * state in capitals. Pasted text is cleaned the same way. */
export function cleanEmployerField(key: keyof EmployerInput, value: string): string {
  const digits = (max: number) => value.replace(/\D/g, "").slice(0, max);
  switch (key) {
    case "zip":
      return digits(5);
    case "naics":
      return digits(6);
    case "employees":
      return digits(7);
    case "fein": {
      const d = digits(9);
      return d.length > 2 ? `${d.slice(0, 2)}-${d.slice(2)}` : d;
    }
    case "phone": {
      const d = digits(10);
      if (d.length > 6) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
      if (d.length > 3) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
      return d;
    }
    case "state":
      return value.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase();
    default:
      return value;
  }
}

export function employerProblems(e: EmployerInput): Partial<Record<keyof EmployerInput, string>> {
  const found: Partial<Record<keyof EmployerInput, string>> = {};
  const name = e.name.trim();
  if (!name) found.name = "Enter the company's legal name.";
  else if (name.length < 2) found.name = "Enter the full legal name.";
  else if (Object.values(EMPLOYERS).some((x) => x.name.toLowerCase() === name.toLowerCase())) found.name = "This employer is already in the system.";
  if (!/^\d{2}-\d{7}$/.test(e.fein.trim())) found.fein = "Enter the 9-digit FEIN, like 12-3456789.";
  else if (Object.values(EMPLOYERS).some((x) => x.fein === e.fein.trim())) found.fein = "An employer with this FEIN is already in the system.";
  if (!/^\d{6}$/.test(e.naics.trim())) found.naics = "Enter the 6-digit NAICS code.";
  if (!e.address.trim()) found.address = "Enter the street address.";
  else if (!/\d/.test(e.address) || !/\p{L}/u.test(e.address)) found.address = "Enter a street number and name, like 400 Main Street.";
  if (!e.city.trim()) found.city = "Enter the city.";
  else if (!NAME_CHARS.test(e.city.trim())) found.city = "A city has letters only, no numbers.";
  else if (startsSmall(e.city)) found.city = "Start the city with a capital letter, like Chicago.";
  if (!/^[A-Z]{2}$/.test(e.state.trim())) found.state = "Enter the 2-letter state.";
  else if (!US_STATES.has(e.state.trim())) found.state = "Enter a US state code, like IL.";
  if (!/^\d{5}$/.test(e.zip.trim())) found.zip = "Enter the 5-digit ZIP code.";
  const phone = e.phone.replace(/\D/g, "");
  if (phone && phone.length !== 10) found.phone = "Enter a 10-digit US phone number, or leave it empty.";
  const employees = Number(e.employees.replace(/[,\s]/g, ""));
  if (!e.employees.trim() || !Number.isInteger(employees) || employees <= 0) found.employees = "Enter the number of employees in the US.";
  const signatory = e.signatory.trim();
  if (!signatory) found.signatory = "Enter the signatory's first and last name.";
  else if (!NAME_CHARS.test(signatory)) found.signatory = "A name has letters only, no numbers.";
  else if (!signatory.includes(" ")) found.signatory = "Enter the signatory's first and last name.";
  else if (!namePartsCapital(signatory)) found.signatory = "Start the first and last name with capital letters, like Rachel Owens.";
  if (!e.signatory_title.trim()) found.signatory_title = "Enter the signatory's job title.";
  else if (/\d/.test(e.signatory_title)) found.signatory_title = "A job title has no numbers.";
  else if (startsSmall(e.signatory_title)) found.signatory_title = "Start the job title with a capital letter, like HR Director.";
  if (!isEmail(e.signatory_email)) found.signatory_email = "Enter the signatory's email, like name@company.com. Their invitation goes there.";
  else if (USERS.some((u) => u.email.toLowerCase() === e.signatory_email.trim().toLowerCase())) found.signatory_email = "Someone already signs in with this email.";
  return found;
}

/** Adds the employer and its signatory (who signs in to upload the company's documents and sign the petition). */
export function applyAddEmployer(state: State, e: EmployerInput, user: User): State {
  if (!isAdmin(user) || Object.keys(employerProblems(e)).length) return state;
  const highest = Math.max(0, ...Object.keys(EMPLOYERS).map((id) => Number(id.replace(/\D/g, "")) || 0));
  const employerId = `E${String(highest + 1).padStart(2, "0")}`;
  const employer: AddedEmployer = {
    employer_id: employerId,
    name: e.name.trim(),
    fein: e.fein.trim(),
    naics: e.naics.trim(),
    address: e.address.trim().split(/\s*\n\s*/).filter(Boolean).join(", "), // the textarea's lines, as one line
    city: e.city.trim(),
    state: e.state.trim().toUpperCase(),
    zip: e.zip.trim(),
    phone: e.phone.trim(),
    signatory: e.signatory.trim(),
    signatory_title: e.signatory_title.trim(),
    employees: Number(e.employees.replace(/[,\s]/g, "")),
  };
  const signatory: User = {
    user_id: `U-${employerId}`,
    name: employer.signatory,
    email: e.signatory_email.trim(),
    role: "employer_signatory",
    title: employer.signatory_title,
    employer_id: employerId,
    applicant_id: "",
  };
  return { ...state, addedEmployers: [...state.addedEmployers, employer], addedUsers: [...state.addedUsers, signatory] };
}

// ---------------------------------------------------------------- who works on a case

/** The firm admin moves a case to another attorney or paralegal (e.g. someone is on leave). */
export function applyReassign(state: State, caseId: string, role: "attorney" | "paralegal", userId: string, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  const to = userById(userId);
  if (!c || !isAdmin(user) || !to || to.role !== role) return state;
  const key = role === "attorney" ? "attorney_id" : "paralegal_id";
  const from = c[key];
  if (from === userId) return state;
  const updated: Case = { ...c, [key]: userId };
  return {
    ...state,
    cases: state.cases.map((x) => (x === c ? updated : x)),
    // Envelopes still waiting for the old attorney's signature go to the new one.
    envelopes:
      role === "attorney"
        ? state.envelopes.map((e) => (e.case_id === caseId && e.signer_role === "attorney" && e.status === "sent" ? { ...e, signer_user_id: userId } : e))
        : state.envelopes,
    events: [
      ...state.events,
      {
        event_id: `EV-L${Date.now()}`,
        case_id: caseId,
        at,
        from_stage: c.stage,
        to_stage: c.stage,
        actor_user_id: user.user_id,
        actor_role: user.role,
        note: `${role === "attorney" ? "Attorney" : "Paralegal"} changed from ${userById(from)?.name ?? "—"} to ${to.name}`,
      },
    ],
  };
}

export const FIRM_DOMAIN = FIRM.email_domain;
