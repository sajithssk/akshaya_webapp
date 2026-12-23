import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { istNow } from "./src/hours.js";

export default defineConfig({
  base: "/",
  plugins: [react()],
  define: { __BUILD_DATE__: JSON.stringify(istNow().date) },
  build: { rollupOptions: { input: ["index.html", "admin/index.html"] } },
  server: { proxy: { "/api": { target: "http://localhost:8788", changeOrigin: false } } }
});
