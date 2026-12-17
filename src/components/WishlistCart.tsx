"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react";
import { useStickyAboveFooter } from "@/hooks/useStickyAboveFooter";
import type { Catalog } from "@/lib/catalog";
import { setCatalogSession } from "@/lib/catalog-session";
import { type Product } from "@/lib/mock-data";
import { requestScanGrant } from "@/lib/request-scan-grant";
import { WIZARD_HAENDLER_STEP_ENABLED } from "@/lib/wizard-config";
import {
  calcBasketTotals,
  calcBasketTotalsWithShipping,
  calcLineTotals,
  formatEur,
} from "@/lib/pricing";
import {
  buildCartLineEditHref,
  clearCart,
  consumeCartAddedToast,
  getCartLine,
  getCartLines,
  removeCartLine,
  upsertCartLine,
  type CartAddedToast,
  type ConfiguredCartLine,
} from "@/lib/wishlist-session";
import { isShopCheckoutEnabled } from "@/lib/order-mode";
import { shouldShowShortDescription } from "@/lib/product-format";
import { CatalogAppShell } from "./CatalogAppShell";
import { OrderInquiryModal, type InquiryLine } from "./OrderInquiryModal";
import { ProductThumb } from "./ProductThumb";

const UNDO_VISIBLE_MS = 6000;

const SHOP_HANDOFF_NOTE =
  "Sie wechseln zum Shop. Ihr Warenkorb wird übernommen, die Bestellung schließen Sie dort ab.";

const SHOP_PRIVACY_NOTE =
  "Mit dem Wechsel zum Shop werden die für die Bestellung erforderlichen Artikeldaten übergeben (Art. 6 Abs. 1 lit. b DSGVO). In dieser App werden keine personenbezogenen Daten erhoben.";

function formatVariantLine(product: Product): string | null {
  const raw = product.variant?.trim();
  if (raw) {
    return raw
      .split("|")
      .map((part) => part.trim())
      .filter(Boolean)
      .join(" · ");
  }
  if (shouldShowShortDescription(product)) {
    return product.shortDescription?.trim() || null;
  }
  return null;
}

function formatCatalogOrderMeta(product: Product): string {
  const catalogSku = product.parentSku?.trim() || product.sku;
  const orderSku = product.sku;
  if (catalogSku !== orderSku) {
    return `Katalog-Nr. ${catalogSku} · Bestell-Nr. ${orderSku}`;
  }
  return `Bestell-Nr. ${orderSku}`;
}

type PendingRemoval = {
  line: ConfiguredCartLine;
  product?: Product;
  /** Index in the list where the card sat — undo bar renders here */
  index: number;
};

type Props = {
  catalog: Catalog;
};

type RedirectEntry = {
  label: string;
  url: string;
};

type HandoffSummary = {
  positionCount: number;
  totalInclTax: number;
};

function TrashIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

function QrCodeIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3" />
      <path d="M21 14v7h-7" />
      <path d="M14 21h3" />
    </svg>
  );
}

type CartLineRowProps = {
  line: ConfiguredCartLine;
  product: Product;
  onQuantityChange: (sku: string, quantity: number) => void;
  onRemove: (sku: string) => void;
  onEdit: (line: ConfiguredCartLine) => void;
  editBusySku: string | null;
};

