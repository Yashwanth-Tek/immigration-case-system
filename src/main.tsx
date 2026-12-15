import "@fontsource-variable/manrope";
import "@fontsource-variable/source-serif-4";
import "./styles.css";

import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import { startSwingingFavicon } from "./favicon";

declare const __LOCAL_SAMPLE__: boolean;

const Workspace = __LOCAL_SAMPLE__
  ? lazy(() => import("./App").catch(() => ({ default: SampleLoadError })))
  : lazy(() => import("./engine/EngineApp"));

function SampleLoadError() {
  return (
    <main className="content">
      <div className="card" role="alert">
        <h1>Couldn’t load sample mode</h1>
        <p>Set up the local fixtures using the README, then restart the development server.</p>
      </div>
    </main>
  );
}

startSwingingFavicon();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <Workspace />
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
);
