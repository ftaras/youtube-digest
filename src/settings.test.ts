import { readFileSync } from "node:fs";
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { loadSettings, type StartCommand } from "./settings.js";

const websiteRequired = {
  DATABASE_URL: "postgresql://app:secret@localhost:5432/app",
  GOOGLE_CLIENT_ID: "google-client-id",
  GOOGLE_CLIENT_SECRET: "google-client-secret",
  SESSION_SECRET: "session-secret",
  TELEGRAM_BOT_TOKEN: "telegram-bot-token",
  TELEGRAM_WEBHOOK_SECRET: "telegram-webhook-secret",
  YOUTUBE_API_KEY: "youtube-api-key",
  ADMIN_EMAIL: "admin@example.com",
};

const videoFinderRequired = {
  DATABASE_URL: websiteRequired.DATABASE_URL,
  YOUTUBE_API_KEY: websiteRequired.YOUTUBE_API_KEY,
};

const summaryWriterRequired = {
  DATABASE_URL: websiteRequired.DATABASE_URL,
  GEMINI_API_KEY: "gemini-api-key",
};

const digestSenderRequired = {
  DATABASE_URL: websiteRequired.DATABASE_URL,
  TELEGRAM_BOT_TOKEN: websiteRequired.TELEGRAM_BOT_TOKEN,
};

/** Every required setting of every start command: the credentials. */
const everyRequired = { ...websiteRequired, ...summaryWriterRequired };

/** Each start command's own prefix; the compiler insists on every command. */
const partPrefixes = {
  website: "WEBSITE_",
  videoFinder: "VIDEO_FINDER_",
  summaryWriter: "SUMMARY_WRITER_",
  digestSender: "DIGEST_SENDER_",
  // Reserved only: the migrate command has no tunable settings of its own.
  migrate: "MIGRATE_",
} satisfies Record<StartCommand, string>;

const startCommands = Object.keys(partPrefixes) as StartCommand[];

/** Wraps `values` so that every name looked up in it is recorded. */
function recordingEnv(values: Record<string, string>) {
  const read = new Set<string>();
  const env = new Proxy(values, {
    get: (target, name) => {
      if (typeof name === "string") read.add(name);
      return Reflect.get(target, name) as unknown;
    },
    has: (target, name) => {
      if (typeof name === "string") read.add(name);
      return Reflect.has(target, name);
    },
    getOwnPropertyDescriptor: (target, name) => {
      if (typeof name === "string") read.add(name);
      return Reflect.getOwnPropertyDescriptor(target, name);
    },
    ownKeys: (target) => {
      for (const name of Object.keys(target)) read.add(name);
      return Reflect.ownKeys(target);
    },
  });
  return { env, read };
}

