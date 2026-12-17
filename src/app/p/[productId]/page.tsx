import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ProductRouteClient } from "./ProductRouteClient";
import { DEFAULT_CATALOG_SLUG } from "@/lib/catalog-constants";
import { resolveCatalogArticle } from "@/lib/product-source";
import { isScanGrantRequired } from "@/lib/order-mode";
import { grantAllowsSku, readScanGrant } from "@/lib/scan-grant";

export const preferredRegion = "fra1";

type Props = {
  params: Promise<{ productId: string }>;
  searchParams: Promise<{ reset?: string; catalog?: string }>;
};

export default async function ProductPage({ params, searchParams }: Props) {
  const { productId } = await params;
  const { reset, catalog } = await searchParams;
  const sku = decodeURIComponent(productId).trim();
  const catalogSlug = catalog?.trim() || DEFAULT_CATALOG_SLUG;

  if (!sku) {
    notFound();
  }

  const resolved = await resolveCatalogArticle(sku);

  if (!resolved) {
    notFound();
  }

  if (isScanGrantRequired()) {
    const grant = await readScanGrant();
    const allowed =
      grantAllowsSku(grant, catalogSlug, sku) ||
      grantAllowsSku(grant, catalogSlug, resolved.product.sku) ||
      (resolved.initialVariantArtnum
        ? grantAllowsSku(grant, catalogSlug, resolved.initialVariantArtnum)
        : false);
    if (!allowed) {
      redirect(`/c/${catalogSlug}`);
    }
  }

  return (
    <>
      <ProductRouteClient
        product={resolved.product}
        catalogSlug={catalogSlug}
        fromScan
        forceWizard={reset === "1"}
        initialVariantArtnum={resolved.initialVariantArtnum}
      />
      <footer className="app-footer">
        <Link href={`/c/${catalogSlug}`} className="underline">
          Zum Katalog
        </Link>
      </footer>
    </>
  );
}
