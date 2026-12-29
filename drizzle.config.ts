import { defineConfig } from "drizzle-kit";

// Used only by drizzle-kit to generate migrations: `npm run db:generate`.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./migrations",
  casing: "snake_case",
});