describe("loadSettings", () => {
  it("gives the Website its required settings and the spec's defaults", () => {
    expect(loadSettings("website", websiteRequired)).toEqual({
      ...websiteRequired,
      WEBSITE_TELEGRAM_CODE_MINUTES: 15,
      DISPLAY_TIME_ZONE: "Europe/Kyiv",
      APP_VERSION: "dev",
      PORT: 8080,
    });
  });

  it("gives the Video Finder its required settings and the spec's defaults", () => {
    expect(loadSettings("videoFinder", videoFinderRequired)).toEqual({
      ...videoFinderRequired,
      VIDEO_FINDER_MAX_VIDEO_LENGTH_MINUTES: 180,
      VIDEO_FINDER_UNAVAILABLE_AFTER_HOURS: 24,
      VIDEO_FINDER_UPCOMING_GIVE_UP_DAYS: 7,
      DISPLAY_TIME_ZONE: "Europe/Kyiv",
    });
  });

  it("gives the Summary Writer its required settings and the spec's defaults", () => {
    expect(loadSettings("summaryWriter", summaryWriterRequired)).toEqual({
      ...summaryWriterRequired,
      SUMMARY_WRITER_MAX_ATTEMPTS: 3,
      SUMMARY_WRITER_WAIT_BETWEEN_ATTEMPTS_MINUTES: 45,
      SUMMARY_WRITER_STUCK_PROCESSING_MINUTES: 15,
      SUMMARY_WRITER_ATTEMPT_TIMEOUT_MINUTES: 10,
      SUMMARY_WRITER_RUN_BUDGET_MINUTES: 45,
      DISPLAY_TIME_ZONE: "Europe/Kyiv",
    });
  });

  it("gives the Digest Sender its required settings and the spec's defaults", () => {
    expect(loadSettings("digestSender", digestSenderRequired)).toEqual({
      ...digestSenderRequired,
      DIGEST_SENDER_MAX_VIDEOS_PER_DIGEST: 20,
      DISPLAY_TIME_ZONE: "Europe/Kyiv",
    });
  });

  it("gives the migrate command only the database URL", () => {
    expect(loadSettings("migrate", websiteRequired)).toEqual({
      DATABASE_URL: websiteRequired.DATABASE_URL,
    });
  });

  it("reports every missing or invalid setting at once, by name", () => {
    expect(() =>
      loadSettings("summaryWriter", {
        SUMMARY_WRITER_MAX_ATTEMPTS: "three",
        DISPLAY_TIME_ZONE: "Mars/Olympus_Mons",
      }),
    ).toThrow(
      [
        "Settings are missing or invalid:",
        "  DATABASE_URL is missing",
        "  GEMINI_API_KEY is missing",
        "  SUMMARY_WRITER_MAX_ATTEMPTS must be a whole number of at least 1",
        "  DISPLAY_TIME_ZONE must be a time zone name such as Europe/Kyiv",
      ].join("\n"),
    );
  });

  it("uses a set value instead of the default", () => {
    expect(
      loadSettings("digestSender", {
        ...digestSenderRequired,
        DIGEST_SENDER_MAX_VIDEOS_PER_DIGEST: "5",
        DISPLAY_TIME_ZONE: "Europe/Lisbon",
      }),
    ).toMatchObject({
      DIGEST_SENDER_MAX_VIDEOS_PER_DIGEST: 5,
      DISPLAY_TIME_ZONE: "Europe/Lisbon",
    });
  });

  it.each(["0", "-5", "1.5", "ten", " 10", "1e3"])(
    "rejects %j where a whole number is expected",
    (value) => {
      expect(() =>
        loadSettings("website", {
          ...websiteRequired,
          WEBSITE_TELEGRAM_CODE_MINUTES: value,
        }),
      ).toThrow(
        "WEBSITE_TELEGRAM_CODE_MINUTES must be a whole number of at least 1",
      );
    },
  );

  it("requires a Postgres URL for DATABASE_URL and an email address for ADMIN_EMAIL", () => {
    expect(() =>
      loadSettings("website", {
        ...websiteRequired,
        DATABASE_URL: "mysql://app:secret@localhost:3306/app",
        ADMIN_EMAIL: "admin.example.com",
      }),
    ).toThrow(
      [
        "  DATABASE_URL must be a postgres:// or postgresql:// URL",
        "  ADMIN_EMAIL must be an email address",
      ].join("\n"),
    );
  });

  it("never prints a value, even an invalid one", () => {
    const invalid = {
      DATABASE_URL: "mysql://app:leaked-password@localhost/app",
      ADMIN_EMAIL: "leaked-admin-address",
      WEBSITE_TELEGRAM_CODE_MINUTES: "leaked-minutes",
      DISPLAY_TIME_ZONE: "Leaked/Zone",
    };

    let error: unknown;
    try {
      loadSettings("website", { ...websiteRequired, ...invalid });
    } catch (caught) {
      error = caught;
    }

    // What Node prints when a start command lets the error escape.
    const printed = inspect(error);
    expect(printed).toContain("DATABASE_URL");
    for (const value of [
      ...Object.values(invalid),
      ...Object.values(websiteRequired),
    ]) {
      expect(printed).not.toContain(value);
    }
  });

  it("requires the stuck time to be longer than the Attempt time limit, reported with other problems", () => {
    expect(() =>
      loadSettings("summaryWriter", {
        DATABASE_URL: websiteRequired.DATABASE_URL,
        SUMMARY_WRITER_STUCK_PROCESSING_MINUTES: "10",
        SUMMARY_WRITER_ATTEMPT_TIMEOUT_MINUTES: "10",
      }),
    ).toThrow(
      [
        "  GEMINI_API_KEY is missing",
        "  SUMMARY_WRITER_STUCK_PROCESSING_MINUTES must be greater than SUMMARY_WRITER_ATTEMPT_TIMEOUT_MINUTES",
      ].join("\n"),
    );
  });

  it("treats an empty value as not set", () => {
    expect(() =>
      loadSettings("summaryWriter", {
        ...summaryWriterRequired,
        DATABASE_URL: "",
        SUMMARY_WRITER_MAX_ATTEMPTS: "",
      }),
    ).toThrow(/:\n {2}DATABASE_URL is missing$/);

    expect(
      loadSettings("summaryWriter", {
        ...summaryWriterRequired,
        SUMMARY_WRITER_MAX_ATTEMPTS: "",
      }),
    ).toMatchObject({ SUMMARY_WRITER_MAX_ATTEMPTS: 3 });
  });

  it.each(startCommands)("%s reads no other part's settings", (command) => {
    const otherPrefixes = Object.values(partPrefixes).filter(
      (prefix) => prefix !== partPrefixes[command],
    );
    // Every part's tunable settings are present, so reading one would show.
    const { env, read } = recordingEnv({
      ...everyRequired,
      VIDEO_FINDER_MAX_VIDEO_LENGTH_MINUTES: "180",
      SUMMARY_WRITER_MAX_ATTEMPTS: "3",
      DIGEST_SENDER_MAX_VIDEOS_PER_DIGEST: "20",
      WEBSITE_TELEGRAM_CODE_MINUTES: "15",
    });

    loadSettings(command, env);

    expect(read).toContain("DATABASE_URL");
    expect(
      [...read].filter((name) =>
        otherPrefixes.some((prefix) => name.startsWith(prefix)),
      ),
    ).toEqual([]);
  });
});

