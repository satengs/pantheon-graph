import type { EvidenceItem } from "@/lib/graph/evidence";

const SHORT_BRAND: Record<string, string> = { fdr: "FDR", achieve: "Achieve", bills: "Bills" };

function sharedAcrossBrands(item: Pick<EvidenceItem, "match" | "scope">): string | null {
  if (item.scope && /shared across/i.test(item.scope)) return item.scope;
  const brands = (item.match?.nodes ?? [])
    .filter((n) => n.startsWith("brand:"))
    .map((n) => SHORT_BRAND[n.slice(6)] ?? n.slice(6));
  if (brands.length < 2) return item.match?.reason && /shared across/i.test(item.match.reason) ? item.match.reason : null;
  const list = brands.length === 2 ? `${brands[0]} and ${brands[1]}` : `${brands.slice(0, -1).join(", ")} and ${brands[brands.length - 1]}`;
  return `Shared across ${list}; counted once at the parent`;
}

function hubName(node: string): string {
  const m = /^hub:([^:]+):([^:]+)$/.exec(node);
  if (!m) return node;
  const product = m[2]!;
  const label = product
    .split("-")
    .map((w) => (w === "heloc" || w === "hel" ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
  return `${label} hub`;
}

/**
 * "On graph" line for an Evidence row. Mirrors buildEvidenceIndex: a site-wide row whose
 * match.nodes name a hub (hub:<brand>:<product>) sits on that hub and rolls up to its brand,
 * so it must not read "site-wide → brand node".
 */
export function onGraphLabel(item: Pick<EvidenceItem, "match" | "flags" | "scope" | "brand">): string {
  const kind = item.match.kind;
  if (kind === "page") {
    return item.match.drawn ? "page node (and its hub + brand roll-ups)" : "crawl page outside the product hubs → brand roll-up";
  }
  if (kind !== "site-wide") return `unmapped — ${item.match.reason ?? "no graph node"}`;
  if (item.flags?.gap) return `content gap → ${item.match.nodes.length} brand nodes (counted once in the family total)`;
  if (item.flags?.cluster) return "cluster issue → brand node (pages stay capped)";
  const shared = sharedAcrossBrands(item);
  if (shared) return shared;
  const hubs = (item.match.nodes ?? []).filter((n) => /^hub:[^:]+:[^:]+$/.test(n));
  if (hubs.length) {
    const brand = SHORT_BRAND[hubs[0]!.split(":")[1]!] ?? hubs[0]!.split(":")[1]!;
    const names = hubs.map(hubName);
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    return `site-wide → ${list} (and the ${brand} brand roll-up)`;
  }
  return "site-wide → brand node";
}
