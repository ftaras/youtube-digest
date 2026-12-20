import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { migrationsFolder } from "./migrate.js";
import { findNonAdditiveStatements } from "./migration-guard.js";

// ADR 0005: migrations only add. Old code runs against the newest schema
// during deploys and rollbacks, so nothing may be dropped, renamed, emptied or
// retyped, and no column may become required that old code doesn't fill.

describe("findNonAdditiveStatements", () => {
  it.each([
    'DROP TABLE "videos" CASCADE',
    'ALTER TABLE "videos" DROP COLUMN "reason"',
    'DROP INDEX "videos_status_index"',
    'ALTER TABLE "videos" DROP CONSTRAINT "videos_channel_id_fkey"',
    'ALTER TABLE "videos" RENAME COLUMN "reason" TO "why"',
    'ALTER TABLE "videos" RENAME TO "clips"',
    'TRUNCATE "videos"',
    'ALTER TABLE "videos" ALTER COLUMN "length" SET DATA TYPE bigint',
    'ALTER TABLE "videos" ALTER COLUMN "length" TYPE bigint USING "length"::bigint',
    "alter table videos alter length type bigint",
    'ALTER TABLE "videos" ADD COLUMN "title" text NOT NULL',
    'ALTER TABLE "videos" ALTER COLUMN "title" SET NOT NULL',
    'DELETE FROM "videos" WHERE "status" = \'Error\'',
  ])("names %s", (statement) => {
    expect(findNonAdditiveStatements(`${statement};`)).toEqual([statement]);
  });

  it("names only the statements that don't just add", () => {
    const migration = [
      "CREATE TYPE \"public\".\"video_status\" AS ENUM('New', 'Processing');--> statement-breakpoint",
      'CREATE TABLE "videos" ("id" serial PRIMARY KEY NOT NULL, "drop_reason" text, "type" text);--> statement-breakpoint',
      'ALTER TABLE "videos" ADD COLUMN "title" text DEFAULT \'\' NOT NULL;--> statement-breakpoint',
      'ALTER TABLE "videos" DROP COLUMN "title";--> statement-breakpoint',
      'ALTER TABLE "videos" ADD CONSTRAINT "videos_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "public"."channels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint',
      'CREATE INDEX "videos_status_index" ON "videos" USING btree ("status");--> statement-breakpoint',
      'ALTER TYPE "public"."video_status" ADD VALUE \'Done\';',
      "-- Never drop or rename a column here; add a new one instead.",
    ].join("\n");

    expect(findNonAdditiveStatements(migration)).toEqual([
      'ALTER TABLE "videos" DROP COLUMN "title"',
    ]);
  });
});

describe("migrations", () => {
  const files = readdirSync(migrationsFolder).filter((file) =>
    file.endsWith(".sql"),
  );

  it("exist", () => {
    expect(files).not.toEqual([]);
  });

  it.each(files)("%s only adds", (file) => {
    expect(
      findNonAdditiveStatements(
        readFileSync(join(migrationsFolder, file), "utf8"),
      ),
    ).toEqual([]);
  });
});
