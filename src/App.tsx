/** The staff screens on sample data, with a "Working as" switch standing in for sign-in. */
import { FlaskConical, RotateCcw, Scale } from "lucide-react";
import { Component, lazy, type ReactNode, Suspense, useEffect, useRef } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";

import { FIRM, ROLES, TODAY } from "./immigration/data";
import Home from "./immigration/pages/Home";
import { STAFF, useStore } from "./immigration/store";
import { day, Initials } from "./immigration/ui";

const Cases = lazy(() => import("./immigration/pages/Cases"));
const CasePage = lazy(() => import("./immigration/pages/CasePage"));
const NewCase = lazy(() => import("./immigration/pages/NewCase"));

export default function App() {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const main = useRef<HTMLElement>(null);
  const { storageAvailable } = useStore();

  useEffect(() => {
    const caseId = /^\/cases\/([^/]+)$/.exec(pathname)?.[1];
    const heading = caseId === "new" ? "New case" : caseId ? `Case ${caseId}` : pathname === "/cases" ? "Cases" : "Home";
    document.title = `${heading} | Immigration Case System`;
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <SampleBanner />
      <TopBar />
      {!storageAvailable && (
        <p className="storage-status" role="status">Browser storage is unavailable. Changes may be lost when you reload or close this page.</p>
      )}
      <main className="content" id="main-content" ref={main} tabIndex={-1}>
        <RouteErrorBoundary key={pathname}>
          <Suspense fallback={<p className="card" role="status">Loading page…</p>}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/cases" element={<Cases />} />
              <Route path="/cases/new" element={<NewCase />} />
              <Route path="/cases/:id" element={<CasePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </main>
    </div>
  );
}

class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="card" role="alert">
        <h1>This page could not load</h1>
        <p>Reload to try again.</p>
        <button className="button" onClick={() => window.location.reload()}>Reload page</button>
      </section>
    );
  }
}

function SampleBanner() {
  const { reset } = useStore();
  const navigate = useNavigate();
  return (
    <div className="sample-banner">
      <FlaskConical size={14} aria-hidden />
      <span>Sample data as of {day(TODAY)}. People, employers, and documents are fictional. Changes stay in this browser.</span>
      <button
        className="link"
        onClick={() => {
          if (window.confirm("Start the sample data over? Your changes here are lost.")) {
            reset();
            navigate("/");
          }
        }}
      >
        <RotateCcw size={13} aria-hidden /> Reset sample data
      </button>
    </div>
  );
}

function TopBar() {
  const { me } = useStore();
  return (
    <header className="topbar">
      <NavLink to="/" className="brand">
        <span className="brand-mark">
          <Scale size={18} />
        </span>
        <span>
          {FIRM.name.replace(/ LLP$/, "")}
          <small>Immigration cases</small>
        </span>
      </NavLink>
      <nav className="tabs" aria-label="Main">
        <NavLink to="/" end>
          Home
        </NavLink>
        <NavLink to="/cases">Cases</NavLink>
      </nav>
      <WorkingAs />
      <span className="me" aria-hidden="true">
        <Initials name={me.name} />
      </span>
    </header>
  );
}

/** Sample mode's stand-in for sign-in: pick a person at the firm. Their role decides what they're asked to do. */
function WorkingAs() {
  const { me, setMe } = useStore();
  const menu = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <details
      className="working-as"
      ref={menu}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.currentTarget.open = false;
        summary.current?.focus();
      }}
    >
      <summary ref={summary}>
        Working as <b>{me.name}</b> <span className="muted">· {ROLES[me.role].label}</span>
      </summary>
      <div className="working-as-menu" role="group" aria-label="Person to work as">
        {STAFF.map((u) => (
          <button
            key={u.user_id}
            className={u.user_id === me.user_id ? "on" : ""}
            aria-pressed={u.user_id === me.user_id}
            onClick={() => {
              setMe(u.user_id);
              if (menu.current) menu.current.open = false;
              summary.current?.focus();
            }}
          >
            <Initials name={u.name} />
            <span>
              {u.name}
              <small>{ROLES[u.role].label}</small>
            </span>
          </button>
        ))}
        <p className="fine">Applicant and employer pages come in a later phase.</p>
      </div>
    </details>
  );
}
