import { notFound, redirect } from "next/navigation";
import { getCatalog } from "@/lib/catalog";

type Props = {
  params: Promise<{ catalogSlug: string }>;
};

/** Legacy route — scanner lives on the catalog landing page. */
export default async function CatalogScanPage({ params }: Props) {
  const { catalogSlug } = await params;
  const catalog = getCatalog(catalogSlug);

  if (!catalog) {
    notFound();
  }

  redirect(`/c/${catalog.slug}`);
}
