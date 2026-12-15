/** Every case at the firm, with filters kept in the URL so Home's links and the back button land on the same list. */
import { Download, Plus, Search, X } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";

import {
  applicantName,
  applicantOf,
  type Case,
  EMPLOYERS,
  SIDE_STATES,
  STAGE_ORDER,
  STAGES,
  USERS,
  VISA_TYPES,
  type VisaType,
} from "../data";
import { canImport } from "../filing";
import { canCreateCase } from "../newCase";
import { isClosed, isMine, nextDeadline, personName, plural, WAITER_LABEL, waitingOn, waitsOnMe } from "../rules";
import { useStore } from "../store";
import { DeadlineChip, day, Initials, SideBadge, StageDots, WaitingBadge } from "../ui";

const WAITERS = ["paralegal", "attorney", "applicant", "employer_signatory", "uscis"] as const;

export default function Cases() {
  const { state, me } = useStore();
  const ATTORNEYS = USERS.filter((u) => u.role === "attorney");
  const [params, setParams] = useSearchParams();
  const { pathname, search } = useLocation();
  const stage = STAGE_ORDER.find((s) => s === params.get("stage"));
  const side = Object.keys(SIDE_STATES).find((s) => s === params.get("side"));
  const waiting = params.get("waiting") === "me" ? "me" : WAITERS.find((w) => w === params.get("waiting"));
  const visa = Object.keys(VISA_TYPES).find((v) => v === params.get("visa"));
  const attorney = ATTORNEYS.find((u) => u.user_id === params.get("attorney"))?.user_id;
  const mine = me.role !== "firm_admin" && params.get("mine") === "1";
  const q = params.get("q") ?? "";
  const closed = params.get("closed") === "1";
  const showDecided = closed || stage === "decision" || side === "approved" || side === "denied";
  const query = q.trim().toLowerCase();

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const matches = (c: Case) => {
    const a = applicantOf(state, c.applicant_id);
    if (stage && c.stage !== stage) return false;
    if (side && c.side_state !== side) return false;
    if (waiting === "me" && !waitsOnMe(c, state, me)) return false;
    if (waiting && waiting !== "me" && waitingOn(c, state).who !== waiting) return false;
    if (visa && c.visa_type !== visa) return false;
    if (attorney && c.attorney_id !== attorney) return false;
    if (mine && !isMine(c, me)) return false;
    if (!showDecided && isClosed(c)) return false;
    if (query) {
      const text = [c.case_id, applicantName(a), a?.former_name, EMPLOYERS[c.employer_id]?.name, c.receipt_number, c.job_title]
        .join(" ")
        .toLowerCase();
      if (!text.includes(query)) return false;
    }
    return true;
  };

  const shown = state.cases.filter(matches).sort((x, y) => STAGE_ORDER.indexOf(x.stage) - STAGE_ORDER.indexOf(y.stage) || x.case_id.localeCompare(y.case_id));
  const filtered = [...params.keys()].length > 0;

  return (
    <div className="cases">
      <div className="page-head">
        <div>
          <h1>Cases</h1>
          <p className="muted" role="status">
            {plural(shown.length, "case")}
            {!showDecided && " open"}
            {waiting === "me" && ` waiting on ${me.name}`}
            {waiting && waiting !== "me" && ` waiting on ${WAITER_LABEL[waiting].toLowerCase()}`}
          </p>
        </div>
        <div className="page-actions">
          <label className="search">
            <Search size={16} aria-hidden />
            <input
              value={q}
              onChange={(e) => set("q", e.target.value)}
              placeholder="Case, applicant, employer or receipt"
              aria-label="Search cases"
            />
          </label>
          {canImport(me) && (
            <Link to="/cases/import" className="button secondary">
              <Download size={15} /> Import a case
            </Link>
          )}
          {canCreateCase(me) && (
            <Link to="/cases/new" className="button">
              <Plus size={15} /> New case
            </Link>
          )}
        </div>
      </div>

      <div className="stage-filter" role="group" aria-label="Stage">
        <button className={!stage ? "on" : ""} aria-pressed={!stage} onClick={() => set("stage", null)}>
          All stages
        </button>
        {STAGE_ORDER.map((s, i) => (
          <button key={s} className={stage === s ? "on" : ""} aria-pressed={stage === s} onClick={() => set("stage", stage === s ? null : s)} title={STAGES[s].label}>
            <span className="num">{i + 1}</span> {STAGES[s].short}
          </button>
        ))}
      </div>

      <div className="filters">
        <select value={visa ?? ""} onChange={(e) => set("visa", e.target.value || null)} aria-label="Visa type">
          <option value="">All visa types</option>
          {(Object.keys(VISA_TYPES) as VisaType[]).map((v) => (
            <option key={v} value={v}>
              {VISA_TYPES[v]}
            </option>
          ))}
        </select>
        <select value={attorney ?? ""} onChange={(e) => set("attorney", e.target.value || null)} aria-label="Attorney">
          <option value="">All attorneys</option>
          {ATTORNEYS.map((u) => (
            <option key={u.user_id} value={u.user_id}>
              {u.name}
            </option>
          ))}
        </select>
        <select value={waiting ?? ""} onChange={(e) => set("waiting", e.target.value || null)} aria-label="Waiting on">
          <option value="">Waiting on anyone</option>
          <option value="me">Waiting on me</option>
          {WAITERS.map((w) => (
            <option key={w} value={w}>
              Waiting on {WAITER_LABEL[w].toLowerCase()}
            </option>
          ))}
        </select>
        <select value={side ?? ""} onChange={(e) => set("side", e.target.value || null)} aria-label="Status">
          <option value="">Any status</option>
          {Object.entries(SIDE_STATES).map(([key, s]) => (
            <option key={key} value={key}>
              {s.label}
            </option>
          ))}
        </select>
        {me.role !== "firm_admin" && (
          <label className="check">
            <input type="checkbox" checked={mine} onChange={(e) => set("mine", e.target.checked ? "1" : null)} /> My cases only
          </label>
        )}
        <label className="check">
          <input type="checkbox" checked={closed} onChange={(e) => set("closed", e.target.checked ? "1" : null)} /> Show decided
        </label>
        {filtered && (
          <button className="link clear" onClick={() => setParams({}, { replace: true })}>
            <X size={14} /> Clear filters
          </button>
        )}
      </div>

      <div className="card table-card">
        {shown.length === 0 ? (
          <p className="empty-line">No cases match these filters.</p>
        ) : (
          <>
            <p className="table-hint muted" id="case-table-hint">Scroll the table to see more columns.</p>
            <div className="table-scroll" role="region" aria-label="Case results table" aria-describedby="case-table-hint" tabIndex={0}>
              <table className="case-table">
                <thead>
                  <tr>
                    <th>Case</th>
                    <th>Applicant</th>
                    <th>Stage</th>
                    <th>Waiting on</th>
                    <th>Next date</th>
                    <th>Team</th>
                    <th>Opened</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((c) => {
                    const a = applicantOf(state, c.applicant_id);
                    const next = nextDeadline(c, state);
                    return (
                      <tr key={c.case_id}>
                        <td>
                          <Link className="case-id" to={`/cases/${c.case_id}`} state={{ backTo: pathname + search }} aria-label={`${c.case_id}, ${applicantName(a)}`}>
                            {c.case_id}
                          </Link>
                          <small className="muted block">{VISA_TYPES[c.visa_type]}</small>
                        </td>
                        <td>
                          <b>{applicantName(a)}</b>
                          <small className="muted block">{EMPLOYERS[c.employer_id]?.name}</small>
                        </td>
                        <td>
                          <span className="stage-cell">
                            <StageDots c={c} />
                            <span>{STAGES[c.stage].label}</span>
                          </span>
                          <SideBadge c={c} />
                          {c.source === "import" && <span className="badge grey">Imported</span>}
                        </td>
                        <td data-label="Waiting on">
                          <WaitingBadge waiting={waitingOn(c, state)} />
                        </td>
                        <td data-label="Next date">{next ? <DeadlineChip deadline={next} /> : <span className="muted">—</span>}</td>
                        <td data-label="Team">
                          <span className="team" role="img" aria-label={`Attorney ${personName(c.attorney_id)}, paralegal ${personName(c.paralegal_id)}`} title={`Attorney ${personName(c.attorney_id)}, paralegal ${personName(c.paralegal_id)}`}>
                            <Initials name={personName(c.attorney_id)} />
                            <Initials name={personName(c.paralegal_id)} />
                          </span>
                        </td>
                        <td className="muted" data-label="Opened">
                          {day(c.opened_on)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
