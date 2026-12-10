/** The I-129 draft: its fields and where each comes from, the cross-checks against the documents (re-run on every
 * change), and what still stops it going for review. Sample drafts come from dummy-data/data/form_drafts.json;
 * new ones are filled from the case, the employer, the applicant record and the fields read from documents. */
import { type Applicant, applicantOf, type Case, type CaseDoc, type CrossCheck, EMPLOYERS, type FormDraft, type State, TODAY } from "./data";

export type FieldValue = string | number | boolean;

type Source =
  | { from: "doc"; doc_type: string; field: string; fallback?: (ctx: Ctx) => FieldValue }
  | { from: "case" | "employer" | "applicant"; value: (ctx: Ctx) => FieldValue };

type Ctx = { c: Case; a: Applicant | undefined };

export type FieldDef = {
  key: string;
  label: string;
  group: string;
  source: Source;
  type?: "date" | "number";
  /** Can be left blank. "abroad": blank is fine when the applicant is outside the US. */
  optional?: true | "abroad";
};

const employer = (ctx: Ctx) => EMPLOYERS[ctx.c.employer_id];

const BASIS: Record<string, string> = { H1B_EXT: "continuation_same_employer" };

export const FIELDS: FieldDef[] = [
  { key: "petitioner_name", label: "Petitioner name", group: "Petitioner", source: { from: "employer", value: (x) => employer(x)?.name ?? "" } },
  { key: "petitioner_fein", label: "FEIN", group: "Petitioner", source: { from: "employer", value: (x) => employer(x)?.fein ?? "" } },
  {
    key: "petitioner_address",
    label: "Address",
    group: "Petitioner",
    source: { from: "employer", value: (x) => (employer(x) ? `${employer(x).address}, ${employer(x).city}, ${employer(x).state} ${employer(x).zip}` : "") },
  },
  { key: "petitioner_naics", label: "NAICS code", group: "Petitioner", source: { from: "employer", value: (x) => employer(x)?.naics ?? "" } },
  { key: "petitioner_employees", label: "Employees in the US", group: "Petitioner", type: "number", source: { from: "employer", value: (x) => employer(x)?.employees ?? "" } },
  { key: "signatory_name", label: "Signatory", group: "Petitioner", source: { from: "employer", value: (x) => employer(x)?.signatory ?? "" } },
  { key: "signatory_title", label: "Signatory title", group: "Petitioner", source: { from: "employer", value: (x) => employer(x)?.signatory_title ?? "" } },

  { key: "classification", label: "Classification", group: "Petition", source: { from: "case", value: (x) => x.c.classification } },
  { key: "basis", label: "Basis for classification", group: "Petition", source: { from: "case", value: (x) => BASIS[x.c.visa_type] ?? "new_employment" } },
  { key: "requested_action", label: "Requested action", group: "Petition", source: { from: "case", value: (x) => x.c.requested_action } },

  { key: "beneficiary_family_name", label: "Family name", group: "Beneficiary", source: { from: "doc", doc_type: "passport", field: "surname", fallback: (x) => x.a?.last_name ?? "" } },
  { key: "beneficiary_given_name", label: "Given name", group: "Beneficiary", source: { from: "doc", doc_type: "passport", field: "given_names", fallback: (x) => x.a?.first_name ?? "" } },
  { key: "beneficiary_middle_name", label: "Middle name", group: "Beneficiary", optional: true, source: { from: "applicant", value: (x) => x.a?.middle_name ?? "" } },
  { key: "beneficiary_former_name", label: "Former name", group: "Beneficiary", optional: true, source: { from: "applicant", value: (x) => x.a?.former_name ?? "" } },
  { key: "date_of_birth", label: "Date of birth", group: "Beneficiary", type: "date", source: { from: "doc", doc_type: "passport", field: "date_of_birth", fallback: (x) => x.a?.date_of_birth ?? "" } },
  { key: "sex", label: "Sex", group: "Beneficiary", source: { from: "doc", doc_type: "passport", field: "sex" } },
  { key: "city_of_birth", label: "City of birth", group: "Beneficiary", source: { from: "doc", doc_type: "passport", field: "place_of_birth" } },
  { key: "country_of_birth", label: "Country of birth", group: "Beneficiary", source: { from: "applicant", value: (x) => x.a?.country_of_birth ?? "" } },
  { key: "country_of_citizenship", label: "Country of citizenship", group: "Beneficiary", source: { from: "doc", doc_type: "passport", field: "nationality", fallback: (x) => x.a?.citizenship ?? "" } },
  { key: "us_address", label: "US address", group: "Beneficiary", optional: "abroad", source: { from: "applicant", value: (x) => x.a?.us_address ?? "" } },

  { key: "passport_number", label: "Passport number", group: "Passport and travel", source: { from: "doc", doc_type: "passport", field: "passport_number" } },
  { key: "passport_country", label: "Passport country", group: "Passport and travel", source: { from: "doc", doc_type: "passport", field: "nationality", fallback: (x) => x.a?.citizenship ?? "" } },
  { key: "passport_expiry_date", label: "Passport expires", group: "Passport and travel", type: "date", source: { from: "doc", doc_type: "passport", field: "date_of_expiry" } },
  { key: "i94_number", label: "I-94 number", group: "Passport and travel", optional: "abroad", source: { from: "doc", doc_type: "i94", field: "admission_record_number" } },
  { key: "last_arrival_date", label: "Last arrival", group: "Passport and travel", type: "date", optional: "abroad", source: { from: "doc", doc_type: "i94", field: "most_recent_entry" } },
  { key: "current_status", label: "Current status", group: "Passport and travel", optional: "abroad", source: { from: "doc", doc_type: "i94", field: "class_of_admission" } },
  { key: "status_expires", label: "Status expires", group: "Passport and travel", optional: "abroad", source: { from: "doc", doc_type: "i94", field: "admit_until" } },

  { key: "job_title", label: "Job title", group: "Job and dates", source: { from: "doc", doc_type: "offer_letter", field: "job_title", fallback: (x) => x.c.job_title } },
  { key: "soc_code", label: "SOC code", group: "Job and dates", source: { from: "case", value: (x) => x.c.soc_code } },
  { key: "annual_wage", label: "Yearly wage (USD)", group: "Job and dates", type: "number", source: { from: "doc", doc_type: "offer_letter", field: "annual_salary", fallback: (x) => x.c.annual_wage } },
  { key: "worksite", label: "Worksite", group: "Job and dates", source: { from: "doc", doc_type: "offer_letter", field: "worksite", fallback: (x) => x.c.worksite } },
  { key: "requested_start", label: "Requested start", group: "Job and dates", type: "date", source: { from: "case", value: (x) => x.c.requested_start } },
  { key: "requested_end", label: "Requested end", group: "Job and dates", type: "date", source: { from: "case", value: (x) => x.c.requested_end } },
];

