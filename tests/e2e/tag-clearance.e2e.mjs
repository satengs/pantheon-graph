// guard: evidence labels — hub / product Evidence tags sit at least 8px below their brand tag's
// bottom edge (and the brand circle bottom), with at least 6px between neighbouring hub tags,
// for every brand. Regression: on 5ff0f75 the Achieve ◇7 / ◇17 / ◇2 tags rode up to ~3.6px
// under "Achieve · Evidence 52 · 4 critical" and touched each other.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { closeAll, coldGraph, sleep } from "./_app.mjs";

const BRAND_GAP = 8;
const NEIGHBOUR_GAP = 6;
const RING_GAP = 6;

async function measure(page) {
  return page.evaluate(() => {
    const box = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return b.width || b.height ? { l: b.left, r: b.right, t: b.top, b: b.bottom } : null;
    };
    const brands = {};
    for (const g of document.querySelectorAll('g[data-kind="brand"]')) {
      const id = (g.getAttribute("data-node-id") ?? "").slice("brand:".length);
      brands[id] = { tag: box(g.querySelector("[data-ev-label] rect")), circle: box(g.querySelector("circle")) };
    }
    const hubs = [];
    for (const g of document.querySelectorAll('g[data-kind="product"], g[data-kind="glossary"]')) {
      const id = g.getAttribute("data-node-id") ?? "";
      const tag = box(g.querySelector("[data-ev-label] rect"));
      const hub = box(g.querySelector("circle"));
      if (!tag || !hub || tag.b > hub.t + 1) continue;
      // Outer edge of the hub ring: topmost circle edge (getBoundingClientRect includes the stroke).
      const ringTop = Math.min(...[...g.querySelectorAll("circle")].map((c) => c.getBoundingClientRect().top));
      hubs.push({ id, brand: id.split(":")[1], tag, ringTop });
    }
    return { brands, hubs };
  });
}

function check(m, label) {
  assert.ok(m.hubs.length >= 3, `${label}: hub tags rendered (${m.hubs.length})`);
  const problems = [];
  const brandsSeen = new Set();
  for (const h of m.hubs) {
    const b = m.brands[h.brand];
    if (!b) continue;
    brandsSeen.add(h.brand);
    const floor = Math.max(b.tag?.b ?? -Infinity, b.circle?.b ?? -Infinity);
    const gap = h.tag.t - floor;
    if (gap < BRAND_GAP - 0.25) problems.push(`${h.id}: ${gap.toFixed(1)}px below brand tag/circle bottom (< ${BRAND_GAP})`);
  }
  for (const h of m.hubs) {
    const gap = h.ringTop - h.tag.b;
    if (gap < RING_GAP - 0.25) problems.push(`${h.id}: ${gap.toFixed(1)}px between tag bottom and hub ring (< ${RING_GAP})`);
  }
  const row = [...m.hubs].sort((a, b) => a.tag.l - b.tag.l);
  for (let i = 1; i < row.length; i++) {
    const a = row[i - 1].tag;
    const b = row[i].tag;
    if (a.b <= b.t || b.b <= a.t) continue;
    const gap = b.l - a.r;
    if (gap < NEIGHBOUR_GAP - 0.25) problems.push(`${row[i - 1].id} ↔ ${row[i].id}: ${gap.toFixed(1)}px apart (< ${NEIGHBOUR_GAP})`);
  }
  assert.deepEqual(problems, [], `${label}: ${problems.join("; ")}`);
  return [...brandsSeen];
}

describe("guard: evidence tag clearance", () => {
  let ctx;
  let page;
  before(async () => {
    ({ context: ctx, page } = await coldGraph());
    await page.click('[data-source-chip="both"]');
    await page.waitForSelector('[data-testid="graph-sev-totals"]', { timeout: 20_000 });
    await sleep(1500);
  });
  after(async () => {
    await ctx?.close();
    await closeAll();
  });

  for (const vp of [
    { width: 1600, height: 1000 },
    { width: 1920, height: 1080 },
    { width: 1366, height: 768 },
    { width: 1024, height: 768 },
  ]) {
    test(`hub tags clear brand tags by ≥ ${BRAND_GAP}px, neighbours by ≥ ${NEIGHBOUR_GAP}px and their hub ring by ≥ ${RING_GAP}px at ${vp.width}x${vp.height}`, async () => {
      await page.setViewportSize(vp);
      await sleep(1500);
      const m = await measure(page);
      const brands = check(m, `${vp.width}x${vp.height}`);
      assert.ok(brands.includes("achieve") && brands.includes("fdr"), `checked brands: ${brands.join(",")}`);
    });
  }
});
