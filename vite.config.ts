/// <reference types="vitest/config" />
import { defineConfig } from "vite";

// The live page is served from https://maryam-nisar-ahmad.github.io/shift-solver/
// so every built link must start with /shift-solver/.
export default defineConfig({
  base: "/shift-solver/",
  worker: { format: "es" },
  build: { target: "es2022" },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 60000,
    // The solver runs long synchronous steps. Separate processes, and not too
    // many at once, keep the test runner itself responsive.
    pool: "forks",
    maxWorkers: 4,
  },
});
