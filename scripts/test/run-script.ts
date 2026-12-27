import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

export interface ScriptResult {
  exitCode: number;
  /** stdout and stderr together, as a workflow log shows them. */
  output: string;
  /** stdout alone, for a script that prints its answer there. */
  stdout: string;
}

/**
 * Runs `scripts/<name>` as the workflows do, by its path, so a script that
 * isn't executable fails here too. Resolves once it exits, however it exits.
 * Rejects if it can't start, so that never passes for a failing script.
 */
export function runScript(
  name: string,
  args: readonly string[],
  options: { cwd?: string; env?: Record<string, string>; input?: string } = {},
): Promise<ScriptResult> {
  const path = fileURLToPath(new URL(`../${name}`, import.meta.url));
  return new Promise((resolve, reject) => {
    const child = execFile(
      path,
      args,
      {
        cwd: options.cwd,
        // On top of this process's own, so the script still finds docker and git.
        env: { ...process.env, ...options.env },
        timeout: 30_000,
      },
      (error, stdout, stderr) => {
        // A script that ran has a numeric exit code; anything else (a string
        // such as ENOENT, or a kill by the timeout) means it didn't finish.
        const exitCode = error ? error.code : 0;
        if (typeof exitCode !== "number") {
          reject(error ?? new Error(`${name} didn't finish`));
          return;
        }
        resolve({ exitCode, output: stdout + stderr, stdout });
      },
    );
    child.stdin?.end(options.input ?? "");
  });
}
