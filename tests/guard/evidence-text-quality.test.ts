// Text quality for public/data/evidence.json: no repeated sentence in why / fix / firstReport,
// and no sentence that starts with a lowercase "flagged for Compliance review".
// Loaded by tests/guard/evidence-labels.test.ts so it runs in CI on every PR.
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";

type Row = { id: string; why?: string; fix?: string; firstReport?: string };
const doc = JSON.parse(readFileSync("public/data/evidence.json", "utf8")) as { items: Row[] };
const FIELDS = ["why", "fix", "firstReport"] as const;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** Split into sentences on . ! ? followed by whitespace (or end). */
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

describe("guard: evidence text quality", () => {
  test("no why, fix or firstReport repeats a sentence", () => {
    const bad: string[] = [];
    for (const row of doc.items) {
      for (const f of FIELDS) {
        const v = row[f];
        if (typeof v !== "string") continue;
        const seen = new Map<string, number>();
        for (const s of sentences(v)) {
          const k = norm(s);
          if (k.length < 12) continue; // ignore tiny fragments
          // The Compliance flag sentence is a fixed phrase that legitimately closes two different
          // notes on one row (E135 why: the Dec 4 hero note and the later Dec 4 Meta batch note).
          if (k.replace(/^this is /, "") === "flagged for compliance review, not a violation.") continue;
          seen.set(k, (seen.get(k) ?? 0) + 1);
        }
        for (const [k, n] of seen) if (n > 1) bad.push(`${row.id}.${f}: ${n}x "${k.slice(0, 90)}"`);
        // Also catch a repeated multi-sentence block that sentence splitting might miss.
        const whole = norm(v);
        for (const s of sentences(v)) {
          const k = norm(s);
          if (k.replace(/^this is /, "") === "flagged for compliance review, not a violation.") continue;
          if (k.length >= 40 && whole.indexOf(k) !== whole.lastIndexOf(k) && !bad.some((b) => b.startsWith(`${row.id}.${f}:`) && b.includes(k.slice(0, 40))))
            bad.push(`${row.id}.${f}: repeated "${k.slice(0, 90)}"`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  test("severityBasis shows no raw markdown asterisks", () => {
    const rows = JSON.parse(readFileSync("public/data/evidence.json", "utf8")).items as { id: string; severityBasis?: string }[];
    expect(rows.filter((r) => /\*\*/.test(r.severityBasis ?? "")).map((r) => r.id)).toEqual([]);
  });

  test("D5 why carries its Dec 11 paragraph once", () => {
    const d5 = doc.items.find((r) => r.id === "D5")!;
    const hits = (d5.why ?? "").split("Evidence Brief 2026-12-11: FDR /fees/ is still 404").length - 1;
    expect(hits).toBe(1);
  });

  test('no sentence starts with a lowercase "flagged for Compliance review"', () => {
    const re = /(^|[.!?]["')\]]?\s+|\n\s*)flagged for Compliance review/;
    const bad: string[] = [];
    const walk = (id: string, v: unknown, path: string) => {
      if (typeof v === "string") {
        if (re.test(v)) bad.push(`${id}.${path}: ...${v.slice(Math.max(0, v.search(re) - 30), v.search(re) + 40)}...`);
      } else if (Array.isArray(v)) v.forEach((x, n) => walk(id, x, `${path}[${n}]`));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(id, x, path ? `${path}.${k}` : k);
    };
    for (const row of doc.items) walk(row.id, row, "");
    expect(bad).toEqual([]);
  });

  test("E175, E176 and E185 fixes use the agreed wording", () => {
    const fix = (id: string) => doc.items.find((r) => r.id === id)!.fix;
    expect(fix("E175")).toBe("This is flagged for Compliance review, not a violation. Review once creative IDs are tied; the rendered start.FFN slider shows neither the $15K nor the $25,000 minimum.");
    expect(fix("E176")).toBe("Re-verify the BBB widget and fix the alt text. The FFN card is flagged for Compliance review, not a violation.");
    expect(fix("E185")).toBe("Link the badge to its award source, or remove it. Quoting either award is flagged for Compliance review, not a violation.");
  });
});