describe(".env.example", () => {
  const listed = parseEnvExample(
    readFileSync(new URL("../.env.example", import.meta.url), "utf8"),
  );

  it("lists every setting a start command reads, each with a one-line explanation", () => {
    const readByAnyCommand = new Set<string>();
    for (const command of startCommands) {
      const { env, read } = recordingEnv(everyRequired);
      loadSettings(command, env);
      for (const name of read) readByAnyCommand.add(name);
    }

    expect(
      [...readByAnyCommand].filter((name) => !listed.get(name)?.explanation),
    ).toEqual([]);
  });

  it("leaves only the credentials blank, so every other setting shows its default", () => {
    expect(
      [...listed]
        .filter(([, { value }]) => value === "")
        .map(([name]) => name)
        .sort(),
    ).toEqual(Object.keys(everyRequired).sort());
  });

  it.each(startCommands)("shows the defaults %s uses", (command) => {
    const listedValues = Object.fromEntries(
      [...listed].map(([name, { value }]) => [name, value]),
    );

    expect(
      loadSettings(command, { ...listedValues, ...everyRequired }),
    ).toEqual(loadSettings(command, everyRequired));
  });
});

/** Reads `NAME=value` lines, each explained by the comment line right above it. */
function parseEnvExample(text: string) {
  const settings = new Map<string, { value: string; explanation: string }>();
  let comment = "";
  for (const line of text.split("\n")) {
    const [, name, value] = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line) ?? [];
    if (name !== undefined && value !== undefined) {
      settings.set(name, { value, explanation: comment });
      comment = "";
    } else {
      comment = line.startsWith("#") ? line.slice(1).trim() : "";
    }
  }
  return settings;
}