export const FIELD_GROUPS = [...new Set(FIELDS.map((f) => f.group))];

export const SOURCE_LABEL: Record<string, string> = { case: "Case", employer: "Employer record", applicant: "Applicant record" };

export const CHECK_LABELS: Record<string, string> = {
  name_passport_vs_degree: "Name, passport vs degree",
  dob_draft_vs_passport: "Date of birth, draft vs passport",
  passport_number_passport_vs_i94: "Passport number, passport vs I-94",
  status_valid_on_filing: "Status valid on filing",
  passport_valid_6_months_past_start: "Passport valid 6 months past start",
  wage_offer_vs_draft: "Wage, offer letter vs draft",
};

// ---------------------------------------------------------------- lookups

export function latestDraft(c: Case, state: State): FormDraft | null {
  return state.drafts.filter((d) => d.case_id === c.case_id).sort((x, y) => y.version - x.version)[0] ?? null;
}

/** The document a field is read from: an accepted one first, else one waiting for review. Rejected files don't count. */
export function sourceDoc(c: Case, state: State, docType: string): CaseDoc | undefined {
  const docs = state.docs.filter((d) => d.case_id === c.case_id && d.doc_type === docType);
  return docs.find((d) => d.expected_status === "accepted") ?? docs.filter((d) => d.expected_status === "needs_review").pop();
}

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());
const STATUS_CODES: Record<string, string> = { F1: "F-1", J1: "J-1", H1B: "H-1B", L1: "L-1", L1A: "L-1A", O1: "O-1", B1: "B-1", B2: "B-2" };

