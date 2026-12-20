/**
 * Statement patterns that change or remove what running code relies on,
 * which ADR 0005 rules out: drops, renames, emptying a table or deleting its
 * rows, changing a column's type (`ALTER [COLUMN] name [SET DATA] TYPE`), and
 * making a column required that old code doesn't fill (`ADD COLUMN … NOT NULL`
 * without a `DEFAULT`, or `SET NOT NULL`).
 */
const nonAdditive = [
  /\bDROP\b/i,
  /\bRENAME\b/i,
  /\bTRUNCATE\b/i,
  /^DELETE\b/i,
  /\bALTER\s+(?:COLUMN\s+)?\S+\s+(?:SET\s+DATA\s+)?TYPE\b/i,
  /\bADD\s+COLUMN\b(?!.*\bDEFAULT\b).*\bNOT\s+NULL\b/i,
  /\bSET\s+NOT\s+NULL\b/i,
];

/**
 * The statements in a migration that do more than add, each with its
 * whitespace collapsed. Comments are ignored. A guard, not a SQL parser: when
 * unsure it names the statement. The removal ADR 0005 allows in a later
 * release, once no running version uses the old shape, will be flagged too:
 * the migrations test has no exceptions yet, so the first such removal adds a
 * way to allow it, reviewed in its PR.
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
