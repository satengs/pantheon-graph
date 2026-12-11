// Every Evidence row's "On graph" line must name where the row actually sits.
// Hub rows (match.nodes hub:<brand>:<product>, e.g. the Apply hub) used to read "site-wide → brand node".
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { normalizeEvidenceDoc, type EvidenceDoc, type EvidenceItem } from "@/lib/graph/evidence";
import { onGraphLabel } from "@/lib/graph/evidence-placement";

const doc = normalizeEvidenceDoc(JSON.parse(readFileSync("public/data/evidence.json", "utf8"))) as EvidenceDoc;

function expected(i: EvidenceItem): string {
  const nodes = i.match.nodes ?? [];
  if (i.match.kind === "page") return i.match.drawn ? "page node (and its hub + brand roll-ups)" : "crawl page outside the product hubs → brand roll-up";
  if (i.match.kind !== "site-wide") return "unmapped";
  if (i.flags?.gap) return "content gap";
  if (i.flags?.cluster) return "cluster issue → brand node (pages stay capped)";
  const brands = nodes.filter((n) => n.startsWith("brand:"));
  if (brands.length > 1 || /shared across/i.test(i.scope ?? "") || /shared across/i.test(i.match.reason ?? "")) return "Shared across";
  if (nodes.some((n) => /^hub:[^:]+:[^:]+$/.test(n))) return "hub";
  return "site-wide → brand node";
}

describe("guard: On graph line matches placement", () => {
  test("every row's On graph line names its actual placement", () => {
    const bad: string[] = [];
    for (const i of doc.items) {
      const want = expected(i);
      const got = onGraphLabel(i);
      const ok = want === "hub" ? /→ .*hub/.test(got) && !/brand node/.test(got) : want === "unmapped" ? got.startsWith("unmapped") : want === "content gap" ? got.startsWith("content gap") : want === "Shared across" ? got.startsWith("Shared across") : got === want;
      if (!ok) bad.push(`${i.id}: ${JSON.stringify(i.match.nodes)} → "${got}" (expected ${want})`);
    }
    expect(bad).toEqual([]);
  });

  test("Apply hub rows, including E210 and E212, read as the Apply hub", () => {
    const hubRows = doc.items.filter((i) => (i.match.nodes ?? []).includes("hub:fdr:apply"));
    expect(hubRows.length).toBe(13);
    for (const id of ["E210", "E212"]) expect(hubRows.map((i) => i.id)).toContain(id);
    for (const i of hubRows) expect(onGraphLabel(i)).toBe("site-wide → Apply hub (and the FDR brand roll-up)");
  });

  test("single-brand site-wide rows still read brand node", () => {
    const i = doc.items.find((x) => x.id === "E211")!;
    expect(onGraphLabel(i)).toBe("site-wide → brand node");
  });
});
