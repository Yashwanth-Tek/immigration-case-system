import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Browser-only for now: no backend. The sample documents are served straight from dummy-data/documents, so
// /01-passport/IM-0899_silva_passport.jpg is dummy-data/documents/01-passport/IM-0899_silva_passport.jpg.
export default defineConfig({
  plugins: [react()],
  publicDir: "dummy-data/documents",
  server: { port: 5185, strictPort: true },
});
