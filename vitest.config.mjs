import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The native app uses node:test and has its own test command.
    include: ["tests/unit/**/*.test.ts"],
  },
});
