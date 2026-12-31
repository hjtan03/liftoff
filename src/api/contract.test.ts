import { describe, expect, it } from "vitest";
import { CLIENT_ERROR_LIMITS, EVENT_NAMES } from "./contract";

/** The schema as the database has it: every migration, in the order they are run. */
const MIGRATIONS = Object.entries(
  import.meta.glob<string>("/supabase/migrations/*.sql", {
    eager: true,
    query: "?raw",
    import: "default",
  }),
)
  .sort(([one], [other]) => one.localeCompare(other))
  .map(([, sql]) => sql)
  .join("\n");

describe("the contract and the database", () => {
  it("know the same events", () => {
    // The newest constraint is the one in force.
    const allowed = [...MIGRATIONS.matchAll(/check \(name in \(([^)]*)\)/g)].at(
      -1,
    );
    const names = [...(allowed?.[1] ?? "").matchAll(/'(\w+)'/g)].map(
      ([, name]) => name,
    );
    expect(names.sort()).toEqual([...EVENT_NAMES].sort());
  });
  it.each([
    ["message", "message"],
    ["stack", "stack"],
    ["route", "route"],
    ["userAgent", "user_agent"],
    ["appVersion", "app_version"],
  ] as const)("cut an error's %s to the same length", (field, column) => {
    const limit = new RegExp(
      `char_length\\(${column}\\) (?:<=|between 1 and) (\\d+)`,
    ).exec(MIGRATIONS);
    expect(Number(limit?.[1])).toBe(CLIENT_ERROR_LIMITS[field]);
  });
  it("keep every table to the API's own role", () => {
    const tables = [...MIGRATIONS.matchAll(/create table public\.(\w+)/g)].map(
      ([, table]) => table,
    );
    expect(tables).toEqual(["players", "guesses", "events", "client_errors"]);
    for (const table of tables) {
      expect(MIGRATIONS).toMatch(
        new RegExp(
          `alter table public\\.${table}\\s+enable row level security`,
        ),
      );
      expect(MIGRATIONS).toMatch(
        new RegExp(`revoke all on [^;]*public\\.${table}[^;]* from anon`),
      );
    }
    expect(MIGRATIONS).not.toMatch(/create policy/i);
  });
});
