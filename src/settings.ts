import { z } from "zod";

const missing = "is missing";

const required = z.string({ error: missing });

const databaseUrl = required.refine(
  isPostgresUrl,
  "must be a postgres:// or postgresql:// URL",
);

const email = z.email({
  error: (issue) =>
    issue.input === undefined ? missing : "must be an email address",
});

const displayTimeZone = z
  .string()
  .refine(isTimeZone, "must be a time zone name such as Europe/Kyiv")
  .default("Europe/Kyiv");

const positiveWholeNumber = (defaultValue: number) =>
  z
    .string()
    .refine(isPositiveWholeNumber, "must be a whole number of at least 1")
    .transform(Number)
    .default(defaultValue);

const schemas = {
  website: z.object({
    DATABASE_URL: databaseUrl,
    GOOGLE_CLIENT_ID: required,
    GOOGLE_CLIENT_SECRET: required,
    SESSION_SECRET: required,
    TELEGRAM_BOT_TOKEN: required,
    TELEGRAM_WEBHOOK_SECRET: required,
    YOUTUBE_API_KEY: required,
    ADMIN_EMAIL: email,
    WEBSITE_TELEGRAM_CODE_MINUTES: positiveWholeNumber(15),
    DISPLAY_TIME_ZONE: displayTimeZone,
    // Set by the image build and by Cloud Run, not by people.
    APP_VERSION: z.string().default("dev"),
    PORT: positiveWholeNumber(8080),
  }),
  videoFinder: z.object({
    DATABASE_URL: databaseUrl,
    YOUTUBE_API_KEY: required,
    VIDEO_FINDER_MAX_VIDEO_LENGTH_MINUTES: positiveWholeNumber(180),
    VIDEO_FINDER_UNAVAILABLE_AFTER_HOURS: positiveWholeNumber(24),
    VIDEO_FINDER_UPCOMING_GIVE_UP_DAYS: positiveWholeNumber(7),
    DISPLAY_TIME_ZONE: displayTimeZone,
  }),
  summaryWriter: z
    .object({
      DATABASE_URL: databaseUrl,
      GEMINI_API_KEY: required,
      SUMMARY_WRITER_MAX_ATTEMPTS: positiveWholeNumber(3),
      SUMMARY_WRITER_WAIT_BETWEEN_ATTEMPTS_MINUTES: positiveWholeNumber(45),
      SUMMARY_WRITER_STUCK_PROCESSING_MINUTES: positiveWholeNumber(15),
      SUMMARY_WRITER_ATTEMPT_TIMEOUT_MINUTES: positiveWholeNumber(10),
      SUMMARY_WRITER_RUN_BUDGET_MINUTES: positiveWholeNumber(45),
      DISPLAY_TIME_ZONE: displayTimeZone,
    })
    // Otherwise a Video still inside its Attempt could be freed as stuck and
    // claimed a second time.
    .refine(
      (s) =>
        s.SUMMARY_WRITER_STUCK_PROCESSING_MINUTES >
        s.SUMMARY_WRITER_ATTEMPT_TIMEOUT_MINUTES,
      {
        path: ["SUMMARY_WRITER_STUCK_PROCESSING_MINUTES"],
        error: "must be greater than SUMMARY_WRITER_ATTEMPT_TIMEOUT_MINUTES",
        when: (payload) =>
          haveNoIssues(payload, [
            "SUMMARY_WRITER_STUCK_PROCESSING_MINUTES",
            "SUMMARY_WRITER_ATTEMPT_TIMEOUT_MINUTES",
          ]),
      },
    ),
  digestSender: z.object({
    DATABASE_URL: databaseUrl,
    TELEGRAM_BOT_TOKEN: required,
    DIGEST_SENDER_MAX_VIDEOS_PER_DIGEST: positiveWholeNumber(20),
    DISPLAY_TIME_ZONE: displayTimeZone,
  }),
  // Applies migrations before a deploy and in the CI smoke test.
  migrate: z.object({
    DATABASE_URL: databaseUrl,
  }),
};

export type StartCommand = keyof typeof schemas;
export type Settings<C extends StartCommand> = z.output<(typeof schemas)[C]>;

/** Lists every missing or invalid setting by name; never includes a value. */
export class SettingsError extends Error {
  constructor(problems: readonly string[]) {
    super(
      [
        "Settings are missing or invalid:",
        ...problems.map((p) => `  ${p}`),
      ].join("\n"),
    );
    this.name = "SettingsError";
  }
}

export function loadSettings<C extends StartCommand>(
  command: C,
  env: Readonly<Record<string, string | undefined>>,
): Settings<C> {
  const schema = schemas[command];
  // Reads only this command's own settings. An empty value counts as not set.
  const values = Object.fromEntries(
    Object.keys(schema.shape).map((name) => [name, env[name] || undefined]),
  );
  const result = schema.safeParse(values);
  if (!result.success) {
    throw new SettingsError(
      result.error.issues.map(
        (issue) => `${issue.path.join(".")} ${issue.message}`,
      ),
    );
  }
  return result.data as Settings<C>;
}

/**
 * For start commands: on missing or invalid settings, prints the problems
 * (names only) without a stack trace and exits with status 1.
 */
export function loadSettingsOrExit<C extends StartCommand>(
  command: C,
  env: Readonly<Record<string, string | undefined>>,
): Settings<C> {
  try {
    return loadSettings(command, env);
  } catch (error) {
    if (!(error instanceof SettingsError)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}

/** Lets a check across settings run while other, unrelated settings are invalid. */
function haveNoIssues(
  payload: z.core.ParsePayload,
  names: readonly string[],
): boolean {
  return !payload.issues.some((issue) =>
    names.includes(String(issue.path?.[0])),
  );
}

function isPositiveWholeNumber(value: string): boolean {
  return (
    /^[0-9]+$/.test(value) &&
    Number.isSafeInteger(Number(value)) &&
    Number(value) >= 1
  );
}

function isPostgresUrl(value: string): boolean {
  return (
    URL.canParse(value) &&
    ["postgres:", "postgresql:"].includes(new URL(value).protocol)
  );
}

function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
