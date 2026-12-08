import { defineConfig } from "vite";
import { resolve } from "node:path";

// Relative base so the build works both on GitHub Pages (/love-racing/) and locally.
export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        screen: resolve(import.meta.dirname, "index.html"),
        play: resolve(import.meta.dirname, "play.html"),
      },
    },
  },
});