function CartLineRow({
  line,
  product,
  onQuantityChange,
  onRemove,
  onEdit,
  editBusySku,
}: CartLineRowProps) {
  const lineTotals = calcLineTotals(
    line.quantity,
    product.unitPriceExclTax,
    product.taxRate
  );
  const variantLine = formatVariantLine(product);
  const editing = editBusySku === line.sku;

  return (
    <li className="cart-line-card">
      <div className="cart-line-top">
        <div className="cart-line-thumb">
          <ProductThumb
            product={product}
            className="h-full w-full rounded-lg border-0 shadow-none"
          />
        </div>
        <div className="min-w-0 flex-1">
          <button
            type="button"
            className="cart-line-title text-left"
            disabled={editing}
            onClick={() => onEdit(line)}
          >
            {editing ? "Wird geladen…" : product.name}
          </button>
          {variantLine ? (
            <p className="cart-line-variant">{variantLine}</p>
          ) : null}
          <p className="cart-line-meta">{formatCatalogOrderMeta(product)}</p>
          <p className="cart-line-delivery">Lieferzeit 10–15 Werktage</p>
        </div>
      </div>

      <div className="cart-line-bottom">
        <div className="cart-line-controls">
          <div className="cart-qty-control">
            <button
              type="button"
              className="cart-qty-btn"
              disabled={line.quantity <= 1}
              onClick={() => onQuantityChange(line.sku, line.quantity - 1)}
              aria-label="Menge verringern"
            >
              −
            </button>
            <span className="cart-qty-value">{line.quantity}</span>
            <button
              type="button"
              className="cart-qty-btn"
              disabled={line.quantity >= 99}
              onClick={() => onQuantityChange(line.sku, line.quantity + 1)}
              aria-label="Menge erhöhen"
            >
              +
            </button>
          </div>

          <button
            type="button"
            className="cart-line-edit-link"
            disabled={editing}
            onClick={() => onEdit(line)}
          >
            {editing ? "Wird geladen…" : "Ausführung ändern"}
          </button>
        </div>

        <div className="cart-line-pricing">
          <span className="cart-line-unit-price">
            Einzelpreis {formatEur(lineTotals.unitPriceExclTax)}
          </span>
          <span className="cart-line-total-price">
            {formatEur(lineTotals.subtotalExclTax)}
          </span>
        </div>

        <button
          type="button"
          className="cart-remove-btn"
          onClick={() => onRemove(line.sku)}
          aria-label={`${product.name} entfernen`}
        >
          <TrashIcon />
        </button>
      </div>
    </li>
  );
}

type CartSummaryProps = {
  catalog: Catalog;
  basketTotals: {
    subtotalExclTax: number;
    taxAmount: number;
    totalInclTax: number;
    shippingNet?: number;
  };
  taxRateLabel: number;
  shopCheckoutEnabled: boolean;
  submitting: boolean;
  checkoutDisabled?: boolean;
  submitError: string | null;
  onCheckoutClick: () => void;
  stickyRef?: Ref<HTMLDivElement>;
};

