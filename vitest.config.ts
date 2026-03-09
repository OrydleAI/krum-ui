import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

const alias = { "@": path.resolve(__dirname, ".") };

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: {
    globals: true,
    projects: [
      {
        // node-env: pure utility/hook tests under lib/
        test: {
          name: "unit",
          environment: "node",
          include: ["lib/**/*.test.ts"],
        },
      },
      {
        // jsdom-env: component and integration tests under tests/
        plugins: [react()],
        resolve: { alias },
        test: {
          name: "component",
          globals: true,
          environment: "jsdom",
          setupFiles: ["./tests/setup/setupTests.ts"],
          include: [
            "tests/unit/**/*.test.{ts,tsx}",
            "tests/component/**/*.test.{ts,tsx}",
          ],
        },
      },
      {
        // golden-state: deterministic baseline tests
        resolve: { alias },
        test: {
          name: "golden",
          globals: true,
          environment: "node",
          include: ["tests/golden/suites/**/*.test.ts"],
        },
      },
    ],
  },
});
