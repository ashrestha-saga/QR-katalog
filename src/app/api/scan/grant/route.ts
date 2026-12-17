import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/catalog";
import {
  getProductSourceLabel,
  resolveCatalogArticle,
} from "@/lib/product-source";
import { isShopApiConfigured } from "@/lib/shop-api/config";
import {
  mergeScanGrant,
  readScanGrant,
  SCAN_GRANT_COOKIE,
  scanGrantCookieOptions,
  sealScanGrant,
} from "@/lib/scan-grant";

export const preferredRegion = "fra1";

type Body = {
  sku?: string;
  catalogSlug?: string;
};

/**
 * POST /api/scan/grant — verify article exists, then set/extend HttpOnly scan grant cookie.
 * Called after a catalog QR scan (or cart re-entry) before opening the article page.
 */
export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const sku = body.sku?.trim() ?? "";
  const catalogSlug = body.catalogSlug?.trim() ?? "";

  if (!sku || !catalogSlug) {
    return NextResponse.json(
      { error: "sku_and_catalog_required" },
      { status: 400 }
    );
  }

  if (!getCatalog(catalogSlug)) {
    return NextResponse.json({ error: "unknown_catalog" }, { status: 404 });
  }

  const resolved = await resolveCatalogArticle(sku);
  if (!resolved) {
    return NextResponse.json(
      {
        error: "article_not_found",
        sku,
        source: getProductSourceLabel(),
        api_configured: isShopApiConfigured(),
      },
      { status: 404 }
    );
  }

  const { product, requestedSku, initialVariantArtnum } = resolved;

  const existing = await readScanGrant();
  // Grant parent (configure route) and child/requested SKUs so either URL works.
  let grant = mergeScanGrant(existing, catalogSlug, product.sku);
  if (requestedSku !== product.sku) {
    grant = mergeScanGrant(grant, catalogSlug, requestedSku);
  }
  if (
    initialVariantArtnum &&
    initialVariantArtnum !== product.sku &&
    initialVariantArtnum !== requestedSku
  ) {
    grant = mergeScanGrant(grant, catalogSlug, initialVariantArtnum);
  }

  const token = sealScanGrant(grant);
  const maxAge = Math.max(1, grant.exp - Math.floor(Date.now() / 1000));

  const res = NextResponse.json({
    product,
    requestedSku,
    ...(initialVariantArtnum ? { initialVariantArtnum } : {}),
    source: getProductSourceLabel(),
    api_configured: isShopApiConfigured(),
    grant: { catalog: grant.catalog, skus: grant.skus },
  });

  res.cookies.set(SCAN_GRANT_COOKIE, token, scanGrantCookieOptions(maxAge));
  return res;
}
