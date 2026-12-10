/** One case: where it is in the 8 stages, what it's waiting on, and its people, documents, timeline and USCIS record. */
import { AlertTriangle, ArrowLeft, ExternalLink, FileText, Image, Pause, Play } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";

import {
  applicantName,
  applicantOf,
  type Case,
  type CaseDoc,
  DOC_LABELS,
  EMPLOYERS,
  ROLES,
  type Slot,
  SLOT_STATUS,
  STAGE_ORDER,
  STAGES,
  type Stage,
  type State,
  userById,
  USERS,
  VISA_TYPES,
} from "../data";
import { isAdmin } from "../admin";
import { canSetHold, checkDue, daysFromToday, deadlines, failedChecks, isClosed, lastStatusCheck, personName, waitingOn } from "../rules";
import { useStore } from "../store";
import { Badge, DeadlineChip, day, dayTime, dueText, Facts, Initials, money, relative, SideBadge, StageBar, usDates, WaitingBadge } from "../ui";
import { CHECK_LABELS, latestDraft } from "../draft";
import { currentReviews } from "../review";
import CaseFiling from "./CaseFiling";
import CaseForms from "./CaseForms";
import CaseUscis from "./CaseUscis";
import { ReviewBox, UploadButton, useFileUrl } from "./DocActions";

type Tab = "overview" | "documents" | "forms" | "signing" | "timeline" | "uscis";
const TAB_ORDER: Tab[] = ["overview", "documents", "forms", "signing", "timeline", "uscis"];

export default function CasePage() {
  const { id } = useParams();
  const { state, me } = useStore();
  const c = state.cases.find((x) => x.case_id === id);
  if (!c) {
    return (
      <div className="card empty-page">
        <h1>No case {id}</h1>
        <Link to="/cases">Back to cases</Link>
      </div>
    );
  }
  return <CaseDetail key={`${c.case_id}:${me.user_id}`} c={c} />;
}

