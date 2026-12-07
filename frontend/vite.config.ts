import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const backend = process.env.VITE_BACKEND ?? "http://localhost:8000";
const apiPrefixes = ["/auth", "/users", "/entities", "/wallets", "/investigations", "/trace", "/watches", "/notifications", "/trading", "/health"];

export default defineConfig({
  base: "/app/",
  build: { chunkSizeWarningLimit: 700 },
  plugins: [react(), tailwindcss()],
  server: {
    proxy: Object.fromEntries(apiPrefixes.map((prefix) => [prefix, { target: backend, changeOrigin: true }])),
  },
  test: {
    environment: "node",
  },
});
