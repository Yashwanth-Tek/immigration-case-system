/** Opening a new case: what the form collects, what's wrong with it, and the case, checklist and timeline entry it
 * creates. Checklists come from the templates per visa type (state.templates; the admin can change them). */
import { type Applicant, APPLICANTS, type Case, EMPLOYERS, type Slot, type State, type Template, TODAY, type User, userById, USERS, type VisaType } from "./data";

export const VISA_HINTS: Record<VisaType, string> = {
  H1B_NEW: "A first H-1B with this employer, for someone in another status or outside the US",
  H1B_EXT: "More time in H-1B with the same employer. The applicant must be in the US in H-1B status",
  L1A: "A manager or executive moving from a related company abroad",
  O1A: "Extraordinary ability in science, business, education or athletics",
};

/** Statuses an applicant in the US is usually in when a petition is filed. */
export const US_STATUSES = ["F-1", "J-1", "H-1B", "L-1", "O-1", "Other"];

export type NewCaseInput = {
  employer_id: string;
  visa_type: VisaType | "";
  applicant_mode: "existing" | "new";
  applicant_id: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  email: string;
  phone: string;
  date_of_birth: string;
  citizenship: string;
  in_us: "" | "yes" | "no";
  current_status: string;
  attorney_id: string;
  paralegal_id: string;
  job_title: string;
  annual_wage: string;
  worksite: string;
  requested_start: string;
  requested_end: string;
  premium_processing: boolean;
};

export type Problems = Partial<Record<keyof NewCaseInput, string>>;

/** Who opens new cases: paralegals and the firm admin. */
export function canCreateCase(user: User): boolean {
  return user.role === "paralegal" || user.role === "firm_admin";
}

export function blankCase(me: User): NewCaseInput {
  return {
    employer_id: "",
    visa_type: "",
    applicant_mode: "new",
    applicant_id: "",
    first_name: "",
    middle_name: "",
    last_name: "",
    email: "",
    phone: "",
    date_of_birth: "",
    citizenship: "",
    in_us: "",
    current_status: "",
    attorney_id: "",
    paralegal_id: me.role === "paralegal" ? me.user_id : "",
    job_title: "",
    annual_wage: "",
    worksite: "",
    requested_start: "",
    requested_end: "",
    premium_processing: false,
  };
}

export function allApplicants(state: State): Applicant[] {
  return [...Object.values(APPLICANTS), ...state.addedApplicants].sort((x, y) => x.last_name.localeCompare(y.last_name));
}

/** IM- and the next number after the highest case so far. */
export function nextCaseId(state: State): string {
  const highest = Math.max(0, ...state.cases.map((c) => Number(c.case_id.replace(/\D/g, "")) || 0));
  return `IM-${String(highest + 1).padStart(4, "0")}`;
}

function nextApplicantId(state: State): string {
  const highest = Math.max(0, ...allApplicants(state).map((a) => Number(a.applicant_id.replace(/\D/g, "")) || 0));
  return `A${String(highest + 1).padStart(2, "0")}`;
}

/** Where the applicant is now, from the picked applicant or the form. Null until it's known. */
export function whereNow(input: NewCaseInput, state: State): { inUs: boolean; status: string } | null {
  if (input.applicant_mode === "existing") {
    const a = APPLICANTS[input.applicant_id] ?? state.addedApplicants.find((x) => x.applicant_id === input.applicant_id);
    return a ? { inUs: a.in_us, status: a.in_us ? a.current_status : "outside" } : null;
  }
  if (!input.in_us) return null;
  return { inUs: input.in_us === "yes", status: input.in_us === "yes" ? input.current_status : "outside" };
}

export type ChecklistLine = Omit<Slot, "case_id" | "status">;

/** The documents a case of this visa type needs. "Only if in the US" lines drop out for someone abroad, and
 * "two needed" lines become two slots. */
export function checklistFor(visa: VisaType, inUs: boolean, templates: Template[]): ChecklistLine[] {
  const lines: ChecklistLine[] = [];
  for (const t of templates.filter((x) => x.visa_type === visa)) {
    if (t.rule === "if_in_us" && !inUs) continue;
    if (t.rule === "required_x2") {
      for (const n of [1, 2]) lines.push({ slot: `${t.doc_type}_${n}`, doc_type: t.doc_type, label: `${t.label} ${n}`, uploaded_by: t.uploaded_by, rule: t.rule });
    } else {
      lines.push({ slot: t.doc_type, doc_type: t.doc_type, label: t.label, uploaded_by: t.uploaded_by, rule: t.rule });
    }
  }
  return lines;
}

