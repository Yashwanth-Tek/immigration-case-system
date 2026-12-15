/** Engine mode's case list: the cases the workflow engine sends, narrowed to what a link from the home page asks for
 * (a stage, who it waits on, one case). */
import { Plus } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import { plural } from "../immigration/format";
import { Badge, day } from "../immigration/ui";
import { SIDE_STATES, STAGE_ORDER, STAGES } from "../immigration/workflow";
import { CASE_TYPES, WAITING_LABEL } from "./api";
import { caseFilter, useCases } from "./cases";
import { useSession } from "./session";

export default function EngineCases() {
  const { roles } = useSession();
  const [params] = useSearchParams();
  const cases = useCases();
  const filter = caseFilter(params, roles);
  const shown = cases.state === "ok" ? (filter ? cases.value.filter(filter.test) : cases.value) : [];
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Cases</h1>
          <p className="muted" role="status">
            {cases.state === "ok" ? plural(shown.length, "case") : cases.state === "loading" ? "Loading…" : "Couldn't load"}
          </p>
          {filter && (
            <p className="muted">
              Showing {filter.label}. <Link to="/cases">Show all cases</Link>
            </p>
          )}
        </div>
        {roles.includes("paralegal") && (
          <div className="page-actions">
            <Link to="/cases/new" className="button">
              <Plus size={15} /> New case
            </Link>
          </div>
        )}
      </div>
      <div className="card table-card">
        {cases.state === "loading" ? (
          <p className="empty-line">Loading cases from the workflow engine…</p>
        ) : cases.state === "failed" ? (
          <p className="alert red" role="alert">
            {cases.problem}
          </p>
        ) : shown.length === 0 ? (
          <p className="empty-line">{filter ? "No cases match." : "No cases in the engine yet."}</p>
        ) : (
          <div className="table-scroll" role="region" aria-label="Case results table" tabIndex={0}>
            <table className="case-table">
              <thead>
                <tr>
                  <th>Case</th>
                  <th>Applicant</th>
                  <th>Stage</th>
                  <th>Waiting on</th>
                  <th>Documents due</th>
                  <th>Opened</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className="case-id">{c.case_number}</span>
                      <small className="muted block">{CASE_TYPES[c.visa_type] ?? c.visa_type}</small>
                    </td>
                    <td>
                      <b>{c.applicant_name ?? c.applicant_email}</b>
                      <small className="muted block">{c.employer_name}</small>
                    </td>
                    <td>
                      <span className="stage-cell">
                        <span>
                          {STAGE_ORDER.indexOf(c.stage) + 1}. {STAGES[c.stage]?.label ?? c.stage}
                        </span>
                      </span>
                      <SideState value={c.side_state} />
                      {c.source === "import" && <Badge tone="grey">Imported</Badge>}
                    </td>
                    <td data-label="Waiting on">{WAITING_LABEL[c.waiting_on] ?? c.waiting_on}</td>
                    <td data-label="Documents due">{day(c.due_at)}</td>
                    <td className="muted" data-label="Opened">
                      {day(c.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function SideState({ value }: { value: string }) {
  if (!value) return null;
  const known = SIDE_STATES[value as keyof typeof SIDE_STATES];
  return known ? <Badge tone={known.tone}>{known.label}</Badge> : <Badge tone="grey">{value.replace(/_/g, " ")}</Badge>;
}
