import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

/**
 * Vitest configuration for @krum/archboard package.
 *
 * Run from Krum-ui/packages/archboard:
 *   npm test          → vitest run (once)
 *   npm run test:watch → vitest (watch mode)
 *
 * Or from Krum-ui workspace root:
 *   npm test --workspace=packages/archboard
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Allow imports in test files to use "@krum/archboard/..." or relative paths
      "@krum/archboard": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./tests/setup/setupTests.ts"],
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/index.ts", "src/styles/**"],
    },
  },
});