export function requestedAction(visa: VisaType, inUs: boolean): string {
  if (visa === "H1B_EXT") return "extension";
  return inUs ? "change_of_status" : "consular_notification";
}

export function visaLabel(visa: VisaType, inUs: boolean, templates: Template[]): string {
  const label = templates.find((t) => t.visa_type === visa)?.visa_label ?? visa;
  return visa === "H1B_NEW" && !inUs ? "H-1B new petition (consular processing)" : label;
}

/** The day before the same date 3 years on: the longest first period for H-1B, L-1A and O-1A. */
export function defaultEnd(start: string): string {
  const [y, m, d] = start.split("-").map(Number);
  return new Date(Date.UTC(y + 3, m - 1, d - 1)).toISOString().slice(0, 10);
}

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

function yearsBefore(date: string, years: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y - years, m - 1, d)).toISOString().slice(0, 10);
}

/** What's wrong on one step of the form (1 employer and visa, 2 applicant, 3 team and petition). An imported case
 * can have a start date in the past. */
export function stepProblems(step: number, input: NewCaseInput, state: State, importing = false): Problems {
  const found: Problems = {};
  if (step === 1) {
    if (!EMPLOYERS[input.employer_id]) found.employer_id = "Pick the employer.";
    if (!input.visa_type) found.visa_type = "Pick the visa type.";
  }
  if (step === 2) {
    if (input.applicant_mode === "existing") {
      if (!input.applicant_id) found.applicant_id = "Pick the applicant.";
    } else {
      if (!input.first_name.trim()) found.first_name = "Enter the first name as on the passport.";
      if (!input.last_name.trim()) found.last_name = "Enter the last name as on the passport.";
      if (!isEmail(input.email)) found.email = "Enter an email address. The invitation goes there.";
      else if (allApplicants(state).some((a) => a.email.toLowerCase() === input.email.trim().toLowerCase()))
        found.email = "An applicant with this email is already in the system. Pick them under Existing applicant.";
      if (!isDate(input.date_of_birth)) found.date_of_birth = "Enter the date of birth.";
      else if (input.date_of_birth > yearsBefore(TODAY, 16) || input.date_of_birth < yearsBefore(TODAY, 90))
        found.date_of_birth = "Check the date of birth: the applicant should be between 16 and 90.";
      if (!input.citizenship.trim()) found.citizenship = "Enter the country of citizenship.";
      if (!input.in_us) found.in_us = "Say whether the applicant is in the US now.";
      else if (input.in_us === "yes" && !input.current_status) found.current_status = "Pick their current status.";
    }
    const where = whereNow(input, state);
    if (input.visa_type === "H1B_EXT" && where && (!where.inUs || where.status !== "H-1B")) {
      const key = input.applicant_mode === "existing" ? "applicant_id" : where.inUs ? "current_status" : "in_us";
      found[key] ??= "An H-1B extension needs the applicant in the US in H-1B status. Go back and pick H-1B new instead.";
    }
  }
  if (step === 3) {
    if (userById(input.attorney_id)?.role !== "attorney") found.attorney_id = "Pick the attorney.";
    if (userById(input.paralegal_id)?.role !== "paralegal") found.paralegal_id = "Pick the paralegal.";
    if (!input.job_title.trim()) found.job_title = "Enter the job title.";
    const wage = Number(input.annual_wage.replace(/[$,\s]/g, ""));
    if (!Number.isInteger(wage) || wage <= 0) found.annual_wage = "Enter the yearly wage in whole dollars, e.g. 125000.";
    if (!input.worksite.trim()) found.worksite = "Enter the worksite address.";
    if (!isDate(input.requested_start)) found.requested_start = "Enter the start date the employer wants.";
    else if (!importing && input.requested_start <= TODAY) found.requested_start = "The start date must be after today.";
    if (!isDate(input.requested_end)) found.requested_end = "Enter the end date.";
    else if (!found.requested_start && input.requested_end <= input.requested_start) found.requested_end = "The end date must be after the start date.";
    else if (!found.requested_start && input.requested_end > defaultEnd(input.requested_start)) found.requested_end = "The first period can't be longer than 3 years.";
  }
  return found;
}

