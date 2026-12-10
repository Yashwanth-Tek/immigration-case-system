/** The app's working copy of the sample data, kept in this browser (localStorage) and shared across tabs.
 * Reset puts the sample data back. Nothing leaves the browser. */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { applyAddEmployer, applyAddPerson, applyReassign, applyTemplate, type EmployerInput, type PersonInput, type TemplateLine } from "./admin";
import { type Case, seedState, type State, syncAdded, TODAY, type User, USERS, userById, type VisaType } from "./data";
import { applyReview, applyUpload, canUploadTo } from "./docs";
import {
  applyEvidence,
  applyFiling,
  applyImport,
  applyRfeSent,
  applySign,
  canImport,
  type EvidenceChange,
  type FilingInput,
  type ImportInput,
  type RfeSent,
} from "./filing";
import { clearFiles, saveFile, uploadProblem } from "./files";
import { applyApplicantAnswer, applyApproveStep1, applyAttorneyDecision, applyFillForms, applyOverride, applySaveDraft } from "./review";
import { applyNewCase, canCreateCase, type NewCaseInput, nextCaseId } from "./newCase";
import { canLogUscis, canSetHold } from "./rules";
import { applyUscisUpdate, problems, statusesFor, type UscisUpdate } from "./uscis";

const STATE_KEY = "immigration-sample-v1";
const USER_KEY = "immigration-working-as";
/** Who the app opens as the first time: an attorney, since they see the most of the workflow. */
const DEFAULT_USER = "U02";

export type UploadResult = { ok: true; docId: string } | { ok: false; problem: string };

type Store = {
  state: State;
  me: User;
  storageAvailable: boolean;
  setMe: (userId: string) => void;
  /** Puts a case on hold, or takes it off hold, with a note in its timeline. */
  setHold: (caseId: string, onHold: boolean, note: string) => boolean;
  /** Records a check of the USCIS portal ("no change" or a new status) and moves the case on from it. */
  logUscis: (caseId: string, update: UscisUpdate) => boolean;
  /** Opens a new case at stage 1 with its checklist. Returns the new case id, or null if it couldn't be created. */
  createCase: (input: NewCaseInput) => string | null;
  /** Uploads a file to a checklist line for the applicant or employer. Resolves to the new document's id, or the problem. */
  uploadDoc: (caseId: string, slot: string, file: File) => Promise<UploadResult>;
  /** Accepts a document, or rejects it with a reason. */
  reviewDoc: (caseId: string, docId: string, accept: boolean, reason: string) => boolean;
  /** Stages 2 to 4: fill the I-129, edit it, override a failed check, and the three review steps. */
  fillForms: (caseId: string) => boolean;
  saveDraft: (caseId: string, edited: Record<string, string>) => boolean;
  overrideCheck: (caseId: string, check: string, note: string) => boolean;
  approveStep1: (caseId: string) => boolean;
  recordApplicant: (caseId: string, confirmed: boolean, comment: string, channel: string) => boolean;
  attorneyDecision: (caseId: string, approve: boolean, comment: string) => boolean;
  /** Phase 4: signing (by the signer, or a signed copy recorded by the firm), filing, the RFE response, importing. */
  sign: (caseId: string, envelopeId: string, signature: string) => boolean;
  file: (caseId: string, filing: FilingInput) => boolean;
  rfeEvidence: (caseId: string, rfeId: string, change: EvidenceChange) => boolean;
  rfeSent: (caseId: string, rfeId: string, sent: RfeSent) => boolean;
  importCase: (input: ImportInput) => string | null;
  /** Phase 6, the firm admin: checklists, people, employers, who works on a case. */
  saveTemplate: (visa: VisaType, lines: TemplateLine[]) => boolean;
  addPerson: (person: PersonInput) => boolean;
  addEmployer: (employer: EmployerInput) => boolean;
  reassign: (caseId: string, role: "attorney" | "paralegal", userId: string) => boolean;
  reset: () => void;
};

const StoreContext = createContext<Store | null>(null);

function load(): { state: State; available: boolean } {
  const loaded = readSaved();
  syncAdded(loaded.state);
  return loaded;
}

function readSaved(): { state: State; available: boolean } {
  let saved: string | null;
  try {
    saved = localStorage.getItem(STATE_KEY);
  } catch {
    return { state: seedState(), available: false };
  }
  const seed = seedState();
  try {
    if (saved) {
      const copy: Partial<State> = JSON.parse(saved) ?? {};
      for (const key of Object.keys(seed) as (keyof State)[]) {
        if (key in copy && !Array.isArray(copy[key])) return { state: seed, available: true };
      }
      // Lists added since the copy was saved start from the sample.
      return { state: { ...seed, ...copy }, available: true };
    }
  } catch {
    // An unreadable copy falls back to the sample data.
  }
  return { state: seed, available: true };
}

