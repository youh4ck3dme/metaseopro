import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Agency-plan authorization migration", () => {
  const migrationPath = join(
    process.cwd(),
    "drizzle",
    "migrations",
    "0004_has_agency_plan_self_only.sql",
  );
  const migration = readFileSync(migrationPath, "utf8");
  const journal = JSON.parse(
    readFileSync(join(process.cwd(), "drizzle", "migrations", "meta", "_journal.json"), "utf8"),
  ) as { entries: Array<{ idx: number; tag: string; when: number }> };

  it("is recorded in the Drizzle migration journal with the deployed migration timestamp", () => {
    expect(
      journal.entries.some(
        (entry) =>
          entry.idx === 4 &&
          entry.tag === "0004_has_agency_plan_self_only" &&
          entry.when === 1796613563862,
      ),
    ).toBe(true);
  });

  it("restricts the result to the authenticated caller's own UUID and fails closed", () => {
    expect(migration).toMatch(
      /COALESCE\s*\(\s*_user_id\s*=\s*\(SELECT\s+auth\.uid\(\)\)\s*,\s*false\s*\)/i,
    );
    expect(migration).toMatch(/SET\s+search_path\s*=\s*''/i);
    expect(migration).toMatch(/FROM\s+public\.subscriptions/i);
    expect(migration).toMatch(/pg_catalog\.now\(\)/i);
  });

  it("removes anonymous and PUBLIC execution while retaining authenticated access", () => {
    expect(migration).toMatch(
      /REVOKE\s+EXECUTE\s+ON\s+FUNCTION\s+public\.has_agency_plan\(uuid\)\s+FROM\s+PUBLIC\s*,\s*anon/i,
    );
    expect(migration).toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.has_agency_plan\(uuid\)\s+TO\s+authenticated/i,
    );
  });
});