function CartSummary({
  catalog,
  basketTotals,
  taxRateLabel,
  shopCheckoutEnabled,
  submitting,
  checkoutDisabled = false,
  submitError,
  onCheckoutClick,
  stickyRef,
}: CartSummaryProps) {
  const checkoutLabel = shopCheckoutEnabled
    ? "Im Shop bestellen"
    : "Anfrage per E-Mail senden";

  return (
    <aside className="cart-sidebar" aria-label="Bestellzusammenfassung">
      <div className="cart-summary-card">
        <h2 className="cart-summary-title">Zusammenfassung</h2>

        <div className="cart-summary-row">
          <span>Zwischensumme netto</span>
          <span>{formatEur(basketTotals.subtotalExclTax)}</span>
        </div>
        <div className="cart-summary-row">
          <span>Versand</span>
          <span>
            {shopCheckoutEnabled
              ? "berechnet der Shop"
              : basketTotals.shippingNet && basketTotals.shippingNet > 0
                ? formatEur(basketTotals.shippingNet)
                : "Kostenlos"}
          </span>
        </div>
        <div className="cart-summary-row">
          <span>{taxRateLabel} % MwSt.</span>
          <span>{formatEur(basketTotals.taxAmount)}</span>
        </div>

        <div className="cart-summary-total cart-summary-total--desktop">
          <span>Gesamtbetrag brutto</span>
          <span>{formatEur(basketTotals.totalInclTax)}</span>
        </div>
        {shopCheckoutEnabled ? (
          <p className="cart-summary-footnote cart-summary-footnote--desktop">
            ohne Versandkosten
          </p>
        ) : null}
      </div>

      <div className="cart-actions-block">
        {shopCheckoutEnabled ? (
          <p className="cart-handoff-note cart-handoff-note--desktop">
            {SHOP_HANDOFF_NOTE}
          </p>
        ) : null}

        <div className="cart-actions">
          <button
            type="button"
            className="cart-btn-primary cart-checkout-btn--desktop"
            onClick={onCheckoutClick}
            disabled={submitting || checkoutDisabled}
          >
            {submitting ? "Wird übergeben…" : checkoutLabel}
            {!submitting ? <ArrowRightIcon /> : null}
          </button>
          <Link href={`/c/${catalog.slug}`} className="cart-btn-outline">
            <QrCodeIcon />
            Weiteren Artikel scannen
          </Link>
        </div>

        {shopCheckoutEnabled ? (
          <p className="cart-checkout-note">
            <span className="font-semibold text-secondary">Datenschutz:</span>{" "}
            {SHOP_PRIVACY_NOTE}
          </p>
        ) : null}

        {submitError ? <p className="geo-warn">{submitError}</p> : null}
      </div>

      <div ref={stickyRef} className="cart-mobile-sticky">
        <div className="cart-mobile-sticky-total">
          <span>Gesamtbetrag brutto</span>
          <span>{formatEur(basketTotals.totalInclTax)}</span>
        </div>
        {shopCheckoutEnabled ? (
          <p className="cart-mobile-sticky-note">{SHOP_HANDOFF_NOTE}</p>
        ) : null}
        <button
          type="button"
          className="cart-btn-primary"
          onClick={onCheckoutClick}
          disabled={submitting || checkoutDisabled}
        >
          {submitting ? "Wird übergeben…" : checkoutLabel}
          {!submitting ? <ArrowRightIcon /> : null}
        </button>
      </div>
    </aside>
  );
}

