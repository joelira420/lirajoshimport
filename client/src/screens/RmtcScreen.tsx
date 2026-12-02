import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { flushSync } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import type { Trf } from "../types";
import LabelPreview from "../components/LabelPreview";
import PrintSheets from "../components/PrintSheets";
import type { CompiledLabelItem } from "../components/PrintSheets";
import { formatProductNumber, numberRange, qrPayload } from "../unitCode";

const MAX_COMPILER = 70;

export default function RmtcScreen() {
  const [trfInput, setTrfInput] = useState("");
  const [trf, setTrf] = useState<Trf | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Controls whether the QR preview and Reprint panel are revealed
  const [qrRevealed, setQrRevealed] = useState(false);
  const [alreadyExisting, setAlreadyExisting] = useState(false);

  // Reprint panel & preview unit selection
  const [reprintMode, setReprintMode] = useState<"all" | "choose">("all");
  const [selected, setSelected] = useState<number[]>([]);
  const [previewNumber, setPreviewNumber] = useState<number | null>(null);

  // Multi-TRF Compiler state (persists across TRF lookups up to 70 labels)
  const [compiledItems, setCompiledItems] = useState<CompiledLabelItem[]>([]);
  const [compilerOpen, setCompilerOpen] = useState(false);

  // Active print queue sent to PrintSheets
  const [toPrintItems, setToPrintItems] = useState<CompiledLabelItem[]>([]);

  // Clean up the print portal as soon as the browser print dialog closes
  useEffect(() => {
    function handleAfterPrint() {
      setToPrintItems([]);
    }
    window.addEventListener("afterprint", handleAfterPrint);
    return () => window.removeEventListener("afterprint", handleAfterPrint);
  }, []);

  function showTrf(t: Trf, reveal = false, isExisting = false) {
    setTrf(t);
    setError("");
    setReprintMode("all");
    setSelected([]);
    setPreviewNumber(null);
    setToPrintItems([]);
    setQrRevealed(reveal);
    setAlreadyExisting(isExisting);
  }

  function clearAll() {
    setTrfInput("");
    setTrf(null);
    setError("");
    setReprintMode("all");
    setSelected([]);
    setPreviewNumber(null);
    setToPrintItems([]);
    setQrRevealed(false);
    setAlreadyExisting(false);
  }

  function printSingleTrfUnits(targetTrf: Trf, numbers: number[]) {
    if (numbers.length === 0) return;
    const batch = numbers.map((unitNumber) => ({ trf: targetTrf, unitNumber }));
    flushSync(() => setToPrintItems(batch));
    window.print();
  }

  function printCompiledBatch() {
    if (compiledItems.length === 0) return;
    flushSync(() => setToPrintItems(compiledItems));
    window.print();
  }

  // Step 1: Always load metadata only and keep QR hidden
  async function handleLookup(e: FormEvent) {
    e.preventDefault();
    const wanted = trfInput.trim();

    if (wanted.length !== 4) {
      setTrf(null);
      setError("TRF number must be 4 digits.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`/api/trf/${wanted}`);
      const body = await res.json();
      if (res.ok) {
        const loadedTrf = body as Trf;
        const isExisting = Boolean(loadedTrf.labelsGenerated);
        showTrf(loadedTrf, isExisting, isExisting);
      } else {
        setTrf(null);
        setError(body.error ?? "Input TRF number");
      }
    } catch {
      setTrf(null);
      setError("Cannot reach the server. Check that it is running.");
    } finally {
      setLoading(false);
    }
  }

  // Step 2: Generate new labels OR reveal existing ones without re-POSTing
  async function handleGenerate() {
    if (!trf) return;

    if (trf.labelsGenerated) {
      setQrRevealed(true);
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch(`/api/trf/${trf.trf}/generate`, {
        method: "POST",
      });
      const body = await res.json();
      if (res.ok) {
        showTrf(body as Trf, true);
      } else {
        setError(body.error ?? "Generate failed.");
      }
    } catch {
      setError("Cannot reach the server. Check that it is running.");
    } finally {
      setGenerating(false);
    }
  }

  function toggleUnit(n: number) {
    setSelected((current) =>
      current.includes(n)
        ? current.filter((x) => x !== n)
        : [...current, n].sort((a, b) => a - b),
    );
    setPreviewNumber(n);
  }

  const existingUnits =
    trf && trf.labelsGenerated && trf.firstNumber !== null && trf.lastNumber !== null
      ? numberRange(trf.firstNumber, trf.lastNumber)
      : [];

  const willCreate =
    trf && !trf.labelsGenerated && trf.nextFirstNumber !== null
      ? numberRange(trf.nextFirstNumber, trf.nextFirstNumber + trf.quantity - 1)
      : [];

  const units = qrRevealed ? existingUnits : [];
  const isReadyToShowQr = Boolean(trf && qrRevealed && units.length > 0);
  const displayRange = existingUnits.length > 0 ? existingUnits : willCreate;
  const shownNumber = isReadyToShowQr ? (previewNumber ?? units[0]) : null;
  const reprintList = reprintMode === "all" ? units : selected;

  // Compiler capacity calculations (max 70 QRs)
  const remainingSlots = MAX_COMPILER - compiledItems.length;
  const alreadyInCompiler = Boolean(
    trf && compiledItems.some((item) => item.trf.trf === trf.trf),
  );
  const exceedsCapacity = isReadyToShowQr && units.length > remainingSlots;
  const canAddToCompiler =
    isReadyToShowQr && !alreadyInCompiler && !exceedsCapacity;

  function handleAddToCompiler() {
    if (!trf || !canAddToCompiler) return;
    const newEntries: CompiledLabelItem[] = units.map((unitNumber) => ({
      trf,
      unitNumber,
    }));
    setCompiledItems((prev) => [...prev, ...newEntries]);
  }

  function removeTrfFromCompiler(trfCode: string) {
    setCompiledItems((prev) => prev.filter((item) => item.trf.trf !== trfCode));
  }

  const compiledTrfSummary = compiledItems.reduce<
    { trfCode: string; wipCode: string; count: number }[]
  >((acc, item) => {
    const existing = acc.find((g) => g.trfCode === item.trf.trf);
    if (existing) {
      existing.count += 1;
    } else {
      acc.push({
        trfCode: item.trf.trf,
        wipCode: item.trf.wipCode,
        count: 1,
      });
    }
    return acc;
  }, []);

  // End-to-end preview navigation (wraps between first and last unit)
// Bounded end-to-end preview navigation (no wrap-around)
  const currentIndex =
    isReadyToShowQr && shownNumber !== null
      ? Math.max(0, units.indexOf(shownNumber))
      : 0;
  const canGoPrev = isReadyToShowQr && currentIndex > 0;
  const canGoNext = isReadyToShowQr && currentIndex < units.length - 1;

  function handlePrevPreview() {
    if (!canGoPrev) return;
    setPreviewNumber(units[currentIndex - 1]);
  }

  function handleNextPreview() {
    if (!canGoNext) return;
    setPreviewNumber(units[currentIndex + 1]);
  }

  const minGridSlots = 20;
  const emptySlotCount = Math.max(0, minGridSlots - units.length);

  return (
    <>
      <div className="rmtc-bento">
        {/* Left Primary Card */}
        <div className="card rmtc-main-card">
          <div>
            <form onSubmit={handleLookup}>
              <label className="trf-heading" htmlFor="trf-input">
                TRF Number
              </label>
              <div className="trf-search-row">
                <input
                  id="trf-input"
                  className="trf-white-input"
                  value={trfInput}
                  onChange={(e) =>
                    setTrfInput(e.target.value.replace(/\D/g, ""))
                  }
                  maxLength={4}
                  inputMode="numeric"
                  aria-label="TRF Number"
                />
                <button
                  className="btn primary trf-lookup-btn"
                  type="submit"
                  disabled={loading}
                >
                  {loading ? "Looking up…" : "Look Up"}
                </button>
              </div>
            </form>

            <div
              className={`status-banner ${
                trf ? "found" : error ? "is-error" : ""
              }`}
            >
              {trf
                ? "Found in TRAY WIP database"
                : error || "Input a 4-digit TRF number"}
            </div>

            <dl className="meta-grid">
              <dt>PO Number</dt>
              <dd>{trf ? trf.po : ""}</dd>

              <dt>Product Code</dt>
              <dd>{trf ? trf.productCode : ""}</dd>

              <dt>Product Name</dt>
              <dd>{trf ? trf.productName : ""}</dd>

              <dt>WIP Code</dt>
              <dd>
                {trf
                  ? `${trf.wipCode} · ${
                      trf.productCode === trf.wipCode
                        ? "Standalone"
                        : "Full set"
                    }`
                  : ""}
              </dd>

              <dt>Quantity</dt>
              <dd>{trf ? trf.quantity : ""}</dd>

              <dt>Assembler</dt>
              <dd>{trf ? trf.assembler : ""}</dd>
            </dl>
          </div>

          <div>
            <div className="units-box">
              <div className="units-box-caption">
                {trf?.labelsGenerated
                  ? "Units created"
                  : "Units that will be created"}
              </div>
              <strong>
                {displayRange.length > 0
                  ? `No. ${formatProductNumber(displayRange[0])} to ${formatProductNumber(
                      displayRange[displayRange.length - 1],
                    )}`
                  : "No. --- to ---"}
              </strong>
            </div>

            <div className="rmtc-actions">
              <button
                className={`rmtc-generate-btn ${trf && !qrRevealed ? "ready" : ""}`}
                type="button"
                onClick={handleGenerate}
                disabled={!trf || qrRevealed || generating}
              >
                {generating
                  ? "Generating…"
                  : trf && alreadyExisting
                    ? `${trf.quantity} labels already exist`
                    : qrRevealed && trf
                      ? `Generated ${trf.quantity} labels`
                      : `Generate ${trf ? trf.quantity : "--"} labels`}
              </button>

              <button
                className="btn slate rmtc-sub-btn"
                type="button"
                onClick={clearAll}
              >
                Clear
              </button>
            </div>
          </div>
        </div>

        {/* Right Stacked Cards */}
        <div className="rmtc-side">
          {/* Top Right: Label Preview + Compiler Controls */}
          <div className="card rmtc-side-card">
            <div className="rmtc-side-top">
              <h3 className="card-title">Label Preview</h3>

            <div
                className="preview-stage"
                tabIndex={isReadyToShowQr ? 0 : -1}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    handlePrevPreview();
                  } else if (e.key === "ArrowRight") {
                    e.preventDefault();
                    handleNextPreview();
                  }
                }}
              >
                {isReadyToShowQr && trf && shownNumber !== null ? (
                  <>
                    {canGoPrev && (
                      <button
                        type="button"
                        className="preview-nav-btn prev"
                        onClick={handlePrevPreview}
                        title="Previous unit preview"
                        aria-label="Previous unit preview"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                          <path
                            d="M15 6l-6 6 6 6"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    )}

                    <LabelPreview
                      trf={trf}
                      unitNumber={shownNumber}
                      variant="preview"
                    />

                    {canGoNext && (
                      <button
                        type="button"
                        className="preview-nav-btn next"
                        onClick={handleNextPreview}
                        title="Next unit preview"
                        aria-label="Next unit preview"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                          <path
                            d="M9 6l6 6-6 6"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    )}
                  </>
                ) : (
                  <div className="preview-placeholder">
                    <div className="preview-qr-skeleton" />
                  </div>
                )}
              </div>
            </div>

            <div className="preview-footer compiler-footer">
              <button
                type="button"
                className={`preview-print-btn ${
                  compiledItems.length > 0 ? "active" : ""
                }`}
                onClick={() => setCompilerOpen(true)}
                title="View compiled QR labels"
              >
                View Compiler ({compiledItems.length}/{MAX_COMPILER})
              </button>

              <button
                type="button"
                className={`preview-print-btn ${
                  canAddToCompiler ? "compiler-add-ready" : ""
                }`}
                disabled={!canAddToCompiler}
                onClick={handleAddToCompiler}
                title={
                  exceedsCapacity
                    ? `Cannot add ${units.length} labels — only ${remainingSlots} of ${MAX_COMPILER} slots remaining`
                    : alreadyInCompiler
                      ? "This TRF is already in the compiler"
                      : "Add generated QR labels to compiler"
                }
              >
                {alreadyInCompiler
                  ? "Added"
                  : exceedsCapacity
                    ? `Max 70 (${remainingSlots} left)`
                    : "Add to Compiler"}
              </button>
            </div>
          </div>

          {/* Bottom Right: Reprint */}
          <div className="card rmtc-side-card">
            <div>
              <h3 className="card-title">Reprint</h3>

              <div
                className="reprint-option"
                role="checkbox"
                aria-checked={reprintMode === "all"}
                tabIndex={0}
                onClick={() => setReprintMode("all")}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") setReprintMode("all");
                }}
              >
                <span
                  className={`reprint-checkbox ${
                    isReadyToShowQr && reprintMode === "all" ? "checked" : ""
                  }`}
                />
                <span>
                  All {units.length > 0 ? units.length : "--"} Units (Default)
                </span>
              </div>

              <div
                className="reprint-option"
                role="checkbox"
                aria-checked={reprintMode === "choose"}
                tabIndex={0}
                onClick={() => setReprintMode("choose")}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter")
                    setReprintMode("choose");
                }}
              >
                <span
                  className={`reprint-checkbox ${
                    isReadyToShowQr && reprintMode === "choose" ? "checked" : ""
                  }`}
                />
                <span>Choose Units</span>
              </div>

              <div className="unit-grid-5">
                {units.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`unit-chip ${
                      selected.includes(n) ? "selected" : ""
                    }`}
                    onClick={() => {
                      if (reprintMode !== "choose") setReprintMode("choose");
                      toggleUnit(n);
                    }}
                  >
                    {formatProductNumber(n)}
                  </button>
                ))}

                {Array.from({ length: emptySlotCount }).map((_, idx) => (
                  <div key={`empty-${idx}`} className="unit-chip empty-slot" />
                ))}
              </div>
            </div>

            <div className="reprint-footer">
              <button
                type="button"
                className={`reprint-submit-btn ${
                  isReadyToShowQr && reprintList.length > 0 ? "ready" : ""
                }`}
                disabled={!isReadyToShowQr || reprintList.length === 0}
                onClick={() => trf && printSingleTrfUnits(trf, reprintList)}
              >
                {isReadyToShowQr ? "Reprint" : ""}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* View Compiler Modal (4-Column QR Grid Overlay) */}
      {compilerOpen && (
        <div
          className="compiler-overlay"
          onClick={() => setCompilerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Label Compiler"
        >
          <div
            className="compiler-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="compiler-modal-head">
              <div className="compiler-modal-title-wrap">
                <h3>
                  Label Compiler ({compiledItems.length} / {MAX_COMPILER} QRs)
                </h3>
                {compiledTrfSummary.length > 0 && (
                  <div className="compiler-batch-chips">
                    {compiledTrfSummary.map((batch) => (
                      <span key={batch.trfCode} className="compiler-batch-chip">
                        TRF {batch.trfCode} ({batch.count})
                        <button
                          type="button"
                          onClick={() => removeTrfFromCompiler(batch.trfCode)}
                          title={`Remove TRF ${batch.trfCode}`}
                          aria-label={`Remove TRF ${batch.trfCode}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="compiler-modal-actions">
                <button
                  type="button"
                  className="btn slate"
                  disabled={compiledItems.length === 0}
                  onClick={() => setCompiledItems([])}
                >
                  Clear All
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={compiledItems.length === 0}
                  onClick={printCompiledBatch}
                >
                  Print Compiled ({compiledItems.length})
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setCompilerOpen(false)}
                >
                  Close
                </button>
              </div>
            </div>

            {compiledItems.length === 0 ? (
              <div className="compiler-empty">
                No QR labels in compiler yet. Look up and generate a TRF, then
                click <strong>Add to Compiler</strong> (up to {MAX_COMPILER}{" "}
                labels).
              </div>
            ) : (
              <div className="compiler-grid-4">
                {compiledItems.map((item) => (
                  <div
                    key={`${item.trf.trf}-${item.unitNumber}`}
                    className="compiler-qr-card"
                  >
                    <div className="compiler-qr-box">
                      <QRCodeSVG
                        value={qrPayload(item.trf, item.unitNumber)}
                        size={110}
                        level="M"
                        marginSize={1}
                      />
                    </div>
                    <div className="compiler-qr-meta">
                      <div className="compiler-qr-wip">{item.trf.wipCode}</div>
                      <div>PO {item.trf.po}</div>
                      <div>TRF {item.trf.trf}</div>
                      <div>No. {formatProductNumber(item.unitNumber)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {toPrintItems.length > 0 && <PrintSheets items={toPrintItems} />}
    </>
  );
}