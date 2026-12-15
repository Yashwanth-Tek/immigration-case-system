/** Engine mode's home: the workspace page (hero with the next deadline, work queue, case pipeline, dates to watch),
 * filled from the workflow engine's case list. Same layout and styles as the sample app's home. */
import { AlarmClock, AlertTriangle, ArrowRight, ArrowUpRight, CalendarClock, Inbox, Plus } from "lucide-react";
import { Link } from "react-router-dom";

import { Ribbons } from "../immigration/Ribbons";
import { plural } from "../immigration/format";
import { day, relative } from "../immigration/ui";
import { SIDE_STATES, STAGE_ORDER, STAGES } from "../immigration/workflow";
import { CASE_TYPES, type EngineCase, FIRM_GROUPS, WAITING_LABEL } from "./api";
import { type CaseDate, datesOf, hasOpenRfe, isOpen, stageCounts, today, useCases, waitingFor, waitsOn, waitsOnMe } from "./cases";
import { useSession } from "./session";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const OTHERS = ["applicant", "employer", "signers", "uscis"];

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

const person = (c: EngineCase) => c.applicant_name ?? c.applicant_email;
/** The case in the case list, until the case page is connected. */
const caseLink = (c: EngineCase) => `/cases?case=${c.case_number}`;

export default function EngineHome() {
  const { name, me, roles } = useSession();
  const loaded = useCases();
  const ready = loaded.state === "ok";
  const cases = loaded.state === "ok" ? loaded.value : [];
  // The engine lists every case for the firm admin, and for anyone else the cases they're on.
  const admin = roles.includes("firm_admin");
  // The paralegal checks the USCIS portal by hand; the firm admin sees every case's checks.
  const checksUscis = admin || roles.includes("paralegal");
  const open = cases.filter(isOpen);
  const mine = cases.filter((c) => waitsOnMe(c, roles));
  const dates = open.flatMap(datesOf).sort((a, b) => a.daysLeft - b.daysLeft);
  const checksDue = checksUscis ? dates.filter((d) => d.kind === "check" && d.daysLeft <= 0).length : 0;
  const counts = stageCounts(cases);
  const most = Math.max(1, ...STAGE_ORDER.map((s) => counts[s]));
  const count = (n: number) => (ready ? n : "–");
  const waitingText = loaded.state === "loading" ? "Loading…" : null;

  return (
    <div className="home">
      <section className="hero" aria-labelledby="hero-title">
        <Ribbons />
        <div className="hero-main">
          <p className="eyebrow">
            {day(today())} · {greeting()}, {name.split(" ")[0]}
          </p>
          <h1 id="hero-title">
            <span className="block">Immigration</span> <span className="block">workspace</span>
          </h1>
          <p className="hero-lede" role="status">
            {loaded.state === "loading"
              ? "Loading the cases…"
              : loaded.state === "failed"
                ? "The cases couldn't be loaded."
                : mine.length === 0
                  ? "Nothing is waiting on you right now."
                  : `${plural(mine.length, "case")} waiting on you.`}
            {checksDue > 0 && ` ${plural(checksDue, "USCIS status check")} due.`}
          </p>
          <div className="hero-actions">
            {roles.includes("paralegal") && (
              <Link to="/cases/new" className="button hero-button">
                New case <Plus size={16} strokeWidth={2.5} />
              </Link>
            )}
            <div className="segmented" role="group" aria-label="Which cases">
              <button className={admin ? "" : "on"} aria-pressed={!admin} disabled={admin}>
                My cases
              </button>
              <button className={admin ? "on" : ""} aria-pressed={admin} disabled={!admin} title={admin ? undefined : "The firm admin sees the whole firm"}>
                Whole firm
              </button>
            </div>
          </div>
          <ul className="hero-stats" aria-label="At a glance">
            <li>
              <Link to="/cases?open=1">
                <b>{count(open.length)}</b> open cases
              </Link>
            </li>
            <li>
              <Link to="/cases?waiting=me">
                <b>{count(mine.length)}</b> waiting on you
              </Link>
            </li>
            <li>
              <a href="#dates">
                <b>{count(dates.length)}</b> dates to watch
              </a>
            </li>
            <li>
              <Link to="/cases?side=rfe_received">
                <b>{count(open.filter(hasOpenRfe).length)}</b> open RFEs
              </Link>
            </li>
          </ul>
        </div>
        {ready && <NextDeadline date={dates.find((d) => d.daysLeft >= 0)} />}
      </section>

      {loaded.state === "failed" && (
        <div className="alert red home-alert" role="alert">
          <AlertTriangle size={18} aria-hidden />
          <span>
            <b>The cases didn't load.</b> {loaded.problem}
          </span>
          <button className="button secondary small" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      )}
      {roles.length === 0 && (
        <div className="alert amber home-alert">
          <AlertTriangle size={18} aria-hidden />
          <span>
            Your account isn't in a firm group yet, so no cases show here. A firm admin adds you to{" "}
            {FIRM_GROUPS.filter((g) => g.role)
              .map((g) => g.name)
              .join(" or ")}
            . You're in: {me.groups.length ? me.groups.join(", ") : "no groups"}.
          </span>
        </div>
      )}

      {loaded.state !== "failed" && (
        <>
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
                <p className="empty-line">{waitingText ?? "You're all caught up."}</p>
              ) : (
                <ul className="task-list">
                  {mine.map((c) => (
                    <li key={c.id}>
                      <Link to={caseLink(c)}>
                        <span className="task-main">
                          <span className="case-id">{c.case_number}</span>
                          <b>{person(c)}</b>
                          <span className="muted">
                            {CASE_TYPES[c.visa_type] ?? c.visa_type} · {c.employer_name}
                          </span>
                        </span>
                        <WaitingChip c={c} />
                        <Dots c={c} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card" aria-labelledby="pipeline-title">
              <div className="card-head">
                <h2 id="pipeline-title">Case pipeline</h2>
                <span className="muted small">{admin ? "The whole firm" : "Your cases"} by stage</span>
              </div>
              <ol className="stage-list">
                {STAGE_ORDER.map((s, i) => (
                  <li key={s}>
                    <Link to={`/cases?stage=${s}`} title={STAGES[s].hint}>
                      <span className="num">{i + 1}</span>
                      <span className="stage-name">{STAGES[s].label}</span>
                      <span className="bar" aria-hidden>
                        <i style={{ width: `${(counts[s] / most) * 100}%` }} />
                      </span>
                      <b>{count(counts[s])}</b>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          </div>

          <section className="card" id="dates" aria-labelledby="dates-title">
            <div className="card-head">
              <h2 id="dates-title">
                <AlarmClock size={18} /> Dates to watch
              </h2>
              <span className="muted small">Documents due and USCIS status checks</span>
            </div>
            {dates.length === 0 ? (
              <p className="empty-line">{waitingText ?? "No dates coming up."}</p>
            ) : (
              <ul className="date-list">
                {dates.map((d) => (
                  <li key={`${d.c.id}-${d.kind}`}>
                    <Link to={caseLink(d.c)}>
                      <span className="case-id">{d.c.case_number}</span>
                      <b>{person(d.c)}</b>
                      <span className={`deadline ${d.tone}`} title={`${d.what} ${day(d.date)}`}>
                        {d.what} · {day(d.date)} <small>({relative(d.daysLeft)})</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <div className="others">
              <h3>Waiting on others</h3>
              <div className="others-row">
                {OTHERS.map((who) => (
                  <Link key={who} to={`/cases?waiting=${who}`}>
                    <b>{count(open.filter((c) => waitsOn(c, who)).length)}</b> {WAITING_LABEL[who]}
                  </Link>
                ))}
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function WaitingChip({ c }: { c: EngineCase }) {
  const waiting = waitingFor(c);
  return (
    <span className={`waiting ${waiting.tone}`}>
      <b>{waiting.who}</b>
      <span>{waiting.what}</span>
    </span>
  );
}

/** The 8 stages as a compact bar: done, current, still to come. */
function Dots({ c }: { c: EngineCase }) {
  const at = STAGE_ORDER.indexOf(c.stage);
  const tone = SIDE_STATES[c.side_state as keyof typeof SIDE_STATES]?.tone ?? "";
  return (
    <span className="stage-dots" aria-hidden title={`Stage ${at + 1} of 8: ${STAGES[c.stage]?.label ?? c.stage}`}>
      {STAGE_ORDER.map((s, i) => (
        <i key={s} className={i < at ? "done" : i === at ? `now ${tone}` : ""} />
      ))}
    </span>
  );
}

/** The soonest date still ahead: a calendar tile, what's due, and whose case. The whole card opens the case. */
function NextDeadline({ date }: { date: CaseDate | undefined }) {
  if (!date) {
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
  const [, m, d] = date.date.split("-").map(Number);
  return (
    <aside className="next-deadline" aria-label="Next deadline">
      <Link
        to={caseLink(date.c)}
        className="deadline-link"
        title={`${date.what}: ${day(date.date)} (${relative(date.daysLeft)})`}
        aria-label={`Next deadline: ${date.what}, ${day(date.date)}, ${relative(date.daysLeft)}. ${person(date.c)}, case ${date.c.case_number}`}
      >
        <span className="date-tile" aria-hidden>
          <small>{MONTHS[m - 1]}</small>
          <b>{d}</b>
        </span>
        <span className="deadline-text">
          <small>Next deadline</small>
          <b>{date.what}</b>
          <span>
            {person(date.c)} · {date.c.case_number}
          </span>
        </span>
        <ArrowUpRight size={18} className="deadline-arrow" aria-hidden />
      </Link>
    </aside>
  );
}