function loadUser(): User {
  let id: string | null = null;
  try {
    id = localStorage.getItem(USER_KEY);
  } catch {
    // The role can still be switched for the current page.
  }
  return USERS.find((u) => u.user_id === id) ?? userById(DEFAULT_USER)!;
}

/** The time now, on a sample date (the sample's "today" by default): events added here sort after the sample's own. */
function nowOnSampleDay(date: string = TODAY): string {
  return `${date}T${new Date().toTimeString().slice(0, 8)}`;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(load);
  const [state, setState] = useState(initial.state);
  const [storageAvailable, setStorageAvailable] = useState(initial.available);
  const [me, setMeState] = useState<User>(loadUser);
  const current = useRef(state);

  // Another tab changed the data or the person: follow it.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STATE_KEY || event.key === null) {
        const loaded = load();
        current.current = loaded.state;
        setState(loaded.state);
        setStorageAvailable(loaded.available);
      }
      if (event.key === USER_KEY || event.key === null) setMeState(loadUser());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const save = useCallback((change: (s: State) => State) => {
    const next = change(current.current);
    if (next === current.current) return false;
    syncAdded(next);
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(next));
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
    current.current = next;
    setState(next);
    return true;
  }, []);

  const setMe = useCallback((userId: string) => {
    const user = USERS.find((u) => u.user_id === userId);
    if (!user) return;
    try {
      localStorage.setItem(USER_KEY, userId);
    } catch {
      setStorageAvailable(false);
    }
    setMeState(user);
  }, []);

  const setHold = useCallback(
    (caseId: string, onHold: boolean, note: string) =>
      save((s) => {
        const target = s.cases.find((c) => c.case_id === caseId);
        if (!target || !canSetHold(target, me) || onHold === (target.side_state === "on_hold")) return s;
        const updated: Case = { ...target, side_state: onHold ? "on_hold" : "" };
        return {
          ...s,
          cases: s.cases.map((c) => (c.case_id === caseId ? updated : c)),
          events: [
            ...s.events,
            {
              event_id: `EV-L${Date.now()}`,
              case_id: caseId,
              at: nowOnSampleDay(),
              from_stage: target.stage,
              to_stage: target.stage,
              actor_user_id: me.user_id,
              actor_role: me.role,
              note: (onHold ? "Put on hold" : "Taken off hold") + (note ? `: ${note}` : ""),
            },
          ],
        };
      }),
    [save, me],
  );

  const logUscis = useCallback(
    (caseId: string, update: UscisUpdate) => save((s) => {
      const target = s.cases.find((c) => c.case_id === caseId);
      if (!target || !canLogUscis(target, me) || !["submitted_to_uscis", "uscis_processing"].includes(target.stage)) return s;
      if (update.status !== "no_change" && !statusesFor(target, s).includes(update.status)) return s;
      if (Object.keys(problems(update)).length) return s;
      return applyUscisUpdate(s, caseId, update, me, nowOnSampleDay(update.checked_on));
    }),
    [save, me],
  );

  const createCase = useCallback(
    (input: NewCaseInput) => {
      if (!canCreateCase(me)) return null;
      const caseId = nextCaseId(current.current);
      return save((s) => applyNewCase(s, input, caseId, me, nowOnSampleDay())) ? caseId : null;
    },
    [save, me],
  );

  const uploadDoc = useCallback(
    async (caseId: string, slotKey: string, file: File): Promise<UploadResult> => {
      const problem = uploadProblem(file);
      if (problem) return { ok: false, problem };
      const refused: UploadResult = { ok: false, problem: "This line can't take a file right now." };
      const c = current.current.cases.find((x) => x.case_id === caseId);
      const slot = current.current.checklist.find((s) => s.case_id === caseId && s.slot === slotKey);
      if (!c || !slot || !canUploadTo(c, slot, me)) return refused;
      const docId = `DOC-L${Date.now()}`;
      try {
        await saveFile(docId, file);
      } catch {
        return { ok: false, problem: "The browser couldn't store the file. Try a smaller one." };
      }
      return save((s) => applyUpload(s, caseId, slotKey, docId, file.name, me, nowOnSampleDay())) ? { ok: true, docId } : refused;
    },
    [save, me],
  );

  const reviewDoc = useCallback(
    (caseId: string, docId: string, accept: boolean, reason: string) => save((s) => applyReview(s, caseId, docId, accept, reason, me, nowOnSampleDay())),
    [save, me],
  );

  const fillForms = useCallback((caseId: string) => save((s) => applyFillForms(s, caseId, me, nowOnSampleDay())), [save, me]);
  const saveDraft = useCallback((caseId: string, edited: Record<string, string>) => save((s) => applySaveDraft(s, caseId, edited, me, nowOnSampleDay())), [save, me]);
  const overrideCheck = useCallback((caseId: string, check: string, note: string) => save((s) => applyOverride(s, caseId, check, note, me, nowOnSampleDay())), [save, me]);
  const approveStep1 = useCallback((caseId: string) => save((s) => applyApproveStep1(s, caseId, me, nowOnSampleDay())), [save, me]);
  const recordApplicant = useCallback(
    (caseId: string, confirmed: boolean, comment: string, channel: string) => save((s) => applyApplicantAnswer(s, caseId, confirmed, comment, channel, me, nowOnSampleDay())),
    [save, me],
  );
  const attorneyDecision = useCallback(
    (caseId: string, approve: boolean, comment: string) => save((s) => applyAttorneyDecision(s, caseId, approve, comment, me, nowOnSampleDay())),
    [save, me],
  );

  const sign = useCallback((caseId: string, envelopeId: string, signature: string) => save((s) => applySign(s, caseId, envelopeId, signature, me, nowOnSampleDay())), [save, me]);
  const file = useCallback((caseId: string, filing: FilingInput) => save((s) => applyFiling(s, caseId, filing, me, nowOnSampleDay())), [save, me]);
  const rfeEvidence = useCallback((caseId: string, rfeId: string, change: EvidenceChange) => save((s) => applyEvidence(s, caseId, rfeId, change, me)), [save, me]);
  const rfeSent = useCallback((caseId: string, rfeId: string, sent: RfeSent) => save((s) => applyRfeSent(s, caseId, rfeId, sent, me, nowOnSampleDay())), [save, me]);
  const importCase = useCallback(
    (input: ImportInput) => {
      if (!canImport(me)) return null;
      const caseId = nextCaseId(current.current);
      return save((s) => applyImport(s, input, caseId, me, nowOnSampleDay())) ? caseId : null;
    },
    [save, me],
  );
  const saveTemplate = useCallback((visa: VisaType, lines: TemplateLine[]) => save((s) => applyTemplate(s, visa, lines, me)), [save, me]);
  const addPerson = useCallback((person: PersonInput) => save((s) => applyAddPerson(s, person, me)), [save, me]);
  const addEmployer = useCallback((employer: EmployerInput) => save((s) => applyAddEmployer(s, employer, me)), [save, me]);
  const reassign = useCallback(
    (caseId: string, role: "attorney" | "paralegal", userId: string) => save((s) => applyReassign(s, caseId, role, userId, me, nowOnSampleDay())),
    [save, me],
  );

  const reset = useCallback(() => {
    clearFiles().catch(() => undefined);
    try {
      localStorage.removeItem(STATE_KEY);
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
    current.current = seedState();
    syncAdded(current.current);
    setState(current.current);
    // Someone added in this browser is gone after a reset: go back to the default person.
    setMeState((u) => userById(u.user_id) ?? userById(DEFAULT_USER)!);
  }, []);

  const value = useMemo(
    () => ({
      state,
      me,
      storageAvailable,
      setMe,
      setHold,
      logUscis,
      createCase,
      uploadDoc,
      reviewDoc,
      fillForms,
      saveDraft,
      overrideCheck,
      approveStep1,
      recordApplicant,
      attorneyDecision,
      sign,
      file,
      rfeEvidence,
      rfeSent,
      importCase,
      saveTemplate,
      addPerson,
      addEmployer,
      reassign,
      reset,
    }),
    [
      state,
      me,
      storageAvailable,
      setMe,
      setHold,
      logUscis,
      createCase,
      uploadDoc,
      reviewDoc,
      fillForms,
      saveDraft,
      overrideCheck,
      approveStep1,
      recordApplicant,
      attorneyDecision,
      sign,
      file,
      rfeEvidence,
      rfeSent,
      importCase,
      saveTemplate,
      addPerson,
      addEmployer,
      reassign,
      reset,
    ],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore outside StoreProvider");
  return store;
}
