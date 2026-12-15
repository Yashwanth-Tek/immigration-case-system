/**
 * Sign-in to the firm's own Cognito user pool, the same way ECM's web app does it (SRP: the password never leaves the
 * browser). Tokens stay in memory only, never in localStorage, so a page reload signs out.
 *
 * The engine and ECM both take the access token; the ID token only gives the signed-in person's name.
 */
import {
  AuthenticationDetails,
  CognitoUser,
  CognitoUserPool,
  type CognitoUserSession,
  type ICognitoStorage,
} from "amazon-cognito-identity-js";
import { createContext, type ReactNode, useContext, useMemo, useState } from "react";

import type { LoginConfig } from "./api";

export type SignInStep = "signed_in" | "new_password_required" | "totp_required";

export class SignInFailed extends Error {}

class MemoryStorage implements ICognitoStorage {
  private readonly items = new Map<string, string>();
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
  clear(): void {
    this.items.clear();
  }
}

export class Authenticator {
  private readonly storage = new MemoryStorage();
  private readonly pool: CognitoUserPool;
  private pending: CognitoUser | null = null;
  /** The name on the account, when it has one. */
  name: string | null = null;

  constructor(config: LoginConfig) {
    this.pool = new CognitoUserPool({ UserPoolId: config.user_pool_id, ClientId: config.client_id, Storage: this.storage });
  }

  signIn(email: string, password: string): Promise<SignInStep> {
    const user = new CognitoUser({ Username: email, Pool: this.pool, Storage: this.storage });
    this.pending = user;
    return new Promise((resolve, reject) =>
      user.authenticateUser(new AuthenticationDetails({ Username: email, Password: password }), this.callbacks(resolve, reject)),
    );
  }

  completeNewPassword(newPassword: string): Promise<SignInStep> {
    const user = this.requirePending();
    return new Promise((resolve, reject) => user.completeNewPasswordChallenge(newPassword, {}, this.callbacks(resolve, reject)));
  }

  submitTotp(code: string): Promise<SignInStep> {
    const user = this.requirePending();
    return new Promise((resolve, reject) => user.sendMFACode(code, this.callbacks(resolve, reject), "SOFTWARE_TOKEN_MFA"));
  }

  /** The current access token, refreshed if it expired; null when signed out. */
  accessToken(): Promise<string | null> {
    const user = this.pool.getCurrentUser();
    if (user === null) return Promise.resolve(null);
    return new Promise((resolve) =>
      user.getSession((error: Error | null, session: CognitoUserSession | null) =>
        resolve(error || !session?.isValid() ? null : session.getAccessToken().getJwtToken()),
      ),
    );
  }

  signOut(): void {
    this.pool.getCurrentUser()?.signOut();
    this.pending = null;
    this.name = null;
  }

  private requirePending(): CognitoUser {
    if (this.pending === null) throw new SignInFailed("Start by signing in.");
    return this.pending;
  }

  private callbacks(resolve: (step: SignInStep) => void, reject: (error: Error) => void) {
    // Cognito calls these without checking they exist; leaving one out would leave the sign-in waiting forever.
    const unsupported = (step: string) => () =>
      reject(new SignInFailed(`The sign-in asked for a step this app doesn't support yet (${step}). Ask your firm admin.`));
    return {
      onSuccess: (session: CognitoUserSession) => {
        this.pending = null;
        const claims = session.getIdToken().decodePayload();
        this.name = typeof claims.name === "string" && claims.name.trim() ? claims.name.trim() : null;
        resolve("signed_in");
      },
      onFailure: (error: Error) => reject(new SignInFailed(error.message)),
      newPasswordRequired: () => resolve("new_password_required"),
      totpRequired: () => resolve("totp_required"),
      mfaSetup: unsupported("setting up an authenticator app"),
      mfaRequired: unsupported("a text-message code"),
      selectMFAType: unsupported("choosing a second step"),
      customChallenge: unsupported("a custom challenge"),
    };
  }
}

type AuthState = {
  config: LoginConfig;
  authenticator: Authenticator;
  signedIn: boolean;
  /** Call after a sign-in step returns "signed_in", so the app re-renders. */
  refresh: () => void;
  signOut: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ config, children }: { config: LoginConfig; children: ReactNode }) {
  const authenticator = useMemo(() => new Authenticator(config), [config]);
  const [signedIn, setSignedIn] = useState(false);
  const state: AuthState = {
    config,
    authenticator,
    signedIn,
    refresh: () => setSignedIn(true),
    signOut: () => {
      authenticator.signOut();
      setSignedIn(false);
    },
  };
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const state = useContext(AuthContext);
  if (state === null) throw new Error("useAuth outside AuthProvider");
  return state;
}

/** A name made from an email (ana.gomez@… → "Ana Gomez"), for accounts without one, so screens never show the whole
 * address as a name. */
export function nameFromEmail(email: string): string {
  const words = email
    .split("@")[0]
    .split(/[._+-]+/)
    .filter((w) => w && !/^\d+$/.test(w));
  if (words.length === 0) return email;
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
}
