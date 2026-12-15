/** The signed-in person, shared by engine mode's pages: who ECM says they are, their firm roles, and a token for each
 * call. */
import { createContext, useContext } from "react";

import type { Role } from "../immigration/workflow";
import type { Identity } from "./api";

export type Session = {
  me: Identity;
  name: string;
  roles: Role[];
  /** The access token for a call, refreshed when it expired. Signs out when there's none. */
  token: () => Promise<string>;
};

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession outside the signed-in app");
  return session;
}

/** Something loaded from ECM or the engine. */
export type Loaded<T> = { state: "loading" } | { state: "ok"; value: T } | { state: "failed"; problem: string };
