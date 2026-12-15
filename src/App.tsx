/** The app on sample data, with a "Working as" switch standing in for sign-in. Staff get the firm's screens; the
 * applicant and the employer's signatory get their own pages. */
import { ChevronDown, FlaskConical, RotateCcw } from "lucide-react";
import { Component, lazy, type ReactNode, Suspense, useEffect, useRef } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";

import { isAdmin } from "./immigration/admin";
import { EMPLOYERS, FIRM, isStaff, ROLES, TODAY, type User, USERS } from "./immigration/data";
import Home from "./immigration/pages/Home";
import { isOutside } from "./immigration/portal";
import { StoreProvider, useStore } from "./immigration/store";
import { day, Initials, useNarrow } from "./immigration/ui";
import { ScalesLogo } from "./ScalesLogo";

const Cases = lazy(() => import("./immigration/pages/Cases"));
const CasePage = lazy(() => import("./immigration/pages/CasePage"));
const NewCase = lazy(() => import("./immigration/pages/NewCase"));
const Admin = lazy(() => import("./immigration/pages/Admin"));
const PortalHome = lazy(() => import("./immigration/pages/Portal").then((m) => ({ default: m.PortalHome })));
const PortalCase = lazy(() => import("./immigration/pages/Portal").then((m) => ({ default: m.PortalCase })));

export default function App() {
  return (
    <StoreProvider>
      <SampleWorkspace />
    </StoreProvider>
  );
}

function SampleWorkspace() {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const main = useRef<HTMLElement>(null);
  const { storageAvailable, me } = useStore();
  const outside = isOutside(me);

  useEffect(() => {
    const caseId = /^\/(?:cases|my)\/([^/]+)$/.exec(pathname)?.[1];
    const heading =
      caseId === "new" ? "New case" : caseId === "import" ? "Import a case" : caseId ? `Case ${caseId}` : pathname === "/cases" ? "Cases" : pathname === "/admin" ? "Admin" : "Home";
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
        <RouteErrorBoundary key={`${pathname}:${outside}`}>
          <Suspense fallback={<p className="card" role="status">Loading page…</p>}>
            {outside ? (
              <Routes>
                <Route path="/" element={<PortalHome />} />
                <Route path="/my/:id" element={<PortalCase />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            ) : (
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/cases" element={<Cases />} />
                <Route path="/cases/new" element={<NewCase />} />
                <Route path="/cases/import" element={<NewCase importing />} />
                <Route path="/cases/:id" element={<CasePage />} />
                <Route path="/admin" element={<Admin />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            )}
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
  const { pathname } = useLocation();
  const outside = isOutside(me);
  return (
    <header className="topbar">
      <NavLink to="/" className="brand">
        <span className="brand-mark">
          <ScalesLogo />
        </span>
        <span>
          {FIRM.name.split(" ")[0]}
          <small>{outside ? "Your immigration case" : "Immigration cases"}</small>
        </span>
      </NavLink>
      <nav className="tabs" aria-label="Main">
        {outside ? (
          <NavLink to="/" className={({ isActive }) => (isActive || pathname.startsWith("/my/") ? "active" : "")} end>
            {me.role === "applicant" ? "My case" : "Our cases"}
          </NavLink>
        ) : (
          <>
            <NavLink to="/" end>
              Home
            </NavLink>
            <NavLink to="/cases">Cases</NavLink>
            {isAdmin(me) && <NavLink to="/admin">Admin</NavLink>}
          </>
        )}
      </nav>
      <WorkingAs />
    </header>
  );
}

/** Sample mode's stand-in for sign-in: pick a person at the firm, an applicant or an employer's signatory. Their
 * role decides what they see and are asked to do. */
function WorkingAs() {
  const { me, setMe } = useStore();
  const navigate = useNavigate();
  const menu = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const staff = USERS.filter(isStaff);
  const applicants = USERS.filter((u) => u.role === "applicant").sort((x, y) => x.name.localeCompare(y.name));
  const signatories = USERS.filter((u) => u.role === "employer_signatory");
  const narrow = useNarrow();
  const switchTo = (u: User) => {
    const crossing = isOutside(u) !== isOutside(me);
    setMe(u.user_id);
    if (menu.current) menu.current.open = false;
    summary.current?.focus();
    // Staff and outside users have different pages: start the other kind at their home.
    if (crossing) navigate("/");
  };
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
      <summary ref={summary} aria-label={`Working as ${me.name}, ${ROLES[me.role].label}. Switch person`}>
        <Initials name={me.name} />
        <span className="who">
          <b>{me.name}</b>
          <small>{ROLES[me.role].label}</small>
        </span>
        <ChevronDown size={15} className="caret" aria-hidden />
      </summary>
      <div className="working-as-menu" role="group" aria-label="Person to work as">
        <p className="menu-title">Working as (sample sign-in)</p>
        {staff.map((u) => (
          <button key={u.user_id} className={u.user_id === me.user_id ? "on" : ""} aria-pressed={u.user_id === me.user_id} onClick={() => switchTo(u)}>
            <Initials name={u.name} />
            <span>
              {u.name}
              <small>{ROLES[u.role].label}</small>
            </span>
          </button>
        ))}
        <label className="outside-pick">
          <small>Or an applicant or employer (their own pages)</small>
          <select
            value={isOutside(me) ? me.user_id : ""}
            onChange={(ev) => {
              const u = USERS.find((x) => x.user_id === ev.target.value);
              if (u) switchTo(u);
            }}
          >
            <option value="">Pick someone</option>
            <optgroup label="Employer signatories">
              {signatories.map((u) => (
                <option key={u.user_id} value={u.user_id}>
                  {narrow ? u.name : `${u.name} · ${EMPLOYERS[u.employer_id]?.name}`}
                </option>
              ))}
            </optgroup>
            <optgroup label="Applicants">
              {applicants.map((u) => (
                <option key={u.user_id} value={u.user_id}>
                  {u.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>
    </details>
  );
}
