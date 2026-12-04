// Confirmed Pantheon totals stay C8 H10 M3 L0 and the to-verify / unverified
// counts are family-wide, independent of the source filter, so graph, Issues
// and Gate can share one helper and stay in agreement.
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { familyRules } from "./_canvas";
import { severityTotals } from "@/lib/studio/issue-source";
import { evidenceQueue, evidenceMatchesQuery, evidenceMatchesSource, filterEvBySource, isNewInLatestBrief } from "@/lib/graph/evidence-filter";
import { brandPlacementNote, brandTagCaption, buildEvidenceIndex, normalizeEvidenceDoc, type EvidenceDoc, type EvidenceItem, type SourceFilter } from "@/lib/graph/evidence";
import { evidenceLabel } from "@/lib/graph/evidence-label";

const doc = normalizeEvidenceDoc(JSON.parse(readFileSync("public/data/evidence.json", "utf8"))) as EvidenceDoc;

describe("guard: evidence source totals", () => {
  const totals = severityTotals(familyRules());
  const queue = evidenceQueue(doc.items);

  test("confirmed Pantheon totals stay C8 H10 M3 L0", () => {
    expect([totals.critical, totals.high, totals.medium, totals.low]).toEqual([8, 10, 3, 0]);
  });

  // Data change pending sign-off (Evidence Brief 2026-12-04 + Funnel Fix Dec 3 pack):
  // E183 and E190 left to-verify (Funnel-confirmed). New to-verify row is E197;
  // E163, E175 and MS03 stay to-verify. Unverified: E146 and E194 (click landing).
  test("to-verify and unverified are the Dec 4 set plus leftover Nov 27 to-verify and Googlebot", () => {
    expect(queue.toVerify).toBe(4);
    expect(queue.unverified).toBe(2);
    expect(doc.items.filter((i) => i.verification === "to_verify").map((i) => i.id).sort()).toEqual(["E163", "E175", "E197", "MS03"]);
    expect(doc.items.filter((i) => i.verification === "unverified").map((i) => i.id).sort()).toEqual(["E146", "E194"]);
  });

  test("the credit-card-statistics gap sits on three brand nodes but counts once at the parent", () => {
    const idx = buildEvidenceIndex(doc);
    const gap = doc.items.find((i) => i.id === "MS04")!;
    expect(gap.flags?.gap).toBe(true);
    expect(gap.scope).toBe("gap, no page");
    expect(gap.urls).toEqual([]);
    expect(gap.verification).toBe("confirmed");
    expect(gap.severity).toBe("medium");
    expect(gap.title).toMatch(/no dedicated statistics URL in any sitemap/i);
    expect(idx.forBrand("fdr")?.items.some((i) => i.id === "MS04")).toBe(true);
    expect(idx.forBrand("achieve")?.items.some((i) => i.id === "MS04")).toBe(true);
    expect(idx.forBrand("bills")?.items.some((i) => i.id === "MS04")).toBe(true);
    expect(idx.forAll()?.items.filter((i) => i.id === "MS04")).toHaveLength(1);
  });

  test("queue counts are unchanged under every source filter (headers stay stable)", () => {
    const filters: SourceFilter[] = ["both", "pantheon", "evidence-brief", "funnel-fix", "scout"];
    for (const f of filters) {
      expect(evidenceQueue(doc.items), f).toEqual(queue);
      expect(severityTotals(familyRules()), f).toEqual(totals);
    }
  });

  test("Funnel Fix filter shows confirmation-stamped rows, not new Funnel-only imports", () => {
    const rows = doc.items.filter((i) => evidenceMatchesSource(i, "funnel-fix"));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((i) => (i.confirmations ?? []).includes("funnel-fix"))).toBe(true);
    expect(rows.some((i) => i.id.startsWith("WR-FF"))).toBe(false);
  });

  test("Scout filter includes the five Market Scout rows", () => {
    const roll = filterEvBySource({ worst: "unrated", count: doc.items.length, pages: 0, items: doc.items as EvidenceItem[] }, "scout");
    expect(roll?.items.map((i) => i.id).sort()).toEqual(["MS01", "MS02", "MS03", "MS04", "MS05"]);
  });

  test("parent and brand evidence labels after the Dec 4 brief (data change pending sign-off)", () => {
    const idx = buildEvidenceIndex(doc);
    expect(evidenceLabel(idx.forAll()?.items)?.full).toBe("Evidence 179 · 13 critical");
    expect(evidenceLabel(idx.forBrand("fdr")?.items)?.full).toBe("Evidence 130 · 8 critical");
    expect(evidenceLabel(idx.forBrand("achieve")?.items)?.full).toBe("Evidence 49 · 4 critical");
    expect(evidenceLabel(idx.forBrand("bills")?.items)?.full).toBe("Evidence 8 · 1 critical");
    expect(evidenceLabel(idx.forHub("fdr", "apply")?.items)?.full).toBe("Evidence 11 · 1 critical");
  });

  test("every unmapped row has a visible reason (none expected after Apply remap)", () => {
    const unmapped = doc.items.filter((i) => i.match.kind === "unmapped");
    expect(unmapped.length).toBe(0);
    for (const i of unmapped) {
      expect(i.match.reason && i.match.reason.length > 0, i.id).toBeTruthy();
    }
  });

  test("FDR Apply hub carries the eleven apply.freedomdebtrelief.com rows, including E70 and E190", () => {
    const idx = buildEvidenceIndex(doc);
    const ids = ["E59", "E70", "E74", "E79", "E88", "E98", "E99", "E111", "E115", "E131", "E190"];
    for (const id of ids) {
      const row = doc.items.find((i) => i.id === id)!;
      expect(row.brand).toBe("fdr");
      expect(row.owner).toBe(id === "E70" ? "Apply + Compliance" : "Apply");
      expect(row.match.kind).toBe("site-wide");
      expect(row.match.nodes).toEqual(["hub:fdr:apply"]);
    }
    const hub = idx.forHub("fdr", "apply");
    expect(ids.every((id) => hub?.items.some((i) => i.id === id))).toBe(true);
    expect(idx.forBrand("fdr")?.items.some((i) => i.id === "E70")).toBe(true);
    expect(hub?.items.some((i) => i.id === "E70" && i.severity === "critical")).toBe(true);
  });

  test("E133 sits on the FDR brand, not Achieve, and stays Funnel-confirmed High", () => {
    const row = doc.items.find((i) => i.id === "E133")!;
    expect(row.brand).toBe("fdr");
    expect(row.match.kind).toBe("site-wide");
    expect(row.match.nodes).toEqual(["brand:fdr"]);
    expect(row.severity).toBe("high");
    expect(row.verification).toBe("confirmed");
    expect(row.severityBasis).toMatch(/Evidence Brief Nov 20 rated P0; Funnel Fix confirmed High/);
    const idx = buildEvidenceIndex(doc);
    expect(idx.forBrand("fdr")?.items.some((i) => i.id === "E133")).toBe(true);
    expect(idx.forBrand("achieve")?.items.some((i) => i.id === "E133")).toBe(false);
  });

  test("Funnel-confirmed rows take Funnel impact; to-verify and unverified stay Unrated", () => {
    const confirmed = doc.items.filter((i) => (i.confirmations ?? []).includes("funnel-fix"));
    expect(confirmed.length).toBe(32);
    const nov26Unrated = new Set(["E170", "E176", "E180", "E181", "E185"]);
    const dec3Unrated = new Set(["E183", "E190", "E195", "E198", "E201"]);
    for (const i of confirmed) {
      expect(i.verification).toBe("confirmed");
      // E133 keeps Funnel High; the brief P0 is a note on severityBasis, not a severity upgrade.
      if (i.id === "E133") {
        expect(i.severity).toBe("high");
        expect(i.severityBasis).toMatch(/Evidence Brief Nov 20 rated P0; Funnel Fix confirmed High/);
        continue;
      }
      // Funnel Fix 26 Nov confirmed these rows but gave no impact, so they stay Unrated.
      if (nov26Unrated.has(i.id)) {
        expect(i.severity).toBe("unrated");
        expect(i.verificationNote).toMatch(/Funnel Fix 2026-11-26/);
        continue;
      }
      // Funnel Fix 3 Dec confirmed these rows but gave no impact, so they stay Unrated.
      if (dec3Unrated.has(i.id)) {
        expect(i.severity).toBe("unrated");
        expect(i.verificationNote).toMatch(/Funnel Fix 2026-12-03/);
        continue;
      }
      expect(i.severity).not.toBe("unrated");
      expect(i.severityBasis).toMatch(/Funnel Fix 2026-11-1[29]/);
    }
    expect(doc.items.filter((i) => i.verification === "to_verify").every((i) => i.severity === "unrated")).toBe(true);
    const bot = doc.items.find((i) => i.id === "E146")!;
    expect(bot.verification).toBe("unverified");
    expect(bot.severity).toBe("unrated");
    expect(bot.match.nodes).toEqual(["brand:fdr", "brand:achieve", "brand:bills"]);
    expect(bot.scope).toMatch(/Shared across FDR, Achieve and Bills; counted once at the parent/);
  });

  test("E135 names two separate live Meta ads, two hero versions, and stays Funnel High", () => {
    const row = doc.items.find((i) => i.id === "E135")!;
    expect(row.severity).toBe("high");
    expect(row.verification).toBe("confirmed");
    expect(row.statusText).toBe("CONFIRMED · two hero versions on repeated requests, Dec 4");
    expect(row.why).toMatch(/two separate live Meta ads, 1457628736343949 and 1475846561179857/);
    expect(row.why).toMatch(/two hero versions on repeated requests/);
    expect(row.why).toMatch(/home-equity-loan shows 5\.75% every time/);
    expect(row.why).not.toMatch(/same creative/i);
    expect(JSON.stringify(row)).not.toMatch(/contradicted/i);
    expect(row.urls).toContain("https://www.achieve.com/home-equity-loan");
  });

  test("PR-touched generic owners were remapped to service teams", () => {
    const want: Record<string, string> = {
      E21: "Apply",
      E123: "Public",
      E140: "Public",
      MS01: "Public",
      MS05: "Public",
    };
    for (const [id, owner] of Object.entries(want)) {
      expect(doc.items.find((i) => i.id === id)?.owner, id).toBe(owner);
    }
  });

  test("brand tags reconcile to the parent total: 130+49+8=187 placements, 179 unique", () => {
    const idx = buildEvidenceIndex(doc);
    const parent = idx.forAll()!.items;
    const fdr = idx.forBrand("fdr")!.items;
    const achieve = idx.forBrand("achieve")!.items;
    const bills = idx.forBrand("bills")!.items;
    const apply = idx.forHub("fdr", "apply")!.items;
    expect(parent).toHaveLength(179);
    expect(fdr).toHaveLength(130);
    expect(achieve).toHaveLength(49);
    expect(bills).toHaveLength(8);
    expect(fdr.length + achieve.length + bills.length).toBe(187);
    // Extra placements (187-179=8) come from six multi-brand rows (five prior plus E198).
    const brandOf = (b: string) => new Set((idx.forBrand(b)?.items ?? []).map((i) => i.id));
    const sets = { fdr: brandOf("fdr"), achieve: brandOf("achieve"), bills: brandOf("bills") };
    const multi = parent.filter((i) => ["fdr", "achieve", "bills"].filter((b) => sets[b as "fdr"].has(i.id)).length > 1);
    expect(multi.map((i) => i.id).sort()).toEqual(["E146", "E198", "E66", "E77", "E85", "MS04"]);
    const extra = multi.reduce((n, i) => n + (["fdr", "achieve", "bills"].filter((b) => sets[b as "fdr"].has(i.id)).length - 1), 0);
    expect(extra).toBe(8);
    expect(179 + extra).toBe(187);
    // Apply hub 11 is a subset of FDR 130, not an extra 11.
    expect(apply).toHaveLength(11);
    expect(apply.every((i) => sets.fdr.has(i.id))).toBe(true);
    expect(brandPlacementNote(idx)).toBe(
      "FDR 130 + Achieve 49 + Bills 8 = 187 placements. Rows spanning brands count once in the total of 179. Apply hub 11 is inside FDR, not added on top.",
    );
    expect(brandTagCaption("bills", "Evidence 8 · 1 critical")).toBe("Bills · Evidence 8 · 1 critical");
  });

  test("search for E175 is case-insensitive and NEW is only the latest-brief first-seen rows", () => {
    const hit = doc.items.filter((i) => evidenceMatchesQuery(i, "e175"));
    expect(hit.map((i) => i.id)).toEqual(["E175"]);
    expect(doc.items.filter((i) => evidenceMatchesQuery(i, "E175")).map((i) => i.id)).toEqual(["E175"]);
    const newest = ["E194", "E195", "E197", "E198", "E201"];
    expect(doc.items.filter((i) => isNewInLatestBrief(i, doc.asOf)).map((i) => i.id).sort()).toEqual(newest);
    expect(isNewInLatestBrief(doc.items.find((i) => i.id === "E163")!, doc.asOf)).toBe(false);
    // Nov 27 first-seen rows drop the NEW chip once asOf moves to Dec 4.
    for (const id of ["E175", "E176", "E180", "E181", "E183", "E185", "E190"]) {
      expect(isNewInLatestBrief(doc.items.find((i) => i.id === id)!, doc.asOf), id).toBe(false);
    }
  });

  test("UI strings contain no personal names or box paths", () => {
    const leak = /Satenik|Alea Hunt|\/workspace\//;
    for (const i of doc.items) {
      expect(leak.test(JSON.stringify(i)), i.id).toBe(false);
    }
  });

});