/** A value read from a document, written the way the form wants it (names in title case, F1 as F-1). */
function fromDoc(field: string, raw: FieldValue): FieldValue {
  if (typeof raw !== "string") return raw;
  if (["surname", "given_names", "nationality", "place_of_birth"].includes(field)) return titleCase(raw);
  if (field === "class_of_admission") return STATUS_CODES[raw] ?? raw;
  return raw;
}

/** What the source says for a field (the document's value, or the case/employer/applicant record). */
export function sourceValue(def: FieldDef, c: Case, state: State): { value: FieldValue; doc?: CaseDoc; read: boolean } {
  const ctx: Ctx = { c, a: applicantOf(state, c.applicant_id) };
  const s = def.source;
  if (s.from !== "doc") return { value: s.value(ctx), read: true };
  const doc = sourceDoc(c, state, s.doc_type);
  const raw = doc?.fields?.[s.field];
  if (raw !== undefined && raw !== "") return { value: fromDoc(s.field, raw), doc, read: true };
  return { value: s.fallback ? s.fallback(ctx) : "", doc, read: false };
}

const norm = (v: FieldValue | undefined) =>
  String(v ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

/** Whether the draft's value matches what the source document says (null if there's nothing to compare). */
export function matchesSource(def: FieldDef, value: FieldValue, c: Case, state: State): boolean | null {
  if (def.source.from !== "doc") return null;
  const src = sourceValue(def, c, state);
  if (!src.read) return null;
  return norm(src.value) === norm(value);
}

function inUs(c: Case, state: State): boolean {
  return applicantOf(state, c.applicant_id)?.in_us ?? false;
}

export function isRequired(def: FieldDef, c: Case, state: State): boolean {
  if (def.optional === true) return false;
  if (def.optional === "abroad") return inUs(c, state);
  return true;
}

// ---------------------------------------------------------------- cross-checks

function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + months, d)).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

const isDate = (v: FieldValue | undefined): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const nameKey = (s: string) => norm(s.split(/\s+/).sort().join(""));

/** The six cross-checks, run on the draft's current values. A check is left out when the document it needs isn't
 * on the case (an extension has no degree, someone abroad has no I-94). */
