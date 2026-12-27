import path from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// Reads the shared .env at the project root. GOOGLE_CLIENT_ID is set once and used by both server and client.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(import.meta.dirname, ".."), "");
  return {
    plugins: [react()],
    define: { "import.meta.env.VITE_GOOGLE_CLIENT_ID": JSON.stringify(env.GOOGLE_CLIENT_ID || "") },
    // In development, /api calls go to the Express server, so there are no CORS issues.
    server: { port: 5173, proxy: { "/api": `http://localhost:${env.PORT || 4000}` } },
  };
});
