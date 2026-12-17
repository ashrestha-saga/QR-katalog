"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Catalog } from "@/lib/catalog";
import {
  markArticleScanned,
  parseScannedArticleQr,
  setCatalogSession,
} from "@/lib/catalog-session";
import { requestScanGrant } from "@/lib/request-scan-grant";
import { CatalogAppShell } from "./CatalogAppShell";

type Props = {
  catalog: Catalog;
};

type ScanStatus = "idle" | "starting" | "scanning";

const READER_ID = "landing-qr-reader";
const SCAN_COOLDOWN_MS = 2000;
const STEPS = [
  {
    desktop: "QR-Code im Katalog scannen oder Bestellnummer eingeben",
    mobile: "QR-Code scannen oder Bestellnummer eingeben",
  },
  {
    desktop: "Ausführung und Menge wählen, in den Warenkorb legen",
    mobile: "Ausführung und Menge wählen",
  },
  {
    desktop: "Warenkorb an den Shop übergeben und dort bestellen",
    mobile: "Warenkorb an den Shop übergeben, dort bestellen",
  },
] as const;

const SCAN_TIPS = [
  "Seite flach halten, Spiegelungen vermeiden.",
  "Abstand 15 bis 25 cm.",
  "Bei Dunkelheit Licht einschalten.",
  "Im Ständer: Katalog vor die Frontkamera halten.",
] as const;

function CameraIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

function QrCodeIcon() {
  return (
    <svg
      width="22"
      height="22"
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

function ArticleListIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3 6h.01" />
      <path d="M3 12h.01" />
      <path d="M3 18h.01" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function InfoIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

function TorchIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M9 18h6" />
      <path d="M10 22h4" />
      <path d="M12 2v1" />
      <path d="m4.9 4.9 0.7 0.7" />
      <path d="M2 12h1" />
      <path d="m19.1 4.9-0.7 0.7" />
      <path d="M22 12h-1" />
      <path d="M12 6a6 6 0 0 1 4 10.5V18H8v-1.5A6 6 0 0 1 12 6z" />
    </svg>
  );
}

function SwitchCameraIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
      <path d="M13 5h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-5" />
      <circle cx="12" cy="12" r="3" />
      <path d="m18 22-3-3 3-3" />
      <path d="m6 2 3 3-3 3" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function CatalogLanding({ catalog }: Props) {
  const router = useRouter();
  const scannerRef = useRef<InstanceType<
    Awaited<typeof import("html5-qrcode")>["Html5Qrcode"]
  > | null>(null);
  const lastScanRef = useRef<{ sku: string; at: number } | null>(null);
  const processingRef = useRef(false);
  const handleScanSuccessRef = useRef<(text: string) => void>(() => {});
  const cameraIndexRef = useRef(0);
  const facingModeRef = useRef<"user" | "environment">("user");

  const [scannerOpen, setScannerOpen] = useState(false);
  const [status, setStatus] = useState<ScanStatus>("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraIds, setCameraIds] = useState<string[]>([]);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [controlMessage, setControlMessage] = useState<string | null>(null);
  const [manualSku, setManualSku] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  const brandSubtitle = catalog.edition
    ? `${catalog.title} · AUSGABE ${catalog.edition}`
    : catalog.title;
  const landingIssue = catalog.edition
    ? `${catalog.title} · ${catalog.edition}`
    : catalog.title;

  const clearReaderElement = useCallback(() => {
    const el = document.getElementById(READER_ID);
    if (el) el.innerHTML = "";
  }, []);

  const cleanupScanner = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    setTorchOn(false);
    setTorchSupported(false);
    setControlMessage(null);
    if (!scanner) {
      clearReaderElement();
      return;
    }
    try {
      if (scanner.isScanning) {
        await scanner.stop();
      }
    } catch {
      /* scanner may never have started */
    }
    try {
      await scanner.clear();
    } catch {
      /* ignore */
    }
    clearReaderElement();
  }, [clearReaderElement]);

  const resolveScanInput = useCallback(
    (input: string): string | null => {
      const parsed = parseScannedArticleQr(input, catalog.slug);
      switch (parsed.kind) {
        case "sku":
          setManualError(null);
          return parsed.sku;
        case "foreign_url":
          setManualError(
            "Dieser QR gehört nicht zu unserem Katalog (falsche Domain)."
          );
          return null;
        case "wrong_catalog":
          setManualError(
            `Dieser QR gehört zu einem anderen Katalog (${parsed.scannedSlug}).`
          );
          return null;
        case "invalid":
        default:
          setManualError(
            "Ungültiger Artikel-QR. Erwartet: Artikelnummer oder Link zu /c/…/article/…"
          );
          return null;
      }
    },
    [catalog.slug]
  );

  const goToConfigure = useCallback(
    (sku: string) => {
      const now = Date.now();
      if (
        lastScanRef.current?.sku === sku &&
        now - lastScanRef.current.at < SCAN_COOLDOWN_MS
      ) {
        return;
      }
      lastScanRef.current = { sku, at: now };

      setCatalogSession(catalog.slug);
      markArticleScanned(sku);
      void cleanupScanner();
      setScannerOpen(false);
      setStatus("idle");
      router.push(`/c/${catalog.slug}/article/${encodeURIComponent(sku)}`);
    },
    [catalog.slug, cleanupScanner, router]
  );

  const validateAndGo = useCallback(
    async (sku: string) => {
      if (processingRef.current) return;

      setManualError(null);
      setLookupLoading(true);
      processingRef.current = true;
      try {
        const result = await requestScanGrant(catalog.slug, sku);
        if (!result.ok) {
          setManualError(
            result.status === 404
              ? `Artikel ${sku} wurde im Shop nicht gefunden.`
              : "Artikel konnte nicht geladen werden. Bitte erneut versuchen."
          );
          return;
        }
        goToConfigure(sku);
      } catch {
        setManualError(
          "Verbindung zum Shop fehlgeschlagen. Bitte erneut versuchen."
        );
      } finally {
        processingRef.current = false;
        setLookupLoading(false);
      }
    },
    [catalog.slug, goToConfigure]
  );

  const handleScanSuccess = useCallback(
    (decodedText: string) => {
      const sku = resolveScanInput(decodedText);
      if (!sku) return;
      void validateAndGo(sku);
    },
    [resolveScanInput, validateAndGo]
  );

  handleScanSuccessRef.current = handleScanSuccess;

  const closeScanner = useCallback(async () => {
    await cleanupScanner();
    setScannerOpen(false);
    setStatus("idle");
  }, [cleanupScanner]);

  const focusManualEntry = useCallback(async () => {
    await closeScanner();
    window.requestAnimationFrame(() => {
      document.getElementById("landing-sku")?.focus();
    });
  }, [closeScanner]);

  const refreshTorchSupport = useCallback(() => {
    const scanner = scannerRef.current;
    if (!scanner) {
      setTorchSupported(false);
      return;
    }
    try {
      const feature = scanner.getRunningTrackCameraCapabilities().torchFeature();
      setTorchSupported(feature.isSupported());
      return;
    } catch {
      /* fall through */
    }
    try {
      const caps = scanner.getRunningTrackCapabilities() as MediaTrackCapabilities & {
        torch?: boolean;
      };
      setTorchSupported(Boolean(caps.torch));
    } catch {
      setTorchSupported(false);
    }
  }, []);

  const startCamera = useCallback(
    async (options?: {
      deviceId?: string;
      facingMode?: "user" | "environment";
    }) => {
      setCameraError(null);
      setControlMessage(null);
      setStatus("starting");
      await cleanupScanner();

      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });

      try {
        const { Html5Qrcode } = await import("html5-qrcode");

        let ids = cameraIds;
        if (ids.length === 0) {
          try {
            const cameras = await Html5Qrcode.getCameras();
            ids = cameras.map((c) => c.id);
            setCameraIds(ids);
          } catch {
            ids = [];
            setCameraIds([]);
          }
        }

        const scanner = new Html5Qrcode(READER_ID);
        scannerRef.current = scanner;

        const nextFacing = options?.facingMode ?? facingModeRef.current;
        facingModeRef.current = nextFacing;
        setFacingMode(nextFacing);

        const cameraConfig =
          options?.deviceId ??
          (ids.length > 0
            ? ids[cameraIndexRef.current % ids.length]
            : ({ facingMode: nextFacing } as MediaTrackConstraints));

        await scanner.start(
          cameraConfig,
          {
            fps: 10,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const side = Math.min(viewfinderWidth, viewfinderHeight) * 0.7;
              return { width: side, height: side };
            },
            aspectRatio: 1.333,
          },
          (text) => handleScanSuccessRef.current(text),
          () => {}
        );

        refreshTorchSupport();
        setStatus("scanning");
      } catch {
        scannerRef.current = null;
        clearReaderElement();
        setStatus("idle");
        setScannerOpen(false);
        setCameraError(
          "Kamera auf diesem Gerät nicht verfügbar. Bitte Bestellnummer manuell eingeben."
        );
      }
    },
    [cameraIds, cleanupScanner, clearReaderElement, refreshTorchSupport]
  );

  useEffect(() => {
    if (!scannerOpen) return;

    let cancelled = false;

    void (async () => {
      await startCamera();
      if (cancelled) {
        await cleanupScanner();
      }
    })();

    return () => {
      cancelled = true;
      void cleanupScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scannerOpen]);

  useEffect(() => {
    setCatalogSession(catalog.slug);
  }, [catalog.slug]);

  async function toggleTorch() {
    const scanner = scannerRef.current;
    if (!scanner || status !== "scanning") return;

    const next = !torchOn;
    try {
      const feature = scanner.getRunningTrackCameraCapabilities().torchFeature();
      if (feature.isSupported()) {
        await feature.apply(next);
        setTorchOn(next);
        setTorchSupported(true);
        setControlMessage(null);
        return;
      }
    } catch {
      /* try constraints fallback */
    }

    try {
      await scanner.applyVideoConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
      setTorchSupported(true);
      setControlMessage(null);
    } catch {
      setTorchSupported(false);
      setControlMessage("Taschenlampe wird von dieser Kamera nicht unterstützt.");
    }
  }

  async function switchCamera() {
    if (status !== "scanning" && status !== "starting") return;
    setControlMessage(null);

    if (cameraIds.length >= 2) {
      cameraIndexRef.current = (cameraIndexRef.current + 1) % cameraIds.length;
      await startCamera({ deviceId: cameraIds[cameraIndexRef.current] });
      return;
    }

    const nextFacing = facingModeRef.current === "user" ? "environment" : "user";
    await startCamera({ facingMode: nextFacing });
  }

  function submitManual() {
    const raw = manualSku.trim();
    if (!raw) {
      setManualError("Bitte Bestellnummer eingeben (z. B. VA-170520).");
      return;
    }
    const sku = resolveScanInput(raw);
    if (!sku) return;
    void validateAndGo(sku);
  }

  return (
    <CatalogAppShell
      catalog={catalog}
      brandSubtitle={brandSubtitle}
      brandBadge=""
      unifiedCard
    >
      {scannerOpen ? (
        <div className="landing-scanner-page">
          <div className="landing-scanner-layout">
            <div className="landing-scanner-stage" data-facing={facingMode}>
              <div id={READER_ID} className="landing-scanner-reader" />

              <div className="landing-scanner-overlay">
                <div className="landing-scanner-topbar">
                  <button
                    type="button"
                    className="landing-scanner-round-btn"
                    onClick={() => void closeScanner()}
                    aria-label="Scanner schließen"
                  >
                    <CloseIcon />
                  </button>
                  <h1 className="landing-scanner-topbar-title">
                    QR-Code scannen
                  </h1>
                  <button
                    type="button"
                    className={`landing-scanner-round-btn${torchOn ? " is-active" : ""}`}
                    onClick={() => void toggleTorch()}
                    disabled={status !== "scanning"}
                    aria-pressed={torchOn}
                    aria-label={
                      torchOn ? "Licht ausschalten" : "Licht einschalten"
                    }
                    title="Licht"
                  >
                    <TorchIcon />
                  </button>
                </div>

                <div className="landing-scanner-copy">
                  <p className="landing-scanner-headline">
                    Halten Sie den QR-Code in den Rahmen.
                  </p>
                  <p className="landing-scanner-subline landing-scanner-subline-desktop">
                    Der Artikel öffnet sich automatisch, sobald der Code erkannt
                    ist.
                  </p>
                  <p className="landing-scanner-subline landing-scanner-subline-mobile">
                    Der Artikel öffnet sich automatisch.
                  </p>
                </div>

                <div className="landing-scanner-viewport">
                  <div className="landing-scanner-reticle" aria-hidden>
                    <span className="landing-scanner-corner landing-scanner-corner-tl" />
                    <span className="landing-scanner-corner landing-scanner-corner-tr" />
                    <span className="landing-scanner-corner landing-scanner-corner-bl" />
                    <span className="landing-scanner-corner landing-scanner-corner-br" />
                    <span className="landing-scanner-laser" />
                  </div>
                </div>

                <div className="landing-scanner-controls">
                  <button
                    type="button"
                    className={`landing-scanner-round-btn${torchOn ? " is-active" : ""}`}
                    onClick={() => void toggleTorch()}
                    disabled={status !== "scanning"}
                    aria-pressed={torchOn}
                    aria-label={
                      torchOn ? "Licht ausschalten" : "Licht einschalten"
                    }
                    title="Licht"
                  >
                    <TorchIcon />
                  </button>

                  <button
                    type="button"
                    className="landing-scanner-round-btn landing-scanner-flip-btn"
                    onClick={() => void switchCamera()}
                    disabled={status !== "scanning"}
                    aria-label="Kamera wechseln"
                    title="Kamera wechseln"
                  >
                    <SwitchCameraIcon />
                  </button>
                </div>

                <div className="landing-scanner-mobile-actions">
                  <button
                    type="button"
                    className="landing-scanner-alt-btn"
                    onClick={() => void focusManualEntry()}
                  >
                    <ArticleListIcon />
                    Nummer stattdessen eingeben
                  </button>
                  <p className="landing-scanner-tips-compact">
                    Abstand 15 bis 25 cm, Seite flach halten, bei Dunkelheit
                    Licht einschalten.
                  </p>
                  {status === "starting" ? (
                    <p className="landing-scanner-status">Kamera startet…</p>
                  ) : null}
                  {controlMessage ? (
                    <p className="landing-scanner-control-msg" role="status">
                      {controlMessage}
                    </p>
                  ) : null}
                  {manualError ? (
                    <p className="geo-warn mt-2 text-center">{manualError}</p>
                  ) : null}
                </div>

                {controlMessage ? (
                  <p
                    className="landing-scanner-control-msg landing-scanner-control-msg-desktop"
                    role="status"
                  >
                    {controlMessage}
                  </p>
                ) : null}
              </div>
            </div>

            <aside className="landing-scanner-sidebar">
              <h1 className="landing-scanner-sidebar-title">QR-Code scannen</h1>
              <p className="landing-scanner-sidebar-text">
                Der Code steht neben dem Produkt im Katalog. Das Tablet erkennt
                ihn auch schräg – einfach ruhig in den Rahmen halten.
              </p>

              <div className="landing-scanner-tips">
                <h2 className="landing-scanner-tips-title">
                  Tipps bei Problemen
                </h2>
                <ul className="landing-scanner-tips-list">
                  {SCAN_TIPS.map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                className="landing-scanner-alt-btn"
                onClick={() => void focusManualEntry()}
              >
                <ArticleListIcon />
                Nummer stattdessen eingeben
              </button>

              <button
                type="button"
                className="landing-scanner-close-link"
                onClick={() => void closeScanner()}
              >
                Scanner beenden
              </button>

              <p className="landing-scanner-help">
                Kamerazugriff wurde abgelehnt? In den Tablet-Einstellungen unter
                Safari oder Chrome die Kamera für diese Seite erlauben, oder
                einfach die Bestellnummer eingeben.
              </p>

              {manualError ? (
                <p className="geo-warn mt-3">{manualError}</p>
              ) : null}
              {status === "starting" ? (
                <p className="landing-scanner-status">Kamera startet…</p>
              ) : null}
            </aside>
          </div>
        </div>
      ) : (
        <div className="landing-page">
          <div className="landing-intro">
            <div className="landing-issue-row">
              <p className="landing-issue">{landingIssue}</p>
              <div className="landing-catalog-badge" role="status">
                <CheckIcon />
                <span>Katalog erkannt</span>
              </div>
            </div>
            <div className="landing-intro-copy">
              <h1 className="landing-title">Artikel aufrufen</h1>
              <p className="landing-description">
                Scannen Sie den QR-Code neben einem Produkt oder geben Sie die
                Bestellnummer ein.
              </p>
            </div>
          </div>

          <div className="landing-options">
            <section
              className="landing-option-card landing-option-card-qr"
              aria-label="QR-Code scannen"
            >
              <div className="landing-option-header">
                <div className="landing-option-icon" aria-hidden>
                  <QrCodeIcon />
                </div>
                <div className="min-w-0">
                  <h2 className="landing-option-title">QR-Code scannen</h2>
                  <p className="landing-option-subtitle">
                    Schnellster Weg: QR-Code neben dem Produkt im Katalog.
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="cart-btn-primary landing-cta"
                onClick={() => {
                  setCameraError(null);
                  setManualError(null);
                  setScannerOpen(true);
                }}
              >
                <CameraIcon />
                Kamera öffnen
              </button>

              {cameraError ? (
                <p className="geo-warn mt-3">{cameraError}</p>
              ) : null}

              <p className="landing-option-hint">
                Beim ersten Mal fragt das Tablet nach der Kamerafreigabe. Ohne
                Freigabe nutzen Sie die Bestellnummer.
              </p>
            </section>

            <section
              className="landing-option-card landing-option-card-manual"
              aria-label="Bestellnummer eingeben"
            >
              <div className="landing-option-header">
                <div className="landing-option-icon" aria-hidden>
                  <ArticleListIcon />
                </div>
                <div className="min-w-0">
                  <h2 className="landing-option-title">
                    Bestellnummer eingeben
                  </h2>
                  <p className="landing-option-subtitle">
                    Steht neben jedem Produkt im Katalog, zum Beispiel
                    VA-170520.
                  </p>
                </div>
              </div>

              <form
                className="landing-manual-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitManual();
                }}
              >
                <label className="landing-manual-label" htmlFor="landing-sku">
                  Bestellnummer
                </label>
                <div className="landing-manual-row">
                  <input
                    id="landing-sku"
                    type="text"
                    value={manualSku}
                    onChange={(e) => {
                      setManualSku(e.target.value);
                      if (manualError) setManualError(null);
                    }}
                    placeholder="z. B. VA-170520"
                    className="input-field"
                    autoComplete="off"
                  />
                  <button
                    type="submit"
                    className="landing-submit-btn"
                    disabled={lookupLoading}
                  >
                    {lookupLoading ? "Lädt…" : "Anzeigen"}
                  </button>
                </div>
              </form>

              <p className="landing-option-hint">
                Groß-/Kleinschreibung, Leerzeichen und Bindestriche spielen
                keine Rolle.
              </p>

              {manualError ? (
                <p className="geo-warn mt-3">{manualError}</p>
              ) : null}
            </section>
          </div>

          <section
            className="landing-steps"
            aria-labelledby="landing-steps-title"
          >
            <h2 id="landing-steps-title" className="landing-steps-title">
              So funktioniert&apos;s
            </h2>
            <ol className="landing-steps-list">
              {STEPS.map((step, index) => (
                <li key={step.desktop} className="landing-step">
                  <span className="landing-step-number" aria-hidden>
                    {index + 1}
                  </span>
                  <span className="landing-step-text landing-step-text-desktop">
                    {step.desktop}
                  </span>
                  <span className="landing-step-text landing-step-text-mobile">
                    {step.mobile}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <div className="landing-info-bar">
            <InfoIcon />
            <p>
              QR-Code nicht lesbar? Die Bestellnummer führt zum selben Artikel.
            </p>
          </div>
        </div>
      )}
    </CatalogAppShell>
  );
}
