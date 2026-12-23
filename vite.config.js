import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/",
  plugins: [react()],
  build: { rollupOptions: { input: ["index.html", "admin/index.html"] } },
  server: { proxy: { "/api": { target: "http://localhost:8788", changeOrigin: false } } }
});
