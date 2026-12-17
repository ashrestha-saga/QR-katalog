import {
  fetchArticleByOxidFromShopApi,
  fetchArticleFromShopApi,
} from "@/lib/shop-api/client";
import { isShopApiConfigured } from "@/lib/shop-api/config";
import { type Product } from "@/lib/mock-data";
import { hasVariants } from "@/lib/oxid-variant-selection";
import { getMockOxidBySku } from "@/lib/shop-basket";

function enrichProductWithOxidId(product: Product): Product {
  if (product.oxidId) return product;
  const oxidId = getMockOxidBySku(product.sku);
  return oxidId ? { ...product, oxidId } : product;
}

/**
 * Resolve article details from the OXID shop API. Products are sourced
 * exclusively from the API in production (no mock fallback).
 * Returns the exact article for the given SKU (child or parent as stored).
 */
export async function fetchArticleBySku(sku: string): Promise<Product | null> {
  const trimmed = sku.trim();
  if (!trimmed) return null;

  if (!isShopApiConfigured()) {
    console.error("[product-source] Shop API is not configured");
    return null;
  }

  try {
    const fromApi = await fetchArticleFromShopApi(trimmed);
    return fromApi ? enrichProductWithOxidId(fromApi) : null;
  } catch (error) {
    console.error("[product-source] Shop API:", error);
    return null;
  }
}

export type ResolvedCatalogArticle = {
  /** Parent (or standalone) product shown in the configure UI */
  product: Product;
  /** Original requested SKU (scanned / URL) */
  requestedSku: string;
  /**
   * When the request was a variant child, the child's oxartnum so the
   * parent configure UI can preselect that variant.
   */
  initialVariantArtnum?: string;
};

/**
 * Load an article for catalog configure: if the SKU is a variant child
 * (`oxparentid` set), fetch the parent by oxid and return it with the
 * child artnum as `initialVariantArtnum`.
 */
export async function resolveCatalogArticle(
  sku: string
): Promise<ResolvedCatalogArticle | null> {
  const trimmed = sku.trim();
  if (!trimmed) return null;

  const article = await fetchArticleBySku(trimmed);
  if (!article) return null;

  const parentOxidId = article.parentOxidId?.trim();
  if (!parentOxidId) {
    return { product: article, requestedSku: trimmed };
  }

  // Already a configurable parent (should not also have oxparentid)
  if (hasVariants(article)) {
    return { product: article, requestedSku: trimmed };
  }

  try {
    const parent = await fetchArticleByOxidFromShopApi(parentOxidId);
    if (!parent) {
      console.warn("[product-source] parent not found for child", {
        childSku: article.sku,
        parentOxidId,
      });
      return { product: article, requestedSku: trimmed };
    }

    const enrichedParent = enrichProductWithOxidId(parent);
    if (!hasVariants(enrichedParent)) {
      console.warn("[product-source] parent has no variants", {
        childSku: article.sku,
        parentSku: enrichedParent.sku,
        parentOxidId,
      });
      return { product: article, requestedSku: trimmed };
    }

    return {
      product: enrichedParent,
      requestedSku: trimmed,
      initialVariantArtnum: article.sku,
    };
  } catch (error) {
    console.error("[product-source] parent resolve failed:", error);
    return { product: article, requestedSku: trimmed };
  }
}

export function getProductSourceLabel(): "api" | "none" {
  return isShopApiConfigured() ? "api" : "none";
}
