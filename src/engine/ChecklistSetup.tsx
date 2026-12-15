/** Firm setup's checklists: the document list each case type asks for, kept by the workflow engine. A case can only be
 * opened for a case type whose checklist is on. */
import { CheckCircle2, ListChecks } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { plural } from "../immigration/format";
import { Badge } from "../immigration/ui";
import { CASE_TYPES, type Checklist, createChecklist, listChecklists, setChecklistActive } from "./api";
import { STANDARD_CHECKLISTS } from "./checklists";
import { type Loaded, useSession } from "./session";

export default function ChecklistSetup() {
  const { token } = useSession();
  const [loaded, setLoaded] = useState<Loaded<Checklist[]>>({ state: "loading" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const [problem, setProblem] = useState("");

  const reload = useCallback(async () => {
    try {
      setLoaded({ state: "ok", value: await listChecklists(await token()) });
    } catch (error) {
      setLoaded({ state: "failed", problem: (error as Error).message });
    }
  }, [token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const lists = loaded.state === "ok" ? loaded.value : [];
  const rows = STANDARD_CHECKLISTS.map((standard) => {
    const have = lists.filter((c) => c.case_type === standard.case_type);
    return { standard, have, active: have.find((c) => c.active) };
  });
  const fixable = loaded.state === "ok" && rows.some((r) => !r.active);

  const setUp = async () => {
    setBusy(true);
    setProblem("");
    const log: string[] = [];
    try {
      const t = await token();
      for (const { standard, have, active } of rows) {
        if (active) continue;
        const name = CASE_TYPES[standard.case_type] ?? standard.case_type;
        if (have.length === 0) {
          const made = await createChecklist(t, standard);
          if (!made.active) await setChecklistActive(t, made.id, true);
          log.push(`Set up ${name}: ${plural(standard.items.length, "document")}.`);
        } else {
          await setChecklistActive(t, have[0].id, true);
          log.push(`Turned ${name} on.`);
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
    <section className="card" aria-labelledby="checklists-title">
      <div className="card-head">
        <h2 id="checklists-title">
          <ListChecks size={18} aria-hidden /> Checklists
        </h2>
      </div>
      <p className="muted">
        The documents each case type asks for. The workflow engine keeps them, and a new case copies the list that's on at that moment.
      </p>
      {loaded.state === "loading" ? (
        <p role="status">Loading the checklists…</p>
      ) : loaded.state === "failed" ? (
        <p className="alert red" role="alert">
          {loaded.problem}
        </p>
      ) : (
        <table className="setup-table">
          <thead>
            <tr>
              <th scope="col">Case type</th>
              <th scope="col">Documents</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ standard, have, active }) => {
              const shown = active ?? have[0] ?? standard;
              return (
                <tr key={standard.case_type}>
                  <td>
                    <b>{CASE_TYPES[standard.case_type] ?? standard.case_type}</b>
                    <small className="muted block">{shown.name}</small>
                  </td>
                  <td data-label="Documents">
                    {shown.items.length}
                    <small className="muted block">{shown.items.map((item) => item.label).join(", ")}</small>
                  </td>
                  <td data-label="Status">
                    {active ? <Badge tone="green">On</Badge> : have.length ? <Badge tone="amber">Turned off</Badge> : <Badge tone="amber">Not set up</Badge>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {fixable && (
        <div className="setup-action">
          <button className="button" onClick={() => void setUp()} disabled={busy}>
            {busy ? "Setting up…" : "Set up the missing checklists"}
          </button>
          <span className="muted">Creates the standard list for each case type that has none and turns it on. Nothing is removed.</span>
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
    </section>
  );
}