export function crossChecks(c: Case, state: State, fields: Record<string, FieldValue>): CrossCheck[] {
  const found: CrossCheck[] = [];
  const doc = (type: string) => sourceDoc(c, state, type);
  const passport = doc("passport");
  const unread = (check: string, what: string) => found.push({ check, result: "warn", detail: `Can't check yet: nothing has been read from the ${what}` });

  const degree = doc("degree");
  if (degree && passport) {
    const holder = String(degree.fields?.holder_name ?? "");
    const onPassport = `${passport.fields?.given_names ?? ""} ${passport.fields?.surname ?? ""}`.trim();
    if (!holder || !onPassport) unread("name_passport_vs_degree", !holder ? "degree" : "passport");
    else if (nameKey(holder) === nameKey(onPassport)) found.push({ check: "name_passport_vs_degree", result: "pass", detail: "Same name on both" });
    else if (nameKey(holder) === nameKey(String(fields.beneficiary_former_name ?? "")))
      found.push({ check: "name_passport_vs_degree", result: "fail", detail: `Degree shows former name ${holder}; needs a name-change document` });
    else found.push({ check: "name_passport_vs_degree", result: "fail", detail: `Degree: ${holder}; passport: ${titleCase(onPassport)}` });
  }

  if (passport) {
    const onPassport = passport.fields?.date_of_birth;
    if (!isDate(onPassport)) unread("dob_draft_vs_passport", "passport");
    else if (fields.date_of_birth === onPassport) found.push({ check: "dob_draft_vs_passport", result: "pass", detail: "Matches the passport" });
    else found.push({ check: "dob_draft_vs_passport", result: "fail", detail: `Draft ${fields.date_of_birth || "blank"} vs passport ${onPassport}` });
  }

  const i94 = doc("i94");
  if (i94 && passport) {
    const a = passport.fields?.passport_number;
    const b = i94.fields?.document_number;
    if (!a || !b) unread("passport_number_passport_vs_i94", !a ? "passport" : "I-94");
    else if (norm(a) === norm(b)) found.push({ check: "passport_number_passport_vs_i94", result: "pass", detail: "Same number on both" });
    else found.push({ check: "passport_number_passport_vs_i94", result: "fail", detail: `Passport ${a} vs I-94 ${b}` });
  }

  if (inUs(c, state)) {
    const until = fields.status_expires;
    // Older sample records may have a receipt date but no filing date.
    const filing = c.filed_on || c.receipt_date || TODAY;
    if (until === "D/S") found.push({ check: "status_valid_on_filing", result: "pass", detail: "Duration of status (D/S)" });
    else if (!isDate(until)) found.push({ check: "status_valid_on_filing", result: "warn", detail: "No status end date on the draft" });
    else if (until < filing) found.push({ check: "status_valid_on_filing", result: "fail", detail: `I-94 admit-until ${until} has passed` });
    else if (daysBetween(filing, until) <= 90) found.push({ check: "status_valid_on_filing", result: "warn", detail: `I-94 admit-until ${until}: file before this date` });
    else found.push({ check: "status_valid_on_filing", result: "pass", detail: `Valid until ${until}` });
  }

  if (passport) {
    const expiry = fields.passport_expiry_date;
    const start = fields.requested_start;
    if (!isDate(expiry) || !isDate(start)) found.push({ check: "passport_valid_6_months_past_start", result: "warn", detail: "Passport expiry or start date missing on the draft" });
    else if (expiry >= addMonths(start, 6)) found.push({ check: "passport_valid_6_months_past_start", result: "pass", detail: `Expires ${expiry}` });
    else found.push({ check: "passport_valid_6_months_past_start", result: "fail", detail: `Passport expires ${expiry}; requested start ${start}` });
  }

  const offer = doc("offer_letter");
  if (offer) {
    const salary = offer.fields?.annual_salary;
    if (salary === undefined || salary === "") unread("wage_offer_vs_draft", "offer letter");
    else if (Number(salary) === Number(fields.annual_wage)) found.push({ check: "wage_offer_vs_draft", result: "pass", detail: "Same as the offer letter" });
    else found.push({ check: "wage_offer_vs_draft", result: "fail", detail: `Draft ${fields.annual_wage || "blank"} vs offer letter ${salary}` });
  }
  return found;
}

/** Checks on the latest draft that aren't passing, with any override note. */
export function openChecks(c: Case, state: State): (CrossCheck & { override?: string })[] {
  const draft = latestDraft(c, state);
  if (!draft) return [];
  return crossChecks(c, state, draft.fields)
    .filter((x) => x.result !== "pass")
    .map((x) => ({ ...x, override: draft.overrides?.[x.check]?.note }));
}

/** What stops the draft going for review: blank required fields, and failed checks nobody has overridden. */
export function blockers(c: Case, state: State): string[] {
  const draft = latestDraft(c, state);
  if (!draft) return ["There's no draft yet."];
  const found: string[] = [];
  const blank = FIELDS.filter((f) => isRequired(f, c, state) && String(draft.fields[f.key] ?? "").trim() === "");
  if (blank.length) found.push(`Fill in: ${blank.map((f) => f.label).join(", ")}.`);
  for (const check of openChecks(c, state).filter((x) => x.result === "fail" && !x.override)) {
    found.push(`Fix or override the failed check: ${CHECK_LABELS[check.check] ?? check.check}.`);
  }
  return found;
}

/** A first draft for a case that has none: every field from its source. Blank where nothing could be read. */
export function buildFields(c: Case, state: State): Record<string, FieldValue> {
  return Object.fromEntries(FIELDS.map((f) => [f.key, sourceValue(f, c, state).value]));
}
