import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import icons from "unplugin-icons/vite";
import path from "path";
import pkg from "./package.json" with { type: "json" };
import { contentSecurityPolicyPlugin } from "./vite.csp.ts";

// Same build setup as the original Air renderer (air/vite.config.ts), with the
// Electron plugin replaced by Tauri's own dev server / bundler integration.
const CHANNEL_ENV = "AIR_CHANNEL";
const DEFAULT_CHANNEL = "production";
const DEV_SERVER_PORT = 5173;
const CHUNK_WARN_LIMIT_KB = 2048;

function resolveChannel(mode: string): string {
  const fromProcess = process.env[CHANNEL_ENV];
  if (fromProcess !== undefined) return fromProcess;
  const fromFile = loadEnv(mode, process.cwd(), [CHANNEL_ENV])[CHANNEL_ENV];
  return fromFile ?? DEFAULT_CHANNEL;
}

export default defineConfig(({ mode }) => {
  const channel = resolveChannel(mode);
  return {
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __AIR_CHANNEL__: JSON.stringify(channel),
    },
    plugins: [
      react(),
      tailwindcss(),
      icons({ compiler: "jsx", jsx: "react" }),
      contentSecurityPolicyPlugin(),
    ],
    clearScreen: false,
    assetsInclude: ["**/*.md"],
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
    server: {
      port: DEV_SERVER_PORT,
      strictPort: true,
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      chunkSizeWarningLimit: CHUNK_WARN_LIMIT_KB,
    },
  };
});
