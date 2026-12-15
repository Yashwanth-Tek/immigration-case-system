/** The firm admin's setup in the tenant: the groups the app needs (with their ECM roles) and the people in them. Every
 * change goes straight to ECM with the admin's own sign-in. Nothing is deleted; unticking a box only takes someone out
 * of a group. */
import { CheckCircle2, Copy, UserPlus, Users } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";

import { Badge } from "../immigration/ui";
import {
  ADMINS_GROUP,
  createGroup,
  createUser,
  type EcmGroup,
  type EcmRole,
  type EcmUser,
  FIRM_GROUPS,
  grantRole,
  type GroupSpec,
  listGroups,
  listRoles,
  listUsers,
  setMember,
  TENANT,
} from "./api";
import { nameFromEmail } from "./auth";
import ChecklistSetup from "./ChecklistSetup";
import { type Loaded, useSession } from "./session";

type Directory = { groups: EcmGroup[]; roles: EcmRole[]; users: EcmUser[] };

/** What a group still needs: to be created, roles it should hold, roles ECM doesn't have, roles it shouldn't hold. */
type GroupState = { group: EcmGroup | undefined; missingRoles: EcmRole[]; unknownRoles: string[]; extraRoles: EcmRole[] };

function groupState(spec: GroupSpec, d: Directory): GroupState {
  const group = d.groups.find((g) => g.name === spec.name);
  const wanted = spec.roles.map((name) => ({ name, role: d.roles.find((r) => r.name === name) }));
  return {
    group,
    missingRoles: wanted.flatMap((w) => (w.role && !group?.role_ids.includes(w.role.id) ? [w.role] : [])),
    unknownRoles: wanted.filter((w) => !w.role).map((w) => w.name),
    extraRoles: group && spec.roles.length === 0 ? d.roles.filter((r) => group.role_ids.includes(r.id)) : [],
  };
}

const ready = (s: GroupState) => !!s.group && !s.missingRoles.length && !s.unknownRoles.length && !s.extraRoles.length;

