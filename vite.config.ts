/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The commit a build was made from, sent with error reports; Vercel names it in the build's environment. */
const APP_VERSION = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local";

// Vercel serves the site from the domain root.
export default defineConfig({
  base: "/",
  // No single-page fallback: a missing file answers 404 here, as it does on the host.
  appType: "mpa",
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  build: {
    // The oldest browsers the game supports (README.md). This lowers syntax only: a newer API needs a check of its own.
    target: ["chrome111", "edge111", "firefox114", "safari15.4", "ios15.4"],
  },
  test: {
    // api/ holds its tests in _lib/: Vercel would deploy one beside the functions as a function.
    include: ["{src,api}/**/*.test.{ts,tsx}"],
    coverage: {
      include: ["src/**", "api/**"],
      exclude: [
        "**/*.test.*",
        "src/testing/**",
        "**/*.d.ts",
        "**/*.json",
        "**/*.css",
      ],
      reporter: ["text"],
    },
  },
});
