import "@fontsource-variable/manrope";
import "@fontsource-variable/source-serif-4";
import "./styles.css";

import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import { startSwingingFavicon } from "./favicon";
import { StoreProvider } from "./immigration/store";

// `npm run dev:engine` signs in to the firm's tenant and reads from the workflow engine; `npm run dev` is the sample.
// Read here rather than from engine/api.ts, so editing that file doesn't re-run this one.
const ENGINE_MODE = import.meta.env.VITE_DATA === "engine";
const EngineRoot = lazy(() => import("./engine/EngineApp"));

startSwingingFavicon();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      {ENGINE_MODE ? (
        <Suspense fallback={<p role="status">Loading…</p>}>
          <EngineRoot />
        </Suspense>
      ) : (
        <StoreProvider>
          <App />
        </StoreProvider>
      )}
    </BrowserRouter>
  </StrictMode>,
);