export function WishlistCart({ catalog }: Props) {
  const router = useRouter();
  const [lines, setLines] = useState<ConfiguredCartLine[]>([]);
  const [products, setProducts] = useState<Record<string, Product>>({});
  const [hydrated, setHydrated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [redirectCountdown, setRedirectCountdown] = useState(5);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [redirects, setRedirects] = useState<RedirectEntry[] | null>(null);
  const [handoffSummary, setHandoffSummary] = useState<HandoffSummary | null>(
    null
  );
  const [showInquiryModal, setShowInquiryModal] = useState(false);
  const [inquirySubmitted, setInquirySubmitted] = useState(false);
  const [addedToast, setAddedToast] = useState<CartAddedToast | null>(null);
  const [editBusySku, setEditBusySku] = useState<string | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<PendingRemoval | null>(
    null
  );
  const [undoSecondsLeft, setUndoSecondsLeft] = useState(0);
  const undoExpireRef = useRef<number | null>(null);
  const undoTickRef = useRef<number | null>(null);
  const shopCheckoutEnabled = isShopCheckoutEnabled();
  const showCartSticky = lines.length > 0 || pendingRemoval !== null;
  const cartStickyRef = useStickyAboveFooter(showCartSticky);
  const positionCount = lines.length;
  const positionLabel =
    positionCount === 1 ? "1 Position" : `${positionCount} Positionen`;

  const clearUndoTimers = useCallback(() => {
    if (undoExpireRef.current !== null) {
      window.clearTimeout(undoExpireRef.current);
      undoExpireRef.current = null;
    }
    if (undoTickRef.current !== null) {
      window.clearInterval(undoTickRef.current);
      undoTickRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearUndoTimers();
    };
  }, [clearUndoTimers]);

  const refreshLines = useCallback(() => {
    const nextLines = getCartLines(catalog.slug);
    setLines(nextLines);
    setProducts((current) => {
      const next = { ...current };
      for (const line of nextLines) {
        if (line.product) next[line.sku] = line.product;
      }
      return next;
    });
  }, [catalog.slug]);

  const editCartLine = useCallback(
    async (line: ConfiguredCartLine) => {
      const parentSku = line.product?.parentSku ?? line.sku;
      setEditBusySku(line.sku);
      try {
        const result = await requestScanGrant(catalog.slug, parentSku);
        if (!result.ok) {
          setSubmitError(
            "Artikel konnte nicht zum Bearbeiten geladen werden. Bitte erneut scannen."
          );
          return;
        }
        if (line.sku !== parentSku) {
          await requestScanGrant(catalog.slug, line.sku);
        }
        router.push(buildCartLineEditHref(catalog.slug, line));
      } catch {
        setSubmitError("Netzwerkfehler beim Öffnen des Artikels.");
      } finally {
        setEditBusySku(null);
      }
    },
    [catalog.slug, router]
  );

  useEffect(() => {
    setCatalogSession(catalog.slug);
    refreshLines();
    setHydrated(true);
    const toast = consumeCartAddedToast(catalog.slug);
    if (toast) setAddedToast(toast);
  }, [catalog.slug, refreshLines]);

  useEffect(() => {
    if (!addedToast) return;
    const timer = window.setTimeout(() => setAddedToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [addedToast]);

  useEffect(() => {
    const missingSkus = lines
      .map((line) => line.sku)
      .filter((sku) => !products[sku]);

    if (missingSkus.length === 0) return;

    let cancelled = false;

    async function fetchMissingProducts() {
      const entries = await Promise.all(
        missingSkus.map(async (sku) => {
          try {
            const grant = await requestScanGrant(catalog.slug, sku);
            if (!grant.ok || !grant.product) return null;
            return [sku, grant.product as Product] as const;
          } catch {
            return null;
          }
        })
      );

      if (cancelled) return;

      setProducts((current) => {
        const next = { ...current };
        for (const entry of entries) {
          if (entry) next[entry[0]] = entry[1];
        }
        return next;
      });
    }

    void fetchMissingProducts();

    return () => {
      cancelled = true;
    };
  }, [lines, products, catalog.slug]);

  useEffect(() => {
    if (!redirects || redirects.length === 0) return;
    setRedirectCountdown(5);
    setIsRedirecting(true);
  }, [redirects]);

  useEffect(() => {
    if (!redirects || redirects.length === 0 || !isRedirecting) return;

    if (redirectCountdown <= 0) {
      setIsRedirecting(false);
      window.location.assign(redirects[0].url);
      return;
    }

    const timer = window.setTimeout(() => {
      setRedirectCountdown((current) => current - 1);
    }, 1000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [redirectCountdown, redirects, isRedirecting]);

  const shippingTaxRate = useMemo(() => {
    const firstLine = lines.find(
      (line) => products[line.sku] ?? line.product
    );
    const product = firstLine
      ? products[firstLine.sku] ?? firstLine.product
      : null;
    return product?.taxRate ?? 0.19;
  }, [lines, products]);

  const basketTotals = useMemo(() => {
    const priced = lines
      .map((line) => {
        const product = products[line.sku] ?? line.product;
        if (!product) return null;
        return {
          quantity: line.quantity,
          unitPriceExclTax: product.unitPriceExclTax,
          taxRate: product.taxRate,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    // Shop checkout: shipping is calculated in the shop — show goods totals only.
    if (shopCheckoutEnabled) {
      return calcBasketTotals(priced);
    }
    return calcBasketTotalsWithShipping(priced, shippingTaxRate);
  }, [lines, products, shippingTaxRate, shopCheckoutEnabled]);

  const taxRateLabel = Math.round(shippingTaxRate * 100);

  function removeLine(sku: string) {
    const index = lines.findIndex((entry) => entry.sku === sku);
    const line = getCartLine(catalog.slug, sku);
    if (!line || index < 0) return;

    clearUndoTimers();
    setPendingRemoval({
      line,
      product: products[sku] ?? line.product,
      index,
    });
    setUndoSecondsLeft(UNDO_VISIBLE_MS / 1000);
    removeCartLine(catalog.slug, sku);
    refreshLines();

    undoTickRef.current = window.setInterval(() => {
      setUndoSecondsLeft((seconds) => Math.max(0, seconds - 1));
    }, 1000);

    undoExpireRef.current = window.setTimeout(() => {
      clearUndoTimers();
      setPendingRemoval(null);
      setUndoSecondsLeft(0);
    }, UNDO_VISIBLE_MS);
  }

  function undoRemoval() {
    if (!pendingRemoval) return;
    clearUndoTimers();
    const { line, product } = pendingRemoval;
    upsertCartLine(catalog.slug, {
      sku: line.sku,
      quantity: line.quantity,
      product: product ?? line.product,
      haendlerId: line.haendlerId,
      region: line.region,
      remember: line.remember,
    });
    setPendingRemoval(null);
    setUndoSecondsLeft(0);
    refreshLines();
  }

  const lineListItems = useMemo(() => {
    type ListItem =
      | { kind: "line"; line: ConfiguredCartLine }
      | { kind: "undo" };

    const items: ListItem[] = lines.map((line) => ({ kind: "line", line }));
    if (!pendingRemoval) return items;

    const insertAt = Math.min(
      Math.max(0, pendingRemoval.index),
      items.length
    );
    items.splice(insertAt, 0, { kind: "undo" });
    return items;
  }, [lines, pendingRemoval]);

  function updateQuantity(sku: string, quantity: number) {
    const line = getCartLine(catalog.slug, sku);
    if (!line) return;

    upsertCartLine(catalog.slug, {
      sku: line.sku,
      quantity,
      product: products[sku] ?? line.product,
      haendlerId: line.haendlerId,
      region: line.region,
      remember: line.remember,
    });
    refreshLines();
  }

  const submitBasket = useCallback(async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/basket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          catalog: catalog.slug,
          lines: lines.map((l) => {
            const product = products[l.sku] ?? l.product;
            return {
              product_id: product?.sku ?? l.sku,
              quantity: l.quantity,
              ...(product?.oxidId ? { oxid_id: product.oxidId } : {}),
              ...(WIZARD_HAENDLER_STEP_ENABLED && l.haendlerId
                ? { haendler: l.haendlerId }
                : {}),
            };
          }),
          remember: WIZARD_HAENDLER_STEP_ENABLED && lines.some((l) => l.remember),
        }),
      });

      const data = (await res.json()) as {
        redirect_urls?: Array<{
          url: string;
          label?: string;
          haendlerName?: string;
        }>;
        redirect_url?: string;
        error?: string;
      };

      if (!res.ok) {
        setSubmitError(data.error ?? "Warenkorb konnte nicht übergeben werden.");
        return;
      }

      const entries: RedirectEntry[] =
        data.redirect_urls?.map((entry) => ({
          label:
            entry.label ??
            entry.haendlerName ??
            (WIZARD_HAENDLER_STEP_ENABLED ? "Händler" : "Bestellung"),
          url: entry.url,
        })) ??
        (data.redirect_url ? [{ label: "Bestellung", url: data.redirect_url }] : []);

      if (entries.length === 0) {
        setSubmitError("Keine Shop-URL erhalten.");
        return;
      }

      setHandoffSummary({
        positionCount: lines.length,
        totalInclTax: basketTotals.totalInclTax,
      });
      clearCart(catalog.slug);
      setRedirects(entries);
    } catch {
      setSubmitError("Netzwerkfehler. Bitte erneut versuchen.");
    } finally {
      setSubmitting(false);
    }
  }, [catalog.slug, lines, products, basketTotals.totalInclTax]);

  const inquiryLines: InquiryLine[] = useMemo(
    () =>
      lines.map((line) => {
        const product = products[line.sku] ?? line.product;
        return {
          sku: product?.sku ?? line.sku,
          quantity: line.quantity,
          product,
        };
      }),
    [lines, products]
  );

  function handleCheckoutClick() {
    if (shopCheckoutEnabled) {
      void submitBasket();
      return;
    }
    setShowInquiryModal(true);
  }

  function handleInquirySuccess() {
    clearCart(catalog.slug);
    setShowInquiryModal(false);
    setInquirySubmitted(true);
    refreshLines();
  }

  if (!hydrated) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-quinary">
        Warenkorb wird geladen…
      </div>
    );
  }

  if (inquirySubmitted) {
    return (
      <CatalogAppShell catalog={catalog} brandSubtitle="" brandBadge="" unifiedCard>
        <div className="cart-page">
          <div className="success-message">
            <div className="success-icon" aria-hidden>
              ✓
            </div>
            <h2 className="text-xl font-semibold text-accent-success-text">
              Anfrage gesendet
            </h2>
            <p className="mt-2 text-sm text-accent-success-muted">
              Vielen Dank — Ihre Anfrage wurde per E-Mail an unser Service-Team
              übermittelt. Wir speichern keine Informationen in dieser App.
            </p>
          </div>
          <div className="cart-actions mt-6">
            <Link href={`/c/${catalog.slug}`} className="cart-btn-primary">
              Weiteren Artikel scannen
            </Link>
            <Link href={`/c/${catalog.slug}`} className="cart-btn-outline">
              Zur Startseite
            </Link>
          </div>
        </div>
      </CatalogAppShell>
    );
  }

  if (redirects) {
    const positions = handoffSummary?.positionCount ?? 0;
    const totalLabel =
      handoffSummary !== null ? formatEur(handoffSummary.totalInclTax) : null;
    const positionLabel =
      positions === 1 ? "1 Position" : `${positions} Positionen`;

    return (
      <CatalogAppShell
        catalog={catalog}
        brandSubtitle={
          catalog.edition
            ? `${catalog.title} · AUSGABE ${catalog.edition}`
            : catalog.title
        }
        brandBadge={positionLabel}
        showCart={false}
        unifiedCard
      >
        <div className="cart-page cart-page-handoff">
          <div className="cart-handoff-card" role="status" aria-live="polite">
            <div className="cart-handoff-spinner" aria-hidden>
              <span className="cart-handoff-spinner-ring" />
            </div>

            <h1 className="cart-handoff-title">Warenkorb wird übergeben</h1>

            {totalLabel ? (
              <p className="cart-handoff-summary">
                {positionLabel}, {totalLabel} brutto
              </p>
            ) : (
              <p className="cart-handoff-summary">{positionLabel}</p>
            )}

            <p className="cart-handoff-copy">
              Sie werden zum Warenkorb des Shops weitergeleitet und schließen die
              Bestellung dort ab. Dort melden Sie sich an oder bestellen als
              Gast.
            </p>

            <p className="cart-handoff-countdown">
              Weiterleitung in {Math.max(redirectCountdown, 0)} Sekunden…
            </p>

            <div className="cart-handoff-divider" aria-hidden />

            <p className="cart-handoff-footnote">
              Die App überträgt nur die Positionen Ihres Warenkorbs. Ihr
              Warenkorb bleibt auf diesem Gerät gespeichert, bis Sie ihn
              leeren.
            </p>
          </div>
        </div>
      </CatalogAppShell>
    );
  }

  return (
    <>
      {showInquiryModal ? (
        <OrderInquiryModal
          catalogSlug={catalog.slug}
          lines={inquiryLines}
          onClose={() => setShowInquiryModal(false)}
          onSuccess={handleInquirySuccess}
        />
      ) : null}

      <CatalogAppShell
        catalog={catalog}
        brandSubtitle={
          catalog.edition
            ? `${catalog.title} · AUSGABE ${catalog.edition}`
            : catalog.title
        }
        brandBadge=""
        unifiedCard
      >
        <div
          className={`cart-page${
            showCartSticky ? " cart-page-with-sticky" : ""
          }`}
        >
          <div className="cart-mobile-nav">
            <Link
              href={`/c/${catalog.slug}`}
              className="cart-mobile-nav-back"
              aria-label="Zurück zum Katalog"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </Link>
            <h1 className="cart-mobile-nav-title">Ihr Warenkorb</h1>
            <div className="cart-mobile-nav-badge" aria-label={positionLabel}>
              {positionLabel}
            </div>
          </div>

          {addedToast ? (
            <div className="cart-toast" role="status" aria-live="polite">
              <span className="cart-toast-icon" aria-hidden>
                ✓
              </span>
              <div className="min-w-0">
                <p className="cart-toast-title">Artikel hinzugefügt</p>
                <p className="cart-toast-detail">
                  {addedToast.quantity}× {addedToast.productName}
                </p>
              </div>
              <button
                type="button"
                className="cart-toast-dismiss"
                onClick={() => setAddedToast(null)}
                aria-label="Hinweis schließen"
              >
                ×
              </button>
            </div>
          ) : null}

          <h1 className="cart-page-title">Ihr Warenkorb</h1>

          {lines.length === 0 && !pendingRemoval ? (
            <div className="cart-empty">
              <p className="mt-3 text-sm text-quinary">
                Noch keine Artikel im Warenkorb.
              </p>
              <Link
                href={`/c/${catalog.slug}`}
                className="cart-btn-primary mt-6 inline-flex max-w-xs"
              >
                Ersten Artikel scannen
              </Link>
            </div>
          ) : (
            <div className="cart-page-layout">
              <div className="cart-lines-column">
                <ul className="cart-lines-list">
                  {lineListItems.map((item) => {
                    if (item.kind === "undo") {
                      return (
                        <li key="cart-undo-slot" className="cart-undo-slot">
                          <div
                            className="cart-undo-bar"
                            role="status"
                            aria-live="polite"
                          >
                            <span className="cart-undo-message">
                              Artikel entfernt
                              {undoSecondsLeft > 0 ? (
                                <span className="cart-undo-timer">
                                  {" "}
                                  ({undoSecondsLeft}s)
                                </span>
                              ) : null}
                            </span>
                            <button
                              type="button"
                              className="cart-undo-action"
                              onClick={undoRemoval}
                            >
                              Rückgängig
                            </button>
                          </div>
                        </li>
                      );
                    }

                    const { line } = item;
                    const product = products[line.sku] ?? line.product;

                    if (!product) {
                      return (
                        <li key={line.sku} className="cart-line-card">
                          <div className="product-label">
                            Artikel {line.sku}
                          </div>
                          <p className="text-sm text-quinary">
                            Artikeldaten werden geladen…
                          </p>
                        </li>
                      );
                    }

                    return (
                      <CartLineRow
                        key={line.sku}
                        line={line}
                        product={product}
                        onQuantityChange={updateQuantity}
                        onRemove={removeLine}
                        onEdit={editCartLine}
                        editBusySku={editBusySku}
                      />
                    );
                  })}
                </ul>
              </div>

              <CartSummary
                catalog={catalog}
                basketTotals={basketTotals}
                taxRateLabel={taxRateLabel}
                shopCheckoutEnabled={shopCheckoutEnabled}
                submitting={submitting}
                checkoutDisabled={lines.length === 0}
                submitError={submitError}
                onCheckoutClick={handleCheckoutClick}
                stickyRef={cartStickyRef}
              />
            </div>
          )}
        </div>
      </CatalogAppShell>
    </>
  );
}
