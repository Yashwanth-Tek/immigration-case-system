import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ command, mode, isPreview }) => {
  // Only the local sample server needs the sample application and its documents.
  const localSample = command === "serve" && mode === "development" && !isPreview;

  return {
    plugins: [react()],
    publicDir: localSample ? "dummy-data/documents" : false,
    server: { port: 5185, strictPort: true },
    define: {
      __LOCAL_SAMPLE__: JSON.stringify(localSample),
      // Cognito's browser client expects Node's `global`.
      global: "globalThis",
    },
  };
});
