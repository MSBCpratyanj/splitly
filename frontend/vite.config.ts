import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// /api is proxied to Django so the browser sees one origin in development.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Allow ../shared (money maths, categories, types used by both the website and the app).
    fs: { allow: [".."] },
    proxy: { "/api": "http://127.0.0.1:8000" },
  },
});
