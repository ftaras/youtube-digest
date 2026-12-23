import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    // Starts Postgres in Docker through Testcontainers, so tests need Docker.
    globalSetup: ["src/test/global-setup.ts"],
  },
});
