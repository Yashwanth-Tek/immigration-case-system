import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `npm run dev` is browser-only on sample data. The sample documents are served straight from dummy-data/documents, so
// /01-passport/IM-0899_silva_passport.jpg is dummy-data/documents/01-passport/IM-0899_silva_passport.jpg.
// `npm run dev:engine` (.env.engine, port 5186) signs in to the firm's ECM tenant and calls the workflow engine's API.
export default defineConfig({
  plugins: [react()],
  publicDir: "dummy-data/documents",
  server: { port: 5185, strictPort: true },
  // amazon-cognito-identity-js (the engine mode's sign-in) reads Node's `global`; in the browser it's globalThis.
  define: { global: "globalThis" },
});
