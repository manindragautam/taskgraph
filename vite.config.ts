import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

const apiPort = process.env.PORT || "4321";
const target = `http://127.0.0.1:${apiPort}`;

export default defineConfig({
  root: path.resolve(__dirname, "web"),
  plugins: [react()],
  build: {
    outDir: path.resolve(__dirname, "dist"),
    emptyOutDir: true,
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/graphql": { target, changeOrigin: true },
      "/schema.graphql": { target, changeOrigin: true },
      "/health": { target, changeOrigin: true },
      "/events": { target, changeOrigin: true },
      "/api": { target, changeOrigin: true },
    },
  },
});
