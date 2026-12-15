/** Engine mode's calls: the firm's sign-in settings and who someone is come from ECM; cases come from the workflow
 * engine. Both take the signed-in person's access token, and neither keeps it. */
import type { Role, Stage } from "../immigration/workflow";

const env = import.meta.env;
const ECM_API_URL = String(env.VITE_ECM_API_URL ?? "").replace(/\/+$/, "");
const ENGINE_API_URL = String(env.VITE_ENGINE_API_URL ?? "").replace(/\/+$/, "");
export const TENANT = String(env.VITE_TENANT ?? "");

/** The firm's name as shown: "legal-service" is "Legal Service". */
export function tenantTitle(): string {
  return TENANT.split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export type LoginConfig = {
  tenant_id: string;
  slug: string;
  region: string;
  user_pool_id: string;
  client_id: string;
};

/** Who ECM says the token belongs to. */
export type Identity = {
  user_id: string;
  tenant_id: string;
  email: string;
  groups: string[];
  permissions: string[];
};

/** One row of the engine's case list (ImmigrationCaseSummary). Dates are ISO strings. */
export type EngineCase = {
  id: string;
  number: number;
  case_number: string;
  visa_type: string;
  source: string;
  employer_name: string;
  applicant_name: string | null;
  applicant_email: string;
  stage: Stage;
  side_state: string;
  waiting_on: string;
  due_at: string;
  receipt_number: string | null;
  uscis_status: string | null;
  next_check_on: string | null;
  outcome: string | null;
  created_at: string;
};

/** The engine's case types (the tenant profile's) as the screens name them. */
export const CASE_TYPES: Record<string, string> = {
  "h1b-new": "H-1B new",
  "h1b-extension": "H-1B extension",
  l1a: "L-1A",
  o1a: "O-1A",
};

export const WAITING_LABEL: Record<string, string> = {
  applicant: "Applicant",
  employer: "Employer",
  paralegal: "Paralegal",
  attorney: "Attorney",
  signers: "Signers",
  uscis: "USCIS",
  nobody: "Nobody",
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function loadLoginConfig(): Promise<LoginConfig> {
  if (!ECM_API_URL || !ENGINE_API_URL || !TENANT) {
    throw new ApiError("Set VITE_ECM_API_URL, VITE_ENGINE_API_URL, and VITE_TENANT before starting or building engine mode.", 0);
  }
  return call<LoginConfig>(`${ECM_API_URL}/v1/tenants/${encodeURIComponent(TENANT)}/login-config`, null);
}

export function identity(token: string): Promise<Identity> {
  return call<Identity>(`${ECM_API_URL}/v1/identity`, token);
}

const ENGINE = "the workflow engine";

export function listCases(token: string): Promise<EngineCase[]> {
  return call<EngineCase[]>(`${ENGINE_API_URL}/v1/immigration-cases`, token, ENGINE);
}

/** What a paralegal sends to open a case (the engine's ImmigrationCaseIn). Dates are YYYY-MM-DD. */
export type NewCase = {
  checklist_id: string;
  applicant: { email: string; name: string };
  employer_name: string;
  signatory: { email: string; name: string };
  attorney_user_id: string;
  due_at: string;
  premium_processing: boolean;
  details: {
    petition?: string;
    classification?: string;
    job_title?: string;
    soc_code?: string;
    worksite?: string;
    annual_wage?: string;
    start_date?: string;
    end_date?: string;
  };
};

/** Opens a case: the engine invites the applicant and the signatory and starts the case's workflow. */
export const createCase = (token: string, body: NewCase) =>
  call<EngineCase>(`${ENGINE_API_URL}/v1/immigration-cases`, token, ENGINE, { method: "POST", body });

// ---------------------------------------------------------------- checklists (kept by the engine)

export type ChecklistItem = { document_type: string; label: string; required: boolean };
/** The documents one case type asks for. A new case copies the list that's on (active). */
export type Checklist = { id: string; case_type: string; name: string; version: number; active: boolean; items: ChecklistItem[] };

/** Every checklist for a firm admin; for people who open cases, the ones that are on. */
export const listChecklists = (token: string) => call<Checklist[]>(`${ENGINE_API_URL}/v1/checklists`, token, ENGINE);

export const createChecklist = (token: string, body: { case_type: string; name: string; items: ChecklistItem[] }) =>
  call<Checklist>(`${ENGINE_API_URL}/v1/checklists`, token, ENGINE, { method: "POST", body });

export const setChecklistActive = (token: string, id: string, active: boolean) =>
  call<Checklist>(`${ENGINE_API_URL}/v1/checklists/${id}`, token, ENGINE, { method: "PATCH", body: { active } });

// ---------------------------------------------------------------- the firm's groups in ECM

/** ECM's own admin group. Its Tenant admin role carries manage_settings, which is also what the engine checks for an
 * admin, so the tenant's admins are the firm admins. */
export const ADMINS_GROUP = "Admins";
const ADMIN_PERMISSION = "manage_settings";

/** The groups the app needs besides Admins, and the tenant-wide ECM roles each holds. The engine shares a case's
 * documents with applicants and signatories one by one, so the participants group holds no roles (ECM only invites
 * people into a group like that). */
export type GroupSpec = { name: string; role: Role | null; roles: string[]; description: string };

export const FIRM_GROUPS: GroupSpec[] = [
  { name: "Paralegals", role: "paralegal", roles: ["Reader", "Reviewer"], description: "Open cases, check documents and the I-129 draft." },
  { name: "Attorneys", role: "attorney", roles: ["Reader"], description: "Approve the I-129 draft and decide each case." },
  {
    name: "Case participants",
    role: null,
    roles: [],
    description: "Applicants and employer signatories. The workflow engine invites them; this group holds no roles.",
  },
];

/** The firm's roles the person has, most senior first. */
export function rolesOf(me: Identity): Role[] {
  const roles: Role[] = [];
  if (me.permissions.includes(ADMIN_PERMISSION) || me.groups.includes(ADMINS_GROUP)) roles.push("firm_admin");
  for (const spec of FIRM_GROUPS) if (spec.role && me.groups.includes(spec.name)) roles.push(spec.role);
  return roles;
}

export const ROLE_LABEL: Partial<Record<Role, string>> = { firm_admin: "Firm admin", attorney: "Attorney", paralegal: "Paralegal" };

export type EcmGroup = { id: string; name: string; description: string | null; member_ids: string[]; role_ids: string[] };
export type EcmRole = { id: string; name: string; description: string | null; is_system: boolean; permissions: string[] };
export type EcmUser = { id: string; email: string; display_name: string | null; type: "person" | "service"; status: "active" | "inactive" };

export const listGroups = (token: string) => call<EcmGroup[]>(`${ECM_API_URL}/v1/groups`, token);
export const listRoles = (token: string) => call<EcmRole[]>(`${ECM_API_URL}/v1/roles`, token);
export const listUsers = (token: string) => call<EcmUser[]>(`${ECM_API_URL}/v1/users`, token);

export const createGroup = (token: string, name: string, description: string) =>
  call<EcmGroup>(`${ECM_API_URL}/v1/groups`, token, "ECM", { method: "POST", body: { name, description } });

export const grantRole = (token: string, groupId: string, roleId: string) =>
  call<null>(`${ECM_API_URL}/v1/groups/${groupId}/roles/${roleId}`, token, "ECM", { method: "PUT" });

export const setMember = (token: string, groupId: string, userId: string, member: boolean) =>
  call<null>(`${ECM_API_URL}/v1/groups/${groupId}/members/${userId}`, token, "ECM", { method: member ? "PUT" : "DELETE" });

/** Adds a person; ECM emails them a temporary password. */
export const createUser = (token: string, email: string, displayName: string, groupIds: string[]) =>
  call<EcmUser>(`${ECM_API_URL}/v1/users`, token, "ECM", { method: "POST", body: { email, display_name: displayName, group_ids: groupIds } });

/** ECM's error codes in plain words; it sends only the code, never the reason. */
const ECM_ERRORS: Record<number, string> = {
  401: "Your sign-in ended. Sign in again.",
  403: "Your account isn't allowed to do that.",
  404: "ECM couldn't find it. It may have been removed.",
  409: "That clashes with something ECM already has (a name or email in use, or a group ECM protects).",
};

async function engineIsUp(): Promise<boolean> {
  try {
    return (await fetch(`${ENGINE_API_URL}/health`)).ok;
  } catch {
    return false;
  }
}

async function call<T>(url: string, token: string | null, service = "ECM", send?: { method: string; body?: unknown }): Promise<T> {
  let response: Response;
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  if (send?.body !== undefined) headers["Content-Type"] = "application/json";
  try {
    response = await fetch(url, { method: send?.method ?? "GET", headers, body: send?.body === undefined ? undefined : JSON.stringify(send.body) });
  } catch {
    // When the engine fails partway its answer comes back unreadable, which looks the same here as the engine being
    // down. Its health check tells the two apart.
    if (service === ENGINE && (await engineIsUp())) {
      throw new ApiError("The workflow engine is running, but it hit an error on its side and couldn't finish this. Its log has the reason.", 500);
    }
    throw new ApiError(`Couldn't reach ${service}. Check that it's running and try again.`, 0);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    // The engine says what to fix in `message` (a 400 or 409); otherwise there is only a code.
    const said = [body?.message, body?.error, body?.detail].find((part) => typeof part === "string" && part) as string | undefined;
    const plain = service === "ECM" ? ECM_ERRORS[response.status] : undefined;
    const text = plain ?? `${service} answered ${response.status}${said ? `: ${said}` : ""}.`;
    throw new ApiError(text.charAt(0).toUpperCase() + text.slice(1), response.status);
  }
  if (response.status === 204) return null as T;
  return (await response.json()) as T;
}
