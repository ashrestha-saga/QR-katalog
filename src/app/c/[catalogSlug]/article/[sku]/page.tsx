import { notFound, redirect } from "next/navigation";
import { ArticleConfigure } from "@/components/ArticleConfigure";
import { getCatalog } from "@/lib/catalog";
import { resolveCatalogArticle } from "@/lib/product-source";
import { isScanGrantRequired } from "@/lib/order-mode";
import { grantAllowsSku, readScanGrant } from "@/lib/scan-grant";

export const preferredRegion = "fra1";

type Props = {
  params: Promise<{ catalogSlug: string; sku: string }>;
  searchParams: Promise<{ edit?: string }>;
};

export default async function ArticleConfigurePage({ params, searchParams }: Props) {
  const { catalogSlug, sku: rawSku } = await params;
  const { edit } = await searchParams;
  const sku = decodeURIComponent(rawSku).trim();
  const catalog = getCatalog(catalogSlug);
  const editSku = edit?.trim() || undefined;

  if (!catalog || !sku) {
    notFound();
  }

  const resolved = await resolveCatalogArticle(sku);

  if (!resolved) {
    notFound();
  }

  if (isScanGrantRequired()) {
    const grant = await readScanGrant();
    const allowed =
      grantAllowsSku(grant, catalog.slug, sku) ||
      (editSku ? grantAllowsSku(grant, catalog.slug, editSku) : false) ||
      grantAllowsSku(grant, catalog.slug, resolved.product.sku) ||
      (resolved.initialVariantArtnum
        ? grantAllowsSku(grant, catalog.slug, resolved.initialVariantArtnum)
        : false);

    if (!allowed) {
      redirect(`/c/${catalog.slug}`);
    }
  }

  return (
    <ArticleConfigure
      catalog={catalog}
      product={resolved.product}
      editCartSku={editSku}
      initialVariantArtnum={
        editSku ? undefined : resolved.initialVariantArtnum
      }
    />
  );
}
