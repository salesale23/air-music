import { defineConfig } from "vite";
import path from "path";

// Bundles the hidden YouTube worker window script (src/tauri/youtube-worker) into a
// single IIFE that the Rust side injects into the youtube.com worker page. The result,
// src-tauri/src/youtube/worker.js, is checked in so cargo build works on its own;
// run `npm run build:worker` after changing anything under src/tauri/youtube-worker.
export default defineConfig({
  build: {
    outDir: path.resolve(import.meta.dirname, "src-tauri/src/youtube"),
    emptyOutDir: false,
    minify: false,
    target: "es2022",
    lib: {
      entry: path.resolve(import.meta.dirname, "src/tauri/youtube-worker/main.ts"),
      name: "AirYouTubeWorker",
      formats: ["iife"],
      fileName: () => "worker.js",
    },
  },
});
