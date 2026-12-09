/** The app's working copy of the sample data, kept in this browser (localStorage) and shared across tabs.
 * Reset puts the sample data back. Nothing leaves the browser. */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { type Case, seedState, type State, TODAY, type User, USERS, userById } from "./data";
import { applyNewCase, canCreateCase, type NewCaseInput, nextCaseId } from "./newCase";
import { canLogUscis, canSetHold } from "./rules";
import { applyUscisUpdate, problems, statusesFor, type UscisUpdate } from "./uscis";

const STATE_KEY = "immigration-sample-v1";
const USER_KEY = "immigration-working-as";
/** Who the app opens as the first time: an attorney, since they see the most of the workflow. */
const DEFAULT_USER = "U02";

/** Staff the "Working as" switch offers in Phase 1. Applicants and employer signatories get their own pages later. */
export const STAFF: User[] = USERS.filter((u) => u.role === "firm_admin" || u.role === "attorney" || u.role === "paralegal");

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
  reset: () => void;
};

const StoreContext = createContext<Store | null>(null);

function load(): { state: State; available: boolean } {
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
  return STAFF.find((u) => u.user_id === id) ?? userById(DEFAULT_USER)!;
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
    const user = STAFF.find((u) => u.user_id === userId);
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

  const reset = useCallback(() => {
    try {
      localStorage.removeItem(STATE_KEY);
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
    current.current = seedState();
    setState(current.current);
  }, []);

  const value = useMemo(
    () => ({ state, me, storageAvailable, setMe, setHold, logUscis, createCase, reset }),
    [state, me, storageAvailable, setMe, setHold, logUscis, createCase, reset],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore outside StoreProvider");
  return store;
}
