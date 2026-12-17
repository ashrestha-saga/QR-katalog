"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Fixed bottom bar on mobile: measures its height so card margin clears it,
 * and lifts it when a visible site footer enters the viewport.
 */
export function useStickyAboveFooter(enabled: boolean) {
  const cleanupRef = useRef<(() => void) | null>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const stickyRef = useCallback((node: HTMLDivElement | null) => {
    cleanupRef.current?.();
    cleanupRef.current = null;

    if (!node || !enabledRef.current) return;

    const page = node.closest(".cart-page, .article-page") as HTMLElement | null;
    const card =
      (node.closest(".app-unified-card") as HTMLElement | null) ?? page;
    const footer = document.querySelector(".site-footer");

    const syncHeight = () => {
      const height = Math.ceil(node.getBoundingClientRect().height);
      if (card) {
        card.style.setProperty("--sticky-bar-height", `${height}px`);
      }
    };

    const syncFooterOffset = () => {
      if (!footer) {
        node.style.setProperty("--sticky-footer-offset", "0px");
        return;
      }
      const footerStyle = window.getComputedStyle(footer);
      if (footerStyle.display === "none" || footerStyle.visibility === "hidden") {
        node.style.setProperty("--sticky-footer-offset", "0px");
        return;
      }
      const footerTop = footer.getBoundingClientRect().top;
      const offset = Math.max(0, window.innerHeight - footerTop);
      node.style.setProperty("--sticky-footer-offset", `${offset}px`);
    };

    const update = () => {
      if (!enabledRef.current) return;
      syncHeight();
      syncFooterOffset();
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);

    cleanupRef.current = () => {
      ro.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      node.style.removeProperty("--sticky-footer-offset");
      card?.style.removeProperty("--sticky-bar-height");
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      cleanupRef.current?.();
      cleanupRef.current = null;
    }
  }, [enabled]);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  return stickyRef;
}
