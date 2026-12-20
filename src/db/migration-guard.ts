/**
 * Statement patterns that change or remove what running code relies on,
 * which ADR 0005 rules out: drops, renames, emptying a table, and changing a
 * column's type (`ALTER [COLUMN] name [SET DATA] TYPE`).
 */
const nonAdditive = [
  /\bDROP\b/i,
  /\bRENAME\b/i,
  /\bTRUNCATE\b/i,
  /\bALTER\s+(?:COLUMN\s+)?\S+\s+(?:SET\s+DATA\s+)?TYPE\b/i,
];

/**
 * The statements in a migration that do more than add, each with its
 * whitespace collapsed. Comments are ignored. A guard, not a SQL parser: when
 * unsure it names the statement, and a human decides.
 */
export function findNonAdditiveStatements(sql: string): string[] {
  return sql
    .replace(/--.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(";")
    .map((statement) => statement.replace(/\s+/g, " ").trim())
    .filter((statement) =>
      nonAdditive.some((pattern) => pattern.test(statement)),
    );
}
