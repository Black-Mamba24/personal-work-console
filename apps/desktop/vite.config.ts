import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// @ts-expect-error `process` 由 Node.js 运行时注入。
const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  base: "./",
  define: {
    "process.env": {},
  },
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    globals: true,
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
});
