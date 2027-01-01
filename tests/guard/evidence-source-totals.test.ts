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

  // Data change pending sign-off (Evidence Brief 2026-12-11 + Funnel Fix Dec 10 render):
  // new to-verify rows are E211, E212, E214 and E219; E210 is Funnel-confirmed. E163, E175, E197
  // and MS03 stay to-verify. Unverified: E146, E194 (click landing) and E218 (no Search Console access).
  test("to-verify and unverified are the Dec 25 set plus leftover rows and Googlebot", () => {
    expect(queue.toVerify).toBe(11);
    expect(queue.unverified).toBe(3);
    expect(doc.items.filter((i) => i.verification === "to_verify").map((i) => i.id).sort()).toEqual(["E163", "E175", "E197", "E211", "E212", "E219", "E252", "E270", "E82", "EB2701", "MS03"]);
    expect(doc.items.filter((i) => i.verification === "unverified").map((i) => i.id).sort()).toEqual(["E146", "E194", "E218"]);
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

  test("parent and brand evidence labels after the Dec 25 brief (data change pending sign-off)", () => {
    const idx = buildEvidenceIndex(doc);
    expect(evidenceLabel(idx.forAll()?.items)?.full).toBe("Evidence 192 · 13 critical");
    expect(evidenceLabel(idx.forBrand("fdr")?.items)?.full).toBe("Evidence 140 · 8 critical");
    expect(evidenceLabel(idx.forBrand("achieve")?.items)?.full).toBe("Evidence 54 · 4 critical");
    expect(evidenceLabel(idx.forBrand("bills")?.items)?.full).toBe("Evidence 9 · 1 critical");
    expect(evidenceLabel(idx.forHub("fdr", "apply")?.items)?.full).toBe("Evidence 14 · 1 critical");
  });

  test("every unmapped row has a visible reason (none expected after Apply remap)", () => {
    const unmapped = doc.items.filter((i) => i.match.kind === "unmapped");
    expect(unmapped.length).toBe(0);
    for (const i of unmapped) {
      expect(i.match.reason && i.match.reason.length > 0, i.id).toBeTruthy();
    }
  });

  test("FDR Apply hub carries the apply.freedomdebtrelief.com rows, including E70, E190, E210 and E212", () => {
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
    expect(confirmed.length).toBe(33);
    const nov26Unrated = new Set(["E170", "E176", "E180", "E181", "E185"]);
    const dec3Unrated = new Set(["E183", "E190", "E195", "E198", "E201"]);
    const dec10Unrated = new Set(["E210"]);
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
      if (dec10Unrated.has(i.id)) {
        expect(i.severity).toBe("unrated");
        expect(i.verificationNote).toMatch(/Funnel Fix 2026-12-10/);
        continue;
      }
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
    expect(row.statusText).toBe("STILL OPEN · week 3 post-Fed rate gap; Meta rate ads gone from Ad Library, not called closed");
    expect(row.why).toMatch(/two separate live Meta ads, 1457628736343949 and 1475846561179857/);
    expect(row.why).toMatch(/two hero versions on repeated requests/);
    expect(row.why).toMatch(/on-site rate conflict is closed/);
    expect(row.why).toMatch(/Google CR10681740972624183297/);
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

  test("brand tags reconcile to the parent total: 140+54+9=203 placements, 192 unique", () => {
    const idx = buildEvidenceIndex(doc);
    const parent = idx.forAll()!.items;
    const fdr = idx.forBrand("fdr")!.items;
    const achieve = idx.forBrand("achieve")!.items;
    const bills = idx.forBrand("bills")!.items;
    const apply = idx.forHub("fdr", "apply")!.items;
    expect(parent).toHaveLength(192);
    expect(fdr).toHaveLength(140);
    expect(achieve).toHaveLength(54);
    expect(bills).toHaveLength(9);
    expect(fdr.length + achieve.length + bills.length).toBe(203);
    // Extra placements (199-188=11) come from eight multi-brand rows (six prior plus E214 and E218).
    const brandOf = (b: string) => new Set((idx.forBrand(b)?.items ?? []).map((i) => i.id));
    const sets = { fdr: brandOf("fdr"), achieve: brandOf("achieve"), bills: brandOf("bills") };
    const multi = parent.filter((i) => ["fdr", "achieve", "bills"].filter((b) => sets[b as "fdr"].has(i.id)).length > 1);
    expect(multi.map((i) => i.id).sort()).toEqual(["E146", "E198", "E214", "E218", "E66", "E77", "E85", "MS04"]);
    const extra = multi.reduce((n, i) => n + (["fdr", "achieve", "bills"].filter((b) => sets[b as "fdr"].has(i.id)).length - 1), 0);
    expect(extra).toBe(11);
    expect(192 + extra).toBe(203);
    // Apply hub 13 is a subset of FDR 135, not an extra 13.
    expect(apply).toHaveLength(14);
    expect(apply.every((i) => sets.fdr.has(i.id))).toBe(true);
    expect(brandPlacementNote(idx)).toBe(
      "FDR 140 + Achieve 54 + Bills 9 = 203 placements. Rows spanning brands count once in the total of 192. Apply hub 14 is inside FDR, not added on top.",
    );
    expect(brandTagCaption("bills", "Evidence 8 · 1 critical")).toBe("Bills · Evidence 8 · 1 critical");
  });

  test("search for E175 is case-insensitive and NEW is only the latest-brief first-seen rows", () => {
    const hit = doc.items.filter((i) => evidenceMatchesQuery(i, "e175"));
    expect(hit.map((i) => i.id)).toEqual(["E175"]);
    expect(doc.items.filter((i) => evidenceMatchesQuery(i, "E175")).map((i) => i.id)).toEqual(["E175"]);
    const newest = ["E263", "E267", "E270", "EB2701"];
    expect(doc.items.filter((i) => isNewInLatestBrief(i, doc.asOf)).map((i) => i.id).sort()).toEqual(newest);
    expect(isNewInLatestBrief(doc.items.find((i) => i.id === "E163")!, doc.asOf)).toBe(false);
    // Dec 25 first-seen rows drop the NEW chip once asOf moves to Jan 1, 2027 (year rollover).
    for (const id of ["E248", "E252"]) {
      expect(isNewInLatestBrief(doc.items.find((i) => i.id === id)!, doc.asOf), id).toBe(false);
    }
    // Dec 18 first-seen rows drop the NEW chip once asOf moves to Dec 25.
    expect(isNewInLatestBrief(doc.items.find((i) => i.id === "E231")!, doc.asOf)).toBe(false);
    // Dec 11, Dec 4 and Nov 27 first-seen rows stay without the NEW chip.
    for (const id of ["E210", "E211", "E212", "E214", "E218", "E219"]) {
      expect(isNewInLatestBrief(doc.items.find((i) => i.id === id)!, doc.asOf), id).toBe(false);
    }
    for (const id of ["E194", "E195", "E197", "E198", "E201"]) {
      expect(isNewInLatestBrief(doc.items.find((i) => i.id === id)!, doc.asOf), id).toBe(false);
    }
    for (const id of ["E175", "E176", "E180", "E181", "E183", "E185", "E190"]) {
      expect(isNewInLatestBrief(doc.items.find((i) => i.id === id)!, doc.asOf), id).toBe(false);
    }
  });

  test("Dec 11 rows: owners are service teams, Compliance wording is exact, break and click-landing facts stay unverified", () => {
    const teams = new Set(["Public", "Loans", "Apply", "Enroll", "Dashboard", "Login", "Compliance"]);
    const ids = ["E135", "E194", "E133", "E210", "E211", "E212", "E214", "E218", "E219", "D2", "D5", "D8", "E103"];
    for (const id of ids) {
      const row = doc.items.find((i) => i.id === id)!;
      for (const part of row.owner.split("+").map((s) => s.trim())) expect(teams.has(part), `${id} owner ${row.owner}`).toBe(true);
    }
    const by = (id: string) => doc.items.find((i) => i.id === id)!;
    const flag = /flagged for Compliance review, not a violation/;
    for (const id of ["E135", "E133", "E210", "E219", "D2"]) expect(JSON.stringify(by(id)), id).toMatch(flag);
    for (const i of doc.items) {
      expect(JSON.stringify(i), i.id).not.toMatch(/not a breach|flagged for review, not a violation/);
    }
    // Dec 18 item 4 (D9): restored to 200 and indexable, closed; the fix date stays unverified.
    const d9 = by("E214");
    expect(d9.verification).toBe("confirmed");
    expect(d9.status).toBe("fixed");
    expect(d9.why).toMatch(/fix date is unverified/);
    expect(d9.severity).toBe("unrated");
    expect(d9.title).toMatch(/fix date unverified/);
    expect(d9.statusText).toMatch(/fix date unverified/);
    expect(d9.why).toMatch(/when it broke was unverified/);
    expect(d9.why).toMatch(/200 on Nov 24/);
    // Item 2: six display paths 404, click landing still unverified.
    expect(by("E194").verification).toBe("unverified");
    expect(by("E194").urls).toHaveLength(6);
    expect(by("E194").title).toMatch(/click landing unverified/);
    // Item 1: on-site conflict closed; Funnel High is not changed by the brief P0.
    expect(by("E135").severity).toBe("high");
    expect(by("D8").status).toBe("fixed");
    expect(by("E218").verification).toBe("unverified");
  });

  test("to-verify notes name each row's own first-reported brief date, not the latest asOf", () => {
    const want: Record<string, string> = {
      E163: "2026-11-20",
      E175: "2026-11-27",
      E197: "2026-12-04",
      E211: "2026-12-11",
      E212: "2026-12-11",
      E219: "2026-12-11",
    };
    for (const [id, date] of Object.entries(want)) {
      const row = doc.items.find((i) => i.id === id)!;
      expect(row.verification, id).toBe("to_verify");
      expect(row.firstSeen, id).toBe(date);
      expect(row.verificationNote, id).toBe(`To verify — first reported in Evidence Brief ${date}`);
    }
    for (const row of doc.items.filter((i) => i.verification === "to_verify" && i.verificationNote?.startsWith("To verify — first reported"))) {
      expect(row.verificationNote, row.id).toBe(`To verify — first reported in Evidence Brief ${row.firstSeen}`);
    }
  });

  test("E133 keeps its Dec 11 paragraph before the Dec 18 update, with exact Compliance wording", () => {
    const row = doc.items.find((i) => i.id === "E133")!;
    const d11 = row.why.indexOf("Evidence Brief 2026-12-11: FFN Google creatives");
    const d18 = row.why.indexOf("Evidence Brief 2026-12-18:");
    expect(d11).toBeGreaterThan(-1);
    expect(d18).toBeGreaterThan(d11);
    expect(row.why).not.toMatch(/reconcile/);
    expect(row.why.match(/Evidence Brief 2026-12-11: FFN Google creatives/g)).toHaveLength(1);
    expect(row.why.match(/Evidence Brief 2026-12-18:/g)).toHaveLength(1);
    expect(row.why.indexOf("Evidence Brief 2026-12-25:")).toBeGreaterThan(row.why.indexOf("Evidence Brief 2026-12-18:"));
  });

  test("UI strings contain no personal names or box paths", () => {
    const leak = /Satenik|Alea Hunt|\/workspace\//;
    for (const i of doc.items) {
      expect(leak.test(JSON.stringify(i)), i.id).toBe(false);
    }
  });

});