export function allProblems(input: NewCaseInput, state: State, importing = false): Problems {
  return { ...stepProblems(1, input, state, importing), ...stepProblems(2, input, state, importing), ...stepProblems(3, input, state, importing) };
}

/** The applicant (and their sign-in, so they can use their own page) for a new case: the one picked, or a new one. */
export function applicantFor(input: NewCaseInput, state: State): { applicantId: string; added: Applicant[]; addedUsers: User[] } {
  if (input.applicant_mode === "existing") return { applicantId: input.applicant_id, added: [], addedUsers: [] };
  const where = whereNow(input, state)!;
  const applicantId = nextApplicantId(state);
  const applicant: Applicant = {
    applicant_id: applicantId,
    first_name: input.first_name.trim(),
    middle_name: input.middle_name.trim(),
    last_name: input.last_name.trim(),
    sex: "",
    date_of_birth: input.date_of_birth,
    city_of_birth: "",
    country_of_birth: "",
    citizenship: input.citizenship.trim(),
    email: input.email.trim(),
    phone: input.phone.trim(),
    passport_number: "",
    passport_country: "",
    passport_issue_date: "",
    passport_expiry_date: "",
    in_us: where.inUs,
    current_status: where.status,
    i94_number: "",
    last_entry_date: "",
    i94_admit_until: "",
    us_address: "",
    degree_level: "",
    degree_field: "",
    degree_institution: "",
    former_name: "",
  };
  const user: User = {
    user_id: `U-${applicantId}`,
    name: `${applicant.first_name} ${applicant.last_name}`,
    email: applicant.email,
    role: "applicant",
    title: "",
    employer_id: "",
    applicant_id: applicantId,
  };
  return { applicantId, added: [applicant], addedUsers: USERS.some((u) => u.user_id === user.user_id) ? [] : [user] };
}

/** Adds the case (at stage 1, waiting on uploads), its checklist, a new applicant if there is one, and the timeline
 * entry. Returns the state unchanged if the form still has problems. */
export function applyNewCase(state: State, input: NewCaseInput, caseId: string, user: User, at: string): State {
  if (Object.keys(allProblems(input, state)).length > 0 || state.cases.some((c) => c.case_id === caseId)) return state;
  const where = whereNow(input, state)!;
  const visa = input.visa_type as VisaType;
  const employer = EMPLOYERS[input.employer_id];

  const { applicantId, added, addedUsers } = applicantFor(input, state);

  const newCase: Case = {
    case_id: caseId,
    visa_type: visa,
    visa_label: visaLabel(visa, where.inUs, state.templates),
    form: "I-129",
    classification: visa.startsWith("H1B") ? "H-1B" : visa === "L1A" ? "L-1A" : "O-1A",
    applicant_id: applicantId,
    employer_id: input.employer_id,
    attorney_id: input.attorney_id,
    paralegal_id: input.paralegal_id,
    stage: "documents_intake",
    side_state: "",
    source: "new",
    opened_on: TODAY,
    stage_entered_on: TODAY,
    requested_action: requestedAction(visa, where.inUs),
    job_title: input.job_title.trim(),
    soc_code: "",
    annual_wage: Number(input.annual_wage.replace(/[$,\s]/g, "")),
    worksite: input.worksite.trim(),
    requested_start: input.requested_start,
    requested_end: input.requested_end,
    premium_processing: input.premium_processing,
    receipt_number: "",
    receipt_date: "",
    decision: "",
    decision_date: "",
    valid_from: "",
    valid_to: "",
    rfe_due: "",
    note: "",
  };

  return {
    ...state,
    cases: [...state.cases, newCase],
    addedApplicants: [...state.addedApplicants, ...added],
    addedUsers: [...state.addedUsers, ...addedUsers],
    checklist: [...state.checklist, ...checklistFor(visa, where.inUs, state.templates).map((line) => ({ ...line, case_id: caseId, status: "not_uploaded" as const }))],
    events: [
      ...state.events,
      {
        event_id: `EV-L${Date.now()}`,
        case_id: caseId,
        at,
        from_stage: "",
        to_stage: "documents_intake",
        actor_user_id: user.user_id,
        actor_role: user.role,
        note: `Case created; invitations emailed to applicant and employer (${employer.signatory}). Not sent in the sample app.`,
      },
    ],
  };
}
