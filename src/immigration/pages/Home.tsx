/** Home: what's waiting on the person working, the stage pipeline, and the dates to watch. */
import { AlarmClock, ArrowRight, Briefcase, CalendarClock, ClipboardCheck, FileWarning, Inbox, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";

import { applicantName, applicantOf, EMPLOYERS, STAGE_ORDER, STAGES, TODAY, VISA_TYPES } from "../data";
import { checkDue, type CheckDue, daysFromToday, deadlines, isClosed, isMine, personName, plural, stageCounts, waitingOn, waitsOnMe, WAITER_LABEL, type Waiter } from "../rules";
import { canCreateCase } from "../newCase";
import { useStore } from "../store";
import { DeadlineChip, day, dueText, relative, StageDots, WaitingBadge } from "../ui";

export default function Home() {
  const { state, me } = useStore();
  const admin = me.role === "firm_admin";
  const [scopePreference, setScope] = useState<"mine" | "firm">("mine");
  const scope = admin ? "firm" : scopePreference;
  const scopeQuery = scope === "mine" ? "&mine=1" : "";
  const inScope = state.cases.filter((c) => scope === "firm" || isMine(c, me));
  const open = inScope.filter((c) => !isClosed(c));
  const mine = state.cases.filter((c) => waitsOnMe(c, state, me));
  const dates = open.flatMap((c) => deadlines(c, state)).sort((a, b) => a.daysLeft - b.daysLeft);
  const rfeCases = open.filter((c) => c.side_state === "rfe_received");
  const counts = stageCounts(inScope);
  // The paralegal checks the USCIS portal by hand; the firm admin sees every case's checks.
  const checksFor = me.role === "paralegal" || admin;
  const checks = checksFor
    ? state.cases.filter((c) => isMine(c, me))
        .map((c) => checkDue(c, state))
        .filter((d): d is CheckDue => d !== null)
        .sort((x, y) => x.daysLeft - y.daysLeft)
    : [];
  const checksDue = checks.filter((d) => d.due).length;

  const others: Waiter[] = ["applicant", "employer_signatory", "uscis"];
  const waitingOthers = others.map((who) => ({ who, n: open.filter((c) => waitingOn(c, state).who === who).length }));

  const firstName = me.name.split(" ")[0];
  return (
    <div className="home">
      <section className="hello">
        <div>
          <p className="eyebrow">{day(TODAY)}</p>
          <h1>Good morning, {firstName}</h1>
          <p className="muted">
            {mine.length === 0 ? "Nothing is waiting on you right now." : `${plural(mine.length, "case")} waiting on you.`}
            {checksDue > 0 && ` ${plural(checksDue, "USCIS status check")} due.`}
          </p>
        </div>
        <div className="page-actions">
          {canCreateCase(me) && (
            <Link to="/cases/new" className="button">
              <Plus size={15} /> New case
            </Link>
          )}
          <div className="segmented" role="group" aria-label="Which cases">
            <button className={scope === "mine" ? "on" : ""} aria-pressed={scope === "mine"} onClick={() => setScope("mine")} disabled={admin}>
              My cases
            </button>
            <button className={scope === "firm" ? "on" : ""} aria-pressed={scope === "firm"} onClick={() => setScope("firm")}>
              Whole firm
            </button>
          </div>
        </div>
      </section>

      <section className="stats">
        <Stat icon={<Briefcase size={18} />} n={open.length} label="Open cases" to={scope === "mine" ? "/cases?mine=1" : "/cases"} tone="navy" />
        <Stat icon={<Inbox size={18} />} n={mine.length} label="Waiting on you" to="/cases?waiting=me" tone="teal" />
        <Stat icon={<CalendarClock size={18} />} n={dates.length} label="Dates to watch" to="#dates" tone="amber" />
        <Stat icon={<FileWarning size={18} />} n={rfeCases.length} label="Open RFE cases" to={`/cases?side=rfe_received${scopeQuery}`} tone="red" />
      </section>

      {checks.length > 0 && (
        <section className="card" id="checks">
          <div className="card-head">
            <h2>
              <ClipboardCheck size={17} /> USCIS status checks
            </h2>
            <span className="muted">
              No USCIS API: look each case up on the portal and log it. {checksDue > 0 ? `${checksDue} due now.` : "None due now."}
            </span>
          </div>
          <ul className="date-list checks-list">
            {checks.map((d) => {
              const c = state.cases.find((x) => x.case_id === d.case_id)!;
              return (
                <li key={d.case_id}>
                  <Link to={`/cases/${d.case_id}?tab=uscis`}>
                    <span className="case-id">{d.case_id}</span>
                    <b>{applicantName(applicantOf(state, c.applicant_id))}</b>
                    <span className={c.receipt_number ? "receipt" : "muted"}>{c.receipt_number || "No receipt yet"}</span>
                    <span className="muted">
                      {d.last ? `Checked ${relative(daysFromToday(d.last.checked_on))} by ${personName(d.last.by)}` : `Not checked since filing ${day(c.stage_entered_on)}`}
                    </span>
                    <span className={`deadline ${d.due ? "red" : "grey"}`} title={d.why}>
                      {dueText(d.daysLeft, d.dueOn)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card pipeline-card">
        <div className="card-head">
          <h2>Pipeline</h2>
          <span className="muted">{scope === "mine" ? "Your cases" : "All cases at the firm"} by stage</span>
        </div>
        <ol className="pipeline">
          {STAGE_ORDER.map((s, i) => (
            <li key={s}>
              <Link to={`/cases?stage=${s}${scopeQuery}`} title={STAGES[s].hint}>
                <span className="num">{i + 1}</span>
                <b>{counts[s]}</b>
                <span>{STAGES[s].label}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <div className="two-col">
        <section className="card">
          <div className="card-head">
            <h2>Waiting on you</h2>
            {mine.length > 0 && (
              <Link to="/cases?waiting=me" className="more">
                All <ArrowRight size={14} />
              </Link>
            )}
          </div>
          {mine.length === 0 ? (
            <p className="empty-line">You're all caught up.</p>
          ) : (
            <ul className="task-list">
              {mine.map((c) => {
                const a = applicantOf(state, c.applicant_id);
                return (
                  <li key={c.case_id}>
                    <Link to={`/cases/${c.case_id}`}>
                      <span className="task-main">
                        <span className="case-id">{c.case_id}</span>
                        <b>{applicantName(a)}</b>
                        <span className="muted">
                          {VISA_TYPES[c.visa_type]} · {EMPLOYERS[c.employer_id]?.name}
                        </span>
                      </span>
                      <WaitingBadge waiting={waitingOn(c, state)} />
                      <StageDots c={c} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card" id="dates">
          <div className="card-head">
            <h2>
              <AlarmClock size={17} /> Dates to watch
            </h2>
            <span className="muted">RFEs, I-94s and passports</span>
          </div>
          {dates.length === 0 ? (
            <p className="empty-line">No dates coming up.</p>
          ) : (
            <ul className="date-list">
              {dates.map((d) => {
                const c = state.cases.find((x) => x.case_id === d.case_id)!;
                return (
                  <li key={`${d.case_id}-${d.kind}`}>
                    <Link to={`/cases/${d.case_id}`}>
                      <span className="case-id">{d.case_id}</span>
                      <b>{applicantName(applicantOf(state, c.applicant_id))}</b>
                      <DeadlineChip deadline={d} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="others">
            <h3>Waiting on others</h3>
            <div className="others-row">
              {waitingOthers.map(({ who, n }) => (
                <Link key={who} to={`/cases?waiting=${who}${scope === "mine" ? "&mine=1" : ""}`}>
                  <b>{n}</b> {WAITER_LABEL[who]}
                </Link>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function Stat({ icon, n, label, to, tone }: { icon: ReactNode; n: number; label: string; to: string; tone: string }) {
  const body = (
    <>
      <span className="stat-icon">{icon}</span>
      <b>{n}</b>
      <span>{label}</span>
    </>
  );
  return to.startsWith("#") ? (
    <a href={to} className={`stat ${tone}`}>
      {body}
    </a>
  ) : (
    <Link to={to} className={`stat ${tone}`}>
      {body}
    </Link>
  );
}
