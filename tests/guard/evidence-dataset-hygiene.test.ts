// Whole-dataset hygiene for public/data/evidence.json. Runs in CI on every PR as the
// unit step of "guard: evidence labels" (see .github/workflows/guard.yml).
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";

type Row = Record<string, unknown> & { id: string; owner: string };
const doc = JSON.parse(readFileSync("public/data/evidence.json", "utf8")) as { items: Row[] };

const TEAMS = new Set(["Public", "Loans", "Apply", "Enroll", "Dashboard", "Login", "Compliance"]);
const EXACT = "flagged for Compliance review, not a violation";

/** Every string on a row, with its field path, so nothing on the row is skipped. */
function strings(v: unknown, path = ""): Array<[string, string]> {
  if (typeof v === "string") return [[path, v]];
  if (Array.isArray(v)) return v.flatMap((x, n) => strings(x, `${path}[${n}]`));
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => strings(x, path ? `${path}.${k}` : k));
  return [];
}
const all = doc.items.flatMap((row) => strings(row).map(([path, text]) => ({ id: row.id, path, text })));

describe("guard: evidence dataset hygiene (whole dataset)", () => {
  test("dataset is loaded", () => {
    expect(doc.items.length).toBeGreaterThan(0);
    expect(all.length).toBeGreaterThan(doc.items.length);
  });

  test("every owner is a service team, or service teams joined by ' + '", () => {
    const bad = doc.items
      .filter((row) => !row.owner.split(" + ").every((part) => TEAMS.has(part)) || row.owner.split(" + ").some((p) => p !== p.trim()))
      .map((row) => `${row.id}: ${row.owner}`);
    expect(bad).toEqual([]);
  });

  test("Compliance flags use exactly the lowercase phrase", () => {
    const banned: Array<[string, RegExp]> = [
      ["capitalised Flagged", /\bFlagged\b/],
      ["not a breach", /not a breach/i],
      ["brand-confusion risk, not a violation standing alone", /brand-confusion risk, not a violation/i],
      ["Not a violation call", /not a violation call/i],
      ["not a violation if used", /not a violation if used/i],
      ["flagged for Compliance review without ', not a violation'", /flagged for Compliance review(?!, not a violation)/i],
      ["bare Compliance review", /Compliance review(?!, not a violation)/i],
      ["flagged for review", /flagged for review/i],
      ["any other 'not a violation'", /(?<!flagged for Compliance review, )not a violation/i],
    ];
    const bad: string[] = [];
    for (const { id, path, text } of all) {
      for (const [name, re] of banned) if (re.test(text)) bad.push(`${id}.${path}: ${name}`);
    }
    expect(bad).toEqual([]);
  });

  test("rows that mention Compliance as a review flag carry the exact phrase", () => {
    // A row whose text flags something for Compliance must contain the exact phrase somewhere on that row.
    const bad: string[] = [];
    for (const row of doc.items) {
      const text = strings(row).filter(([p]) => p !== "owner").map(([, t]) => t).join("\n");
      if (/(flagged for|for) Compliance review/i.test(text) && !text.includes(EXACT)) bad.push(row.id);
    }
    expect(bad).toEqual([]);
  });

  test("no PM token, agent names, people's names or box paths", () => {
    const banned: Array<[string, RegExp]> = [
      ["PM", /\bPM\b/],
      ["Grood", /grood/i],
      ["Satenik", /satenik/i],
      ["Alea Hunt", /alea hunt/i],
      ["Dori Johnson", /dori johnson/i],
      ["box path", /\/workspace\/|\/home\/box\//],
    ];
    const bad: string[] = [];
    for (const { id, path, text } of all) {
      for (const [name, re] of banned) if (re.test(text)) bad.push(`${id}.${path}: ${name}`);
    }
    expect(bad).toEqual([]);
  });
});
