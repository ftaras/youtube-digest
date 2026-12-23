import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

export interface ScriptResult {
  exitCode: number;
  /** stdout and stderr together, as a workflow log shows them. */
  output: string;
}

/** Runs `scripts/<name>` with bash and resolves once it exits, however it exits. */
export function runScript(
  name: string,
  args: readonly string[],
  options: { cwd?: string } = {},
): Promise<ScriptResult> {
  const path = fileURLToPath(new URL(`../${name}`, import.meta.url));
  return new Promise((resolve) => {
    execFile(
      "bash",
      [path, ...args],
      { ...options, timeout: 30_000 },
      (error, stdout, stderr) => {
        resolve({
          exitCode: error ? Number(error.code ?? 1) : 0,
          output: stdout + stderr,
        });
      },
    );
  });
}
