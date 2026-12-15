/** Engine mode (`npm run dev:engine`): people sign in to the firm's ECM tenant, and the screens read from the workflow
 * engine. So far the home page, the case list, opening a case and the firm admin's setup (groups, people, checklists)
 * are connected; the other screens move over one at a time. */
import "./engine.css";

import { ChevronDown, LogOut, PlugZap } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";

import { Badge, Initials } from "../immigration/ui";
import { ScalesLogo } from "../ScalesLogo";
import { identity, type Identity, loadLoginConfig, type LoginConfig, ROLE_LABEL, rolesOf, TENANT, tenantTitle } from "./api";
import { AuthProvider, nameFromEmail, useAuth } from "./auth";
import EngineCases from "./EngineCases";
import EngineHome from "./EngineHome";
import EngineNewCase from "./EngineNewCase";
import { type Session, SessionContext, useSession } from "./session";
import SignIn from "./SignIn";
import SignInPage from "./SignInPage";

const FirmSetup = lazy(() => import("./FirmSetup"));

export default function EngineRoot() {
  const [config, setConfig] = useState<LoginConfig | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    loadLoginConfig().then(setConfig, (error: Error) => setProblem(error.message));
  }, []);
  if (problem)
    return (
      <SignInPage>
        <div role="alert">
          <h1 className="long">Can't reach the firm's sign-in</h1>
          <p className="muted">{problem}</p>
        </div>
        <button className="button" onClick={() => window.location.reload()}>Try again</button>
      </SignInPage>
    );
  if (!config)
    return (
      <SignInPage>
        <p role="status">Loading the firm's sign-in…</p>
      </SignInPage>
    );
  return (
    <AuthProvider config={config}>
      <Gate />
    </AuthProvider>
  );
}

// ---------------------------------------------------------------- the signed-in session

function Gate() {
  const { signedIn, authenticator, signOut } = useAuth();
  const [me, setMe] = useState<Identity | null>(null);
  const [problem, setProblem] = useState("");

  const token = useCallback(async () => {
    const value = await authenticator.accessToken();
    if (value === null) {
      signOut();
      throw new Error("Your sign-in ended. Sign in again.");
    }
    return value;
  }, [authenticator, signOut]);

  useEffect(() => {
    if (!signedIn) {
      setMe(null);
      setProblem("");
      return;
    }
    token()
      .then(identity)
      .then(setMe, (error: Error) => setProblem(error.message));
  }, [signedIn, token]);

  if (!signedIn) return <SignIn />;
  if (problem)
    return (
      <SignInPage>
        <div role="alert">
          <h1 className="long">ECM didn't accept the sign-in</h1>
          <p className="muted">{problem}</p>
        </div>
        <button className="button" onClick={signOut}>Back to sign-in</button>
      </SignInPage>
    );
  if (!me)
    return (
      <SignInPage>
        <p role="status">Signing in…</p>
      </SignInPage>
    );
  const session: Session = { me, name: authenticator.name ?? nameFromEmail(me.email), roles: rolesOf(me), token };
  return (
    <SessionContext.Provider value={session}>
      <Shell />
    </SessionContext.Provider>
  );
}

// ---------------------------------------------------------------- the app shell

function Shell() {
  const { roles } = useSession();
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    const page = pathname === "/cases/new" ? "New case" : pathname === "/cases" ? "Cases" : pathname === "/admin" ? "Firm setup" : "Home";
    document.title = `${page} | Immigration Case System`;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname]);
  return (
    <div className="app">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <div className="sample-banner engine-banner">
        <PlugZap size={14} aria-hidden />
        <span>
          Connected to tenant <b>{TENANT}</b> (ECM dev) and the workflow engine. Connected so far: home, the case list, opening a case and firm setup.
        </span>
      </div>
      <header className="topbar">
        <NavLink to="/" className="brand">
          <span className="brand-mark">
            <ScalesLogo />
          </span>
          <span>
            {tenantTitle()}
            <small>Immigration cases</small>
          </span>
        </NavLink>
        <nav className="tabs" aria-label="Main">
          <NavLink to="/" end>
            Home
          </NavLink>
          <NavLink to="/cases">Cases</NavLink>
          {roles.includes("firm_admin") && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <SignedInMenu />
      </header>
      <main className="content" id="main-content" ref={main} tabIndex={-1}>
        <Suspense fallback={<p className="card" role="status">Loading page…</p>}>
          <Routes>
            <Route path="/" element={<EngineHome />} />
            <Route path="/cases" element={<EngineCases />} />
            <Route path="/cases/new" element={<EngineNewCase />} />
            <Route path="/admin" element={<FirmSetup />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}

function SignedInMenu() {
  const { name, me, roles } = useSession();
  const { signOut } = useAuth();
  const menu = useRef<HTMLDetailsElement>(null);
  const role = roles[0] ? (ROLE_LABEL[roles[0]] ?? roles[0]) : "No firm role yet";
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <details className="working-as" ref={menu}>
      <summary aria-label={`Signed in as ${name}, ${role}. Account menu`}>
        <Initials name={name} />
        <span className="who">
          <b>{name}</b>
          <small>{role}</small>
        </span>
        <ChevronDown size={15} className="caret" aria-hidden />
      </summary>
      <div className="working-as-menu signed-in-menu">
        <p className="menu-title">Signed in</p>
        <p className="email">{me.email}</p>
        <div className="groups" aria-label="Your ECM groups">
          {me.groups.length ? me.groups.map((g) => <Badge key={g} tone="grey">{g}</Badge>) : <span className="muted">No groups</span>}
        </div>
        <button onClick={signOut}>
          <LogOut size={16} aria-hidden /> Sign out
        </button>
      </div>
    </details>
  );
}
