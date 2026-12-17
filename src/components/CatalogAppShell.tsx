"use client";

import type { ReactNode } from "react";
import type { Catalog } from "@/lib/catalog";
import { AppShell } from "./AppShell";

type Props = {
  catalog: Catalog;
  children: ReactNode;
  brandSubtitle?: string;
  brandBadge?: string;
  footer?: ReactNode;
  containerClassName?: string;
  unifiedCard?: boolean;
  showBrand?: boolean;
  showCart?: boolean;
};

export function CatalogAppShell({
  catalog,
  children,
  brandSubtitle,
  brandBadge,
  footer,
  containerClassName,
  unifiedCard = false,
  showBrand = true,
  showCart = true,
}: Props) {
  const cartHref = `/c/${catalog.slug}/cart`;
  const homeHref = `/c/${catalog.slug}`;

  return (
    <AppShell
      showBrand={showBrand}
      brandTitle={catalog.companyName}
      brandSubtitle={brandSubtitle}
      brandBadge={brandBadge}
      cartCatalogSlug={showCart ? catalog.slug : undefined}
      cartHref={showCart ? cartHref : undefined}
      homeHref={homeHref}
      footer={footer}
      containerClassName={containerClassName}
      unifiedCard={unifiedCard}
    >
      {children}
    </AppShell>
  );
}