export default function FirmSetup() {
  const { roles, token } = useSession();
  const [dir, setDir] = useState<Loaded<Directory>>({ state: "loading" });

  const reload = useCallback(async () => {
    try {
      const t = await token();
      const [groups, roleList, users] = await Promise.all([listGroups(t), listRoles(t), listUsers(t)]);
      setDir({ state: "ok", value: { groups, roles: roleList, users } });
    } catch (error) {
      setDir({ state: "failed", problem: (error as Error).message });
    }
  }, [token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!roles.includes("firm_admin")) return <Navigate to="/" replace />;
  return (
    <div className="setup">
      <div className="page-head">
        <div>
          <h1>Firm setup</h1>
          <p className="muted">
            Groups and people in the <b>{TENANT}</b> tenant go straight to ECM. Checklists are kept by the workflow engine.
          </p>
        </div>
      </div>
      {dir.state === "loading" ? (
        <p className="card" role="status">
          Loading the tenant's groups and people…
        </p>
      ) : dir.state === "failed" ? (
        <p className="alert red" role="alert">
          {dir.problem}
        </p>
      ) : (
        <>
          <Groups d={dir.value} reload={reload} />
          <People d={dir.value} reload={reload} />
        </>
      )}
      <ChecklistSetup />
    </div>
  );
}

// ---------------------------------------------------------------- groups

function Groups({ d, reload }: { d: Directory; reload: () => Promise<void> }) {
  const { token } = useSession();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  const states = FIRM_GROUPS.map((spec) => ({ spec, s: groupState(spec, d) }));
  const admins = d.groups.find((g) => g.name === ADMINS_GROUP);
  const fixable = states.some(({ s }) => !s.group || s.missingRoles.length);
  const participants = states.find(({ spec }) => spec.role === null)?.s.group;

  const setUp = async () => {
    setBusy(true);
    setProblem("");
    const log: string[] = [];
    try {
      const t = await token();
      for (const { spec, s } of states) {
        let group = s.group;
        if (!group) {
          group = await createGroup(t, spec.name, spec.description);
          log.push(`Created ${spec.name}.`);
        }
        for (const role of s.missingRoles) {
          await grantRole(t, group.id, role.id);
          log.push(`Gave ${spec.name} the ${role.name} role.`);
        }
      }
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setDone(log);
      setBusy(false);
      await reload();
    }
  };

  return (
    <section className="card" aria-labelledby="groups-title">
      <div className="card-head">
        <h2 id="groups-title">
          <Users size={18} aria-hidden /> Groups
        </h2>
      </div>
      <p className="muted">What a group holds decides what its people can open in ECM. The engine shares each case's documents with the applicant and signatory itself.</p>
      <table className="setup-table">
        <thead>
          <tr>
            <th scope="col">Group</th>
            <th scope="col">ECM roles</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <b>{ADMINS_GROUP}</b>
              <small className="muted block">Firm admins: ECM's own tenant admins.</small>
            </td>
            <td data-label="ECM roles">Tenant admin</td>
            <td data-label="Status">
              <Badge tone="green">Ready</Badge> <span className="muted">{people(admins)}</span>
            </td>
          </tr>
          {states.map(({ spec, s }) => (
            <tr key={spec.name}>
              <td>
                <b>{spec.name}</b>
                <small className="muted block">{spec.description}</small>
              </td>
              <td data-label="ECM roles">{spec.roles.length ? spec.roles.join(", ") : "None"}</td>
              <td data-label="Status">
                {ready(s) ? (
                  <>
                    <Badge tone="green">Ready</Badge> <span className="muted">{people(s.group)}</span>
                  </>
                ) : !s.group ? (
                  <Badge tone="amber">Not created</Badge>
                ) : s.unknownRoles.length ? (
                  <Badge tone="red">ECM has no {s.unknownRoles.join(" or ")} role</Badge>
                ) : s.extraRoles.length ? (
                  <Badge tone="red">Holds {s.extraRoles.map((r) => r.name).join(", ")}: ECM won't invite into it</Badge>
                ) : (
                  <Badge tone="amber">Needs {s.missingRoles.map((r) => r.name).join(", ")}</Badge>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {fixable && (
        <div className="setup-action">
          <button className="button" onClick={() => void setUp()} disabled={busy}>
            {busy ? "Setting up…" : "Set up the missing groups"}
          </button>
          <span className="muted">Creates the groups and gives them the roles above. Nothing is removed.</span>
        </div>
      )}
      {done.length > 0 && (
        <ul className="setup-log" aria-label="What changed">
          {done.map((line) => (
            <li key={line}>
              <CheckCircle2 size={15} aria-hidden /> {line}
            </li>
          ))}
        </ul>
      )}
      {problem && (
        <p className="alert red" role="alert">
          {problem}
        </p>
      )}
      {participants && <EngineNote groupId={participants.id} />}
    </section>
  );
}

function people(group: EcmGroup | undefined): string {
  const n = group?.member_ids.length ?? 0;
  return n === 1 ? "1 person" : `${n} people`;
}

/** The engine is told once which group to invite applicants and signatories into. */
function EngineNote({ groupId }: { groupId: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <p className="note">
      The workflow engine invites applicants and signatories into Case participants. It's registered once with this group's id:{" "}
      <code className="group-id">{groupId}</code>{" "}
      <button
        className="link"
        onClick={() =>
          navigator.clipboard.writeText(groupId).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }
      >
        <Copy size={13} aria-hidden /> {copied ? "Copied" : "Copy"}
      </button>
    </p>
  );
}

// ---------------------------------------------------------------- people

const STAFF = FIRM_GROUPS.filter((spec) => spec.role !== null);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function People({ d, reload }: { d: Directory; reload: () => Promise<void> }) {
  const { token, me } = useSession();
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const staffGroups = STAFF.map((spec) => ({ spec, group: d.groups.find((g) => g.name === spec.name) }));
  const admins = d.groups.find((g) => g.name === ADMINS_GROUP);
  const participants = d.groups.find((g) => g.name === FIRM_GROUPS.find((s) => s.role === null)?.name);
  const persons = d.users
    .filter((u) => u.type === "person" && !participants?.member_ids.includes(u.id))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));

  const toggle = async (user: EcmUser, group: EcmGroup, member: boolean) => {
    setBusy(`${user.id}:${group.id}`);
    setProblem("");
    try {
      await setMember(await token(), group.id, user.id, member);
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy("");
      await reload();
    }
  };

  return (
    <section className="card" aria-labelledby="people-title">
      <div className="card-head">
        <h2 id="people-title">
          <UserPlus size={18} aria-hidden /> People at the firm
        </h2>
      </div>
      <p className="muted">Tick the groups each person works in. Applicants and signatories aren't listed: the engine invites them case by case.</p>
      <table className="setup-table staff">
        <thead>
          <tr>
            <th scope="col">Person</th>
            {staffGroups.map(({ spec }) => (
              <th key={spec.name} scope="col">
                {spec.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {persons.map((u) => (
            <tr key={u.id}>
              <td>
                <b>{nameOf(u)}</b>
                {u.id === me.user_id && <span className="muted"> (you)</span>}{" "}
                {admins?.member_ids.includes(u.id) && <Badge tone="teal">Admin</Badge>}{" "}
                {u.status === "inactive" && <Badge tone="grey">Access off</Badge>}
                <small className="muted block email">{u.email}</small>
              </td>
              {staffGroups.map(({ spec, group }) => (
                <td key={spec.name} data-label={spec.name}>
                  <label className="check">
                    <input
                      type="checkbox"
                      disabled={!group || busy !== ""}
                      checked={!!group?.member_ids.includes(u.id)}
                      onChange={(e) => group && void toggle(u, group, e.target.checked)}
                      aria-label={`${nameOf(u)} in ${spec.name}`}
                    />
                    <span className="sr-only">{spec.name}</span>
                  </label>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {problem && (
        <p className="alert red" role="alert">
          {problem}
        </p>
      )}
      <AddPerson d={d} reload={reload} />
    </section>
  );
}

function nameOf(u: EcmUser): string {
  return u.display_name?.trim() || nameFromEmail(u.email);
}

function AddPerson({ d, reload }: { d: Directory; reload: () => Promise<void> }) {
  const { token } = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [groupName, setGroupName] = useState(STAFF[0].name);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [added, setAdded] = useState("");
  const group = d.groups.find((g) => g.name === groupName);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setAdded("");
    if (!name.trim()) return setProblem("Enter the person's name.");
    if (!EMAIL.test(email)) return setProblem("Enter a work email like name@firm.com.");
    if (!group) return setProblem(`Set up the ${groupName} group first.`);
    if (d.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) return setProblem("Someone with that email is already in the tenant. Tick their groups above.");
    setBusy(true);
    setProblem("");
    try {
      await createUser(await token(), email, name.trim(), [group.id]);
      setAdded(`Added ${name.trim()} to ${groupName}. ECM emailed them a temporary password.`);
      setName("");
      setEmail("");
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
      await reload();
    }
  };

  return (
    <form className="uscis-form admin-form" onSubmit={(e) => void submit(e)} noValidate aria-label="Add a person">
      <p className="eyebrow">Add a person</p>
      <div className="fields">
        <div className="field span-3">
          <label htmlFor="ap-name">Name</label>
          <input id="ap-name" autoComplete="off" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder="First and last name" />
        </div>
        <div className="field span-3">
          <label htmlFor="ap-email">Work email</label>
          <input id="ap-email" type="email" autoComplete="off" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value.replace(/\s/g, ""))} placeholder="name@firm.com" />
        </div>
        <div className="field span-3">
          <label htmlFor="ap-group">Works as</label>
          <select id="ap-group" value={groupName} onChange={(e) => setGroupName(e.target.value)}>
            {STAFF.map((spec) => (
              <option key={spec.name} value={spec.name}>
                {spec.name.replace(/s$/, "")}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="setup-action">
        <button className="button" type="submit" disabled={busy}>
          <UserPlus size={15} aria-hidden /> {busy ? "Adding…" : "Add person"}
        </button>
        <span className="muted">ECM emails them a temporary password to sign in.</span>
      </div>
      {problem && (
        <p className="alert red" role="alert">
          {problem}
        </p>
      )}
      {added && (
        <p className="saved" role="status">
          {added}
        </p>
      )}
    </form>
  );
}
