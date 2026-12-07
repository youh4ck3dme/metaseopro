import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Agency-plan service-role privilege migration", () => {
  const migration = readFileSync(
    join(process.cwd(), "drizzle", "migrations", "0005_revoke_service_role_agency_plan.sql"),
    "utf8",
  );
  const journal = JSON.parse(
    readFileSync(join(process.cwd(), "drizzle", "migrations", "meta", "_journal.json"), "utf8"),
  ) as { entries: Array<{ idx: number; tag: string }> };

  it("is recorded once as the next append-only Drizzle migration", () => {
    expect(
      journal.entries.filter(
        (entry) => entry.idx === 5 && entry.tag === "0005_revoke_service_role_agency_plan",
      ),
    ).toHaveLength(1);
  });

  it("revokes only service_role EXECUTE and leaves authenticated access untouched", () => {
    expect(migration).toMatch(
      /REVOKE\s+EXECUTE\s+ON\s+FUNCTION\s+public\.has_agency_plan\(uuid\)\s+FROM\s+service_role/i,
    );
    expect(migration).not.toMatch(/GRANT\s+EXECUTE/i);
    expect(migration).not.toMatch(/FROM\s+PUBLIC\s*,\s*anon/i);
    expect(migration).toMatch(/to_regprocedure\('public\.has_agency_plan\(uuid\)'\)/i);
  });
});
