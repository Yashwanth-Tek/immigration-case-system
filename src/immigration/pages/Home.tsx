/** Home: the workspace hero with the next deadline, the work queue, the case pipeline, USCIS checks and dates to watch. */
import { AlarmClock, ArrowRight, ArrowUpRight, CalendarClock, ClipboardCheck, Inbox, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { applicantName, applicantOf, EMPLOYERS, STAGE_ORDER, STAGES, type State, TODAY, VISA_TYPES } from "../data";
import { checkDue, type CheckDue, type Deadline, daysFromToday, deadlines, isClosed, isMine, personName, plural, stageCounts, waitingOn, waitsOnMe, WAITER_LABEL, type Waiter } from "../rules";
import { canCreateCase } from "../newCase";
import { Ribbons } from "../Ribbons";
import { useStore } from "../store";
import { DeadlineChip, day, dueText, relative, StageDots, WaitingBadge } from "../ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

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
  const most = Math.max(1, ...STAGE_ORDER.map((s) => counts[s]));
  // The paralegal checks the USCIS portal by hand; the firm admin sees every case's checks.
  const checksFor = me.role === "paralegal" || admin;
  const checks = checksFor
    ? state.cases
        .filter((c) => isMine(c, me))
        .map((c) => checkDue(c, state))
        .filter((d): d is CheckDue => d !== null)
        .sort((x, y) => x.daysLeft - y.daysLeft)
    : [];
  const checksDue = checks.filter((d) => d.due).length;

  const others: Waiter[] = ["applicant", "employer_signatory", "uscis"];
  const waitingOthers = others.map((who) => ({ who, n: open.filter((c) => waitingOn(c, state).who === who).length }));

  return (
    <div className="home">
      <section className="hero" aria-labelledby="hero-title">
        <Ribbons />
        <div className="hero-main">
          <p className="eyebrow">
            {day(TODAY)} · {greeting()}, {me.name.split(" ")[0]}
          </p>
          <h1 id="hero-title">
            <span className="block">Immigration</span> <span className="block">workspace</span>
          </h1>
          <p className="hero-lede">
            {mine.length === 0 ? "Nothing is waiting on you right now." : `${plural(mine.length, "case")} waiting on you.`}
            {checksDue > 0 && ` ${plural(checksDue, "USCIS status check")} due.`}
          </p>
          <div className="hero-actions">
            {canCreateCase(me) && (
              <Link to="/cases/new" className="button hero-button">
                New case <Plus size={16} strokeWidth={2.5} />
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
          <ul className="hero-stats" aria-label="At a glance">
            <li>
              <Link to={scope === "mine" ? "/cases?mine=1" : "/cases"}>
                <b>{open.length}</b> open cases
              </Link>
            </li>
            <li>
              <Link to="/cases?waiting=me">
                <b>{mine.length}</b> waiting on you
              </Link>
            </li>
            <li>
              <a href="#dates">
                <b>{dates.length}</b> dates to watch
              </a>
            </li>
            <li>
              <Link to={`/cases?side=rfe_received${scopeQuery}`}>
                <b>{rfeCases.length}</b> open RFEs
              </Link>
            </li>
          </ul>
        </div>
        <NextDeadline deadline={dates.find((d) => d.daysLeft >= 0)} state={state} />
      </section>

      <div className="home-grid">
        <section className="card" aria-labelledby="queue-title">
          <div className="card-head">
            <h2 id="queue-title">
              <Inbox size={18} /> Work queue
            </h2>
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

        <section className="card" aria-labelledby="pipeline-title">
          <div className="card-head">
            <h2 id="pipeline-title">Case pipeline</h2>
            <span className="muted small">{scope === "mine" ? "Your cases" : "The whole firm"} by stage</span>
          </div>
          <ol className="stage-list">
            {STAGE_ORDER.map((s, i) => (
              <li key={s}>
                <Link to={`/cases?stage=${s}${scopeQuery}`} title={STAGES[s].hint}>
                  <span className="num">{i + 1}</span>
                  <span className="stage-name">{STAGES[s].label}</span>
                  <span className="bar" aria-hidden>
                    <i style={{ width: `${(counts[s] / most) * 100}%` }} />
                  </span>
                  <b>{counts[s]}</b>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {checks.length > 0 && (
        <section className="card" id="checks">
          <div className="card-head">
            <h2>
              <ClipboardCheck size={18} /> USCIS status checks
            </h2>
            <span className="muted small">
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

      <section className="card" id="dates">
        <div className="card-head">
          <h2>
            <AlarmClock size={18} /> Dates to watch
          </h2>
          <span className="muted small">RFEs, I-94s and passports</span>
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
              <Link key={who} to={`/cases?waiting=${who}${scopeQuery}`}>
                <b>{n}</b> {WAITER_LABEL[who]}
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

/** The soonest date still ahead: a calendar tile, what's due, and whose case. The whole card opens the case. */
function NextDeadline({ deadline, state }: { deadline: Deadline | undefined; state: State }) {
  if (!deadline) {
    return (
      <aside className="next-deadline empty" aria-label="Next deadline">
        <span className="date-tile" aria-hidden>
          <CalendarClock size={20} />
        </span>
        <span className="deadline-text">
          <small>Next deadline</small>
          <b>Nothing coming up</b>
        </span>
      </aside>
    );
  }
  const c = state.cases.find((x) => x.case_id === deadline.case_id)!;
  const [, m, d] = deadline.date.split("-").map(Number);
  const who = applicantName(applicantOf(state, c.applicant_id));
  return (
    <aside className="next-deadline" aria-label="Next deadline">
      <Link
        to={`/cases/${c.case_id}`}
        className="deadline-link"
        title={`${deadline.what}: ${day(deadline.date)} (${relative(deadline.daysLeft)})`}
        aria-label={`Next deadline: ${deadline.what}, ${day(deadline.date)}, ${relative(deadline.daysLeft)}. ${who}, case ${c.case_id}`}
      >
        <span className="date-tile" aria-hidden>
          <small>{MONTHS[m - 1]}</small>
          <b>{d}</b>
        </span>
        <span className="deadline-text">
          <small>Next deadline</small>
          <b>{deadline.what}</b>
          <span>
            {who} · {c.case_id}
          </span>
        </span>
        <ArrowUpRight size={18} className="deadline-arrow" aria-hidden />
      </Link>
    </aside>
  );
}