function CaseDetail({ c }: { c: Case }) {
  const { state, me, setHold } = useStore();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [holdNote, setHoldNote] = useState<string | null>(null);
  const holdButton = useRef<HTMLButtonElement>(null);
  const restoreHoldFocus = useRef(false);
  const tabList = useRef<HTMLDivElement>(null);
  const backTo = typeof location.state?.backTo === "string" && /^\/cases(?:\?|$)/.test(location.state.backTo) ? location.state.backTo : "/cases";
  const a = applicantOf(state, c.applicant_id);
  const e = EMPLOYERS[c.employer_id];
  const tab = TAB_ORDER.find((key) => key === params.get("tab")) ?? "overview";
  const slots = state.checklist.filter((s) => s.case_id === c.case_id);
  const needed = slots.filter((s) => s.status !== "not_required_import");
  const checks = failedChecks(c, state);
  const dates = deadlines(c, state);
  const due = checkDue(c, state);
  const lastCheck = lastStatusCheck(c, state);
  const firstStage = c.source === "import" ? state.events.find((event) => event.case_id === c.case_id && !event.from_stage)?.to_stage : undefined;
  const importedAt = STAGE_ORDER.findIndex((stage) => stage === firstStage) + 1;
  const canHold = canSetHold(c, me);
  const showHoldForm = canHold && c.side_state !== "on_hold" && holdNote !== null;

  useEffect(() => {
    if (showHoldForm || !restoreHoldFocus.current) return;
    restoreHoldFocus.current = false;
    holdButton.current?.focus();
  }, [showHoldForm]);

  const closeHoldForm = () => {
    restoreHoldFocus.current = true;
    setHoldNote(null);
  };

  const selectTab = (key: Tab, focus = false) => {
    const next = new URLSearchParams(params);
    if (key === "overview") next.delete("tab");
    else next.set("tab", key);
    setParams(next, { replace: true, state: location.state });
    if (focus) tabList.current?.querySelector<HTMLButtonElement>(`#case-tab-${key}`)?.focus();
  };
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, key: Tab) => {
    const index = TAB_ORDER.indexOf(key);
    const last = TAB_ORDER.length - 1;
    const navigation: Partial<Record<string, Tab>> = {
      ArrowLeft: TAB_ORDER[index === 0 ? last : index - 1],
      ArrowRight: TAB_ORDER[index === last ? 0 : index + 1],
      Home: TAB_ORDER[0],
      End: TAB_ORDER[last],
    };
    const next = navigation[event.key];
    if (!next) return;
    event.preventDefault();
    selectTab(next, true);
  };

  const holdToggle = () => {
    if (c.side_state === "on_hold") setHold(c.case_id, false, "");
    else setHoldNote("");
  };
  const confirmHold = (event: FormEvent) => {
    event.preventDefault();
    setHold(c.case_id, true, (holdNote ?? "").trim());
    closeHoldForm();
  };

  const draft = latestDraft(c, state);
  const envelopes = state.envelopes.filter((env) => env.case_id === c.case_id);
  const signingLabel = envelopes.length ? `Signing ${envelopes.filter((env) => env.status === "signed").length}/${envelopes.length}` : "Signing";
  const tabs: { key: Tab; label: string }[] = [
    { key: "overview", label: "Overview" },
    { key: "documents", label: needed.length ? `Documents ${needed.filter((s) => s.status === "accepted").length}/${needed.length}` : "Documents" },
    { key: "forms", label: draft ? `I-129 v${draft.version}` : "I-129" },
    { key: "signing", label: signingLabel },
    { key: "timeline", label: "Timeline" },
    { key: "uscis", label: "USCIS" },
  ];

  return (
    <div className="case-page">
      <Link to={backTo} className="back">
        <ArrowLeft size={15} /> Cases
      </Link>

      <header className="case-head">
        <div>
          <p className="eyebrow">
            {c.case_id} · {c.form} · {VISA_TYPES[c.visa_type]}
          </p>
          <h1>{applicantName(a)}</h1>
          <p className="muted">
            {c.job_title}{e && ` at ${e.name}`}
            {a?.former_name && <> · formerly {a.former_name}</>}
          </p>
          <div className="badges">
            <SideBadge c={c} />
            {c.source === "import" && <Badge tone="grey">{importedAt ? `Imported at stage ${importedAt}` : "Imported"}</Badge>}
            {c.premium_processing && <Badge tone="violet">Premium processing</Badge>}
            {a && !a.in_us && <Badge tone="blue">Outside the US (consular)</Badge>}
          </div>
        </div>
        {canHold && !showHoldForm && (
          <button className="button secondary" ref={holdButton} onClick={holdToggle}>
            {c.side_state === "on_hold" ? (
              <>
                <Play size={15} /> Take off hold
              </>
            ) : (
              <>
                <Pause size={15} /> Put on hold
              </>
            )}
          </button>
        )}
        {showHoldForm && (
          <form className="card hold-box" onSubmit={confirmHold}>
            <label htmlFor="hold-note">
              <b>Hold reason (optional)</b>
            </label>
            <small className="muted block" id="hold-help">The workflow pauses until someone takes it off hold. The reason goes in the timeline.</small>
            <input id="hold-note" autoFocus aria-describedby="hold-help" value={holdNote} onChange={(ev) => setHoldNote(ev.target.value)} />
            <div className="row">
              <button type="button" className="button secondary small" onClick={closeHoldForm}>
                Cancel
              </button>
              <button type="submit" className="button small">
                <Pause size={14} /> Put on hold
              </button>
            </div>
          </form>
        )}
      </header>

      <section className="card stage-card">
        <StageBar c={c} />
        <div className="now-line">
          <div>
            <span className="label">Waiting on</span>
            <WaitingBadge waiting={waitingOn(c, state)} />
            <span className="muted"> · in this stage since {day(c.stage_entered_on)}</span>
            {due && (
              <button className={`check-line ${due.due ? "due" : ""}`} onClick={() => selectTab("uscis", true)}>
                USCIS portal {lastCheck ? `last checked ${relative(daysFromToday(lastCheck.checked_on))}` : "not checked yet"} · {dueText(due.daysLeft, due.dueOn)}
              </button>
            )}
          </div>
          {dates.length > 0 && (
            <div className="chips">
              {dates.map((d) => (
                <DeadlineChip key={d.kind} deadline={d} />
              ))}
            </div>
          )}
        </div>
        {checks.length > 0 && (
          <div className="alert amber">
            <AlertTriangle size={16} />
            <div>
              <b>Draft cross-checks to look at</b>
              <ul>
                {checks.map((check) => (
                  <li key={check.check}>
                    <Badge tone={check.result === "fail" ? "red" : "amber"}>{check.result === "fail" ? "Fail" : "Warn"}</Badge> {CHECK_LABELS[check.check] ?? check.check}: {usDates(check.detail)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      <div className="page-tabs" role="tablist" aria-label="Case details" ref={tabList}>
        {tabs.map((t) => (
          <button
            key={t.key}
            id={`case-tab-${t.key}`}
            role="tab"
            aria-controls={`case-panel-${t.key}`}
            aria-selected={tab === t.key}
            tabIndex={tab === t.key ? 0 : -1}
            className={tab === t.key ? "on" : ""}
            onClick={() => selectTab(t.key)}
            onKeyDown={(event) => onTabKey(event, t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {TAB_ORDER.map((key) => (
        <div key={key} id={`case-panel-${key}`} role="tabpanel" aria-labelledby={`case-tab-${key}`} tabIndex={0} hidden={tab !== key}>
          {tab === key && (
            <>
              {key === "overview" && <Overview c={c} state={state} />}
              {key === "documents" && <Documents c={c} slots={slots} docs={state.docs.filter((d) => d.case_id === c.case_id)} />}
              {key === "forms" && <CaseForms c={c} state={state} />}
              {key === "signing" && <CaseFiling c={c} state={state} />}
              {key === "timeline" && <Timeline c={c} state={state} />}
              {key === "uscis" && <CaseUscis c={c} state={state} />}
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** Shown for applicant details that come from documents not read yet (a case just opened). */
const FROM_DOCS = "From the documents, once uploaded";


// ---------------------------------------------------------------- overview

function Overview({ c, state }: { c: Case; state: State }) {
  const { me } = useStore();
  const a = applicantOf(state, c.applicant_id);
  const e = EMPLOYERS[c.employer_id];
  const signatory = userByEmployer(c.employer_id);
  const reviews = currentReviews(c, state).sort((x, y) => x.step - y.step);
  const envelopes = state.envelopes.filter((env) => env.case_id === c.case_id);
  return (
    <div className="overview">
      <section className="card">
        <h2>Applicant</h2>
        <Facts
          rows={[
            ["Name", applicantName(a) + (a?.middle_name ? ` (${a.middle_name})` : "")],
            ["Former name", a?.former_name || "—"],
            ["Date of birth", day(a?.date_of_birth ?? "")],
            ["Born in", [a?.city_of_birth, a?.country_of_birth].filter(Boolean).join(", ") || "—"],
            ["Citizenship", a?.citizenship],
            ["Passport", [a?.passport_number, a?.passport_country, a?.passport_expiry_date && `expires ${day(a.passport_expiry_date)}`].filter(Boolean).join(" · ") || FROM_DOCS],
            ["Where now", a && (a.in_us ? `In the US, ${a.current_status}` : "Outside the US")],
            ["I-94", a?.in_us && a.i94_number ? `${a.i94_number} · admitted until ${day(a.i94_admit_until)}` : a?.in_us ? FROM_DOCS : "—"],
            ["Address", a?.us_address || "—"],
            ["Degree", a?.degree_level ? `${a.degree_level} in ${a.degree_field}, ${a.degree_institution}` : FROM_DOCS],
            ["Contact", a ? [a.email, a.phone].filter(Boolean).join(" · ") : "—"],
          ]}
        />
      </section>
      <section className="card">
        <h2>Job and petition</h2>
        <Facts
          rows={[
            ["Petition", `${c.form}, ${c.visa_label}`],
            ["Requested action", c.requested_action.replace(/_/g, " ")],
            ["Job title", c.job_title],
            ["SOC", c.soc_code || "Set when the forms are filled"],
            ["Annual wage", money(c.annual_wage)],
            ["Worksite", c.worksite],
            ["Requested dates", `${day(c.requested_start)} to ${day(c.requested_end)}`],
            ["Opened", `${day(c.opened_on)}${c.source === "import" ? " (imported)" : ""}`],
          ]}
        />
        {c.note && <p className="note">{usDates(c.note)}</p>}
      </section>
      <section className="card">
        <h2>Employer</h2>
        <Facts
          rows={[
            ["Name", e?.name],
            ["FEIN", e?.fein],
            ["Address", e ? `${e.address}, ${e.city}, ${e.state} ${e.zip}` : "—"],
            ["Employees", e?.employees.toLocaleString("en-US")],
            ["Signatory", e ? `${e.signatory}, ${e.signatory_title}` : "—"],
            ["Signatory email", signatory?.email ?? "—"],
          ]}
        />
      </section>
      <section className="card">
        <h2>People on this case</h2>
        <ul className="people">
          <Person role="Attorney" name={personName(c.attorney_id)} />
          <Person role="Paralegal" name={personName(c.paralegal_id)} />
          {isAdmin(me) && !isClosed(c) && <Reassign c={c} />}
          <Person role="Applicant" name={applicantName(a)} />
          <Person role="Employer signatory" name={e?.signatory ?? "—"} />
        </ul>
        {reviews.length > 0 && (
          <>
            <h3 className="sub">Draft review</h3>
            <ul className="mini-list">
              {reviews.map((r) => (
                <li key={r.step}>
                  <span>
                    {r.step}. {ROLES[r.reviewer_role as keyof typeof ROLES]?.label} · {userById(r.reviewer_user_id)?.name}
                  </span>
                  <Badge tone={r.decision === "approved" ? "green" : r.decision === "pending" ? "grey" : "amber"}>
                    {r.decision === "approved" ? "Approved" : r.decision === "pending" ? "Waiting" : "Changes asked"}
                  </Badge>
                  {r.comment && r.decision !== "approved" && <small className="muted block">{r.comment}</small>}
                </li>
              ))}
            </ul>
          </>
        )}
        {envelopes.length > 0 && (
          <>
            <h3 className="sub">Signatures</h3>
            <ul className="mini-list">
              {envelopes.map((env) => (
                <li key={env.envelope_id}>
                  <span>
                    {userById(env.signer_user_id)?.name} · {env.documents}
                  </span>
                  <Badge tone={env.status === "signed" ? "green" : "blue"}>{env.status === "signed" ? `Signed ${day(env.signed_at)}` : "Waiting"}</Badge>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

/** The firm admin moves the case to another attorney or paralegal. */
function Reassign({ c }: { c: Case }) {
  const { reassign } = useStore();
  const [saved, setSaved] = useState("");
  const pick = (role: "attorney" | "paralegal", userId: string) => {
    if (reassign(c.case_id, role, userId)) setSaved(`${role === "attorney" ? "Attorney" : "Paralegal"} changed to ${personName(userId)}.`);
  };
  return (
    <li className="reassign">
      <span className="fields-inline">
        <label>
          Attorney{" "}
          <select value={c.attorney_id} onChange={(ev) => pick("attorney", ev.target.value)}>
            {USERS.filter((u) => u.role === "attorney").map((u) => (
              <option key={u.user_id} value={u.user_id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Paralegal{" "}
          <select value={c.paralegal_id} onChange={(ev) => pick("paralegal", ev.target.value)}>
            {USERS.filter((u) => u.role === "paralegal").map((u) => (
              <option key={u.user_id} value={u.user_id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
      </span>
      <small className="muted block" role="status">
        {saved || "Firm admin: change who works on this case."}
      </small>
    </li>
  );
}

/** The employer's signatory as a person in the system (their sign-in email). */
function userByEmployer(employerId: string) {
  return USERS.find((u) => u.role === "employer_signatory" && u.employer_id === employerId);
}

function Person({ role, name }: { role: string; name: string }) {
  return (
    <li>
      <Initials name={name} />
      <span>
        <b>{name}</b>
        <small className="muted block">{role}</small>
      </span>
    </li>
  );
}

// ---------------------------------------------------------------- documents

function Documents({ c, slots, docs }: { c: Case; slots: Slot[]; docs: CaseDoc[] }) {
  // Open the first file that needs review, if any: that's usually why someone came to this tab.
  const [openId, setOpenId] = useState<string | null>((docs.find((d) => d.expected_status === "needs_review") ?? docs[0])?.doc_id ?? null);
  const open = docs.find((d) => d.doc_id === openId) ?? docs[0];
  const viewer = useRef<HTMLElement>(null);
  const selected = useRef<HTMLButtonElement | null>(null);
  const inSlot = (slot: string) => docs.filter((d) => d.slot === slot);
  const extra = docs.filter((d) => !slots.some((s) => s.slot === d.slot));

  const selectDocument = (id: string, button: HTMLButtonElement) => {
    setOpenId(id);
    selected.current = button;
    if (window.matchMedia("(max-width: 980px)").matches) viewer.current?.focus();
  };

  return (
    <div className="documents">
      <section className="card">
        <h2>Checklist</h2>
        <p className="muted small">
          {c.visa_label}. Each line is one document the {c.source === "import" ? "old case" : "case"} needs.
        </p>
        {slots.length === 0 && <p className="empty-line">No checklist items for this case.</p>}
        <ul className="checklist">
          {slots.map((s) => (
            <li key={s.slot}>
              <div className="slot-head">
                <span>
                  <b>{s.label}</b>
                  <small className="muted block">
                    From the {s.uploaded_by}
                    {s.rule === "required_x2" && " · two needed"}
                    {s.rule === "if_in_us" && " · only if in the US"}
                  </small>
                </span>
                <Badge tone={SLOT_STATUS[s.status].tone}>{SLOT_STATUS[s.status].label}</Badge>
              </div>
              <DocLinks docs={inSlot(s.slot)} openId={open?.doc_id} onOpen={selectDocument} />
              <UploadButton c={c} slot={s} onUploaded={setOpenId} />
            </li>
          ))}
          {extra.length > 0 && (
            <li>
              <div className="slot-head">
                <span>
                  <b>USCIS notices and other files</b>
                  <small className="muted block">Not on the checklist</small>
                </span>
              </div>
              <DocLinks docs={extra} openId={open?.doc_id} onOpen={selectDocument} />
            </li>
          )}
        </ul>
      </section>
      <section className="card viewer" aria-label="Document preview" tabIndex={-1} ref={viewer}>
        {open ? <DocViewer key={open.doc_id} c={c} doc={open} /> : <p className="empty-line">No files on this case yet.</p>}
        {open && <button className="button secondary small checklist-return" onClick={() => (selected.current ?? document.querySelector<HTMLButtonElement>(".file.on"))?.focus()}>Back to selected file</button>}
      </section>
    </div>
  );
}

function DocLinks({ docs, openId, onOpen }: { docs: CaseDoc[]; openId?: string; onOpen: (id: string, button: HTMLButtonElement) => void }) {
  if (docs.length === 0) return null;
  return (
    <ul className="files">
      {docs.map((d) => (
        <li key={d.doc_id}>
          <button className={d.doc_id === openId ? "file on" : "file"} aria-pressed={d.doc_id === openId} onClick={(event) => onOpen(d.doc_id, event.currentTarget)}>
            {d.file.endsWith(".pdf") ? <FileText size={14} /> : <Image size={14} />}
            <span>{fileName(d)}</span>
            {d.expected_status !== "accepted" && (
              <Badge tone={d.expected_status === "rejected" ? "red" : "amber"}>{SLOT_STATUS[d.expected_status].label}</Badge>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

function fileName(d: CaseDoc): string {
  return d.file.split("/").pop() ?? d.file;
}

function DocViewer({ c, doc }: { c: Case; doc: CaseDoc }) {
  const [imageUnavailable, setImageUnavailable] = useState(false);
  const { url, missing } = useFileUrl(doc);
  const fields = Object.entries(doc.fields ?? {});
  const label = DOC_LABELS[doc.doc_type] ?? doc.doc_type;
  const isPdf = doc.file.toLowerCase().endsWith(".pdf");
  const uploader = doc.uploaded_by_user ? `${userById(doc.uploaded_by_user)?.name} for the ${doc.uploaded_by}` : `the ${doc.uploaded_by.replace("_", " ")}`;
  return (
    <div className="doc-viewer">
      <div className="viewer-head">
        <span>
          <b>{label}</b>
          <small className="muted block">
            {fileName(doc)} · uploaded by {uploader} {day(doc.uploaded_at)}
          </small>
        </span>
        {url && (
          <a href={url} target="_blank" rel="noreferrer" className="button secondary small">
            <ExternalLink size={14} /> Open file
          </a>
        )}
      </div>
      {doc.review_reason && (
        <div className={`alert ${doc.expected_status === "rejected" ? "red" : "amber"}`}>
          <AlertTriangle size={16} /> {doc.expected_status === "rejected" ? "Rejected: " : ""}
          {usDates(doc.review_reason)}
        </div>
      )}
      {doc.reviewed_by && (
        <p className={`reviewed ${doc.expected_status}`}>
          {doc.expected_status === "accepted" ? "Accepted" : "Rejected"} by {userById(doc.reviewed_by)?.name} on {day(doc.reviewed_on ?? "")}
        </p>
      )}
      <ReviewBox c={c} doc={doc} />
      <div className="file-frame">
        {missing ? (
          <p className="preview-error" role="status">This file was uploaded in another browser or before a reset, so it isn't here. Once ECM is connected, files are kept on the case.</p>
        ) : !url ? (
          <p className="preview-error" role="status">Loading the file…</p>
        ) : isPdf ? (
          <iframe src={url} title={fileName(doc)} />
        ) : imageUnavailable ? (
          <p className="preview-error" role="status">The preview could not load. Try opening the file directly.</p>
        ) : (
          <img src={url} alt={label} onError={() => setImageUnavailable(true)} />
        )}
      </div>
      {doc.local && <p className="fine">Uploaded in this browser. The details on it are read once the engine is connected (Phase 7).</p>}
      {fields.length > 0 && (
        <>
          <h3 className="sub">Fields read from it</h3>
          <dl className="facts compact">
            {fields.map(([k, v]) => (
              <div key={k}>
                <dt>{k.replace(/_/g, " ")}</dt>
                <dd>{typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? day(v) : String(v)}</dd>
              </div>
            ))}
          </dl>
          <p className="fine">Sample answer key for now. In the real app these come from the engine's extraction.</p>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- timeline

const REVIEW_TITLE: Record<string, string> = { paralegal: "Paralegal", applicant: "Applicant", attorney: "Attorney" };

type Entry = { at: string; title: string; detail?: string; who?: string; tone: string };

function Timeline({ c, state }: { c: Case; state: State }) {
  const entries: Entry[] = [];
  for (const ev of state.events.filter((x) => x.case_id === c.case_id)) {
    const moved = ev.from_stage !== ev.to_stage;
    entries.push({
      at: ev.at,
      title: !ev.from_stage ? "Case opened" : moved ? `Moved to ${STAGES[ev.to_stage as Stage]?.label ?? ev.to_stage}` : ev.note,
      detail: moved ? ev.note : undefined,
      who: ev.actor_user_id === "system" ? "Workflow" : userById(ev.actor_user_id)?.name,
      tone: "navy",
    });
  }
  for (const r of state.reviews.filter((x) => x.case_id === c.case_id && x.at)) {
    entries.push({
      at: r.at,
      title: `${REVIEW_TITLE[r.reviewer_role] ?? "Reviewer"} ${r.decision === "approved" ? "approved the draft" : "asked for changes"}${r.draft_version ? ` (v${r.draft_version})` : ""}`,
      detail: r.comment,
      who: r.recorded_by ? `recorded by ${userById(r.recorded_by)?.name}${r.channel ? `, ${r.channel.toLowerCase()}` : ""}` : userById(r.reviewer_user_id)?.name,
      tone: r.decision === "approved" ? "green" : "amber",
    });
  }
  for (const env of state.envelopes.filter((x) => x.case_id === c.case_id)) {
    if (env.signed_at && env.signed_via !== "recorded")
      entries.push({ at: env.signed_at, title: `Signed: ${env.documents}`, who: userById(env.signer_user_id)?.name, tone: "green" });
  }
  for (const u of state.uscis.filter((x) => x.case_id === c.case_id)) {
    entries.push({
      at: u.date,
      title: `USCIS: ${u.detail}`,
      detail: [u.receipt_number, u.note].filter(Boolean).join(" · "),
      who: u.logged_by ? `logged by ${userById(u.logged_by)?.name}` : undefined,
      tone: "violet",
    });
  }
  for (const check of state.checks.filter((x) => x.case_id === c.case_id && x.result === "no_change")) {
    entries.push({ at: check.at, title: "Checked the USCIS portal: no change", detail: check.note, who: personName(check.by), tone: "grey" });
  }
  entries.sort((x, y) => y.at.localeCompare(x.at));
  return (
    <section className="card">
      <h2>Timeline</h2>
      <ol className="timeline">
        {entries.map((entry, i) => (
          <li key={i} className={entry.tone}>
            <span className="when">{entry.at.includes("T") ? dayTime(entry.at) : day(entry.at)}</span>
            <div>
              <b>{entry.title}</b>
              {entry.who && <span className="muted"> · {entry.who}</span>}
              {entry.detail && <p className="muted">{usDates(entry.detail)}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
