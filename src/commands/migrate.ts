// The migrate start command: applies every pending migration, then exits.
import { loadSettingsOrExit } from "../settings.js";
import { migrateDatabase } from "../db/migrate.js";

const settings = loadSettingsOrExit("migrate", process.env);
await migrateDatabase(settings.DATABASE_URL);
console.log("Migrations applied");
