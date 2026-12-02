import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { getJson } from "../getJson";
import { stationName } from "../statuses";

type UnitRow = {
  id: number;
  unitCode: string;
  trf: string;
  assembler: string;
  status: string;
};

type ItemResult = {
  no: number;
  text: string;
  result: string | null;
};

type Details = {
  outcome?: string;
  reason?: string;
  to?: string;
  items?: ItemResult[];
  comment?: string | null;
  simNumber?: number | null;
  slotKey?: string;
  isSpare?: boolean;
  mode?: string;
  verdict?: string;
  remarks?: string | null;
  replacedBy?: string;
  replacedUnitCode?: string | null;
};

type EventRow = {
  id: number;
  at: string;
  type: string;
  station: string | null;
  username: string | null;
  details: Details;
};

type UnitDetail = {
  unit: UnitRow & {
    holder: string | null;
    holderStation: string | null;
    ffsSimNumber?: number | null;
    ffsSlotKey?: string | null;
    ffsState?: string | null;
  };
  events: EventRow[];
};

/* ============================================================================
   Self-Contained QR Code SVG Encoder (Versions 1–4, Byte Mode, Level L)
   ============================================================================ */
const QR_VERSIONS = [
  { version: 1, size: 21, dataBytes: 19, ecBytes: 7, align: [] as number[] },
  { version: 2, size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
  { version: 3, size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
  { version: 4, size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(data.length + ecCount);
  rem.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = rem[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        rem[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return rem.slice(data.length);
}

function buildQrSvgData(text: string): { size: number; path: string } {
  const bytes = new TextEncoder().encode(text);
  const cfg =
    QR_VERSIONS.find((v) => bytes.length + 2 <= v.dataBytes) ??
    QR_VERSIONS[QR_VERSIONS.length - 1];
  const payload = bytes.slice(0, cfg.dataBytes - 2);

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  pushBits(0, Math.min(4, cfg.dataBytes * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(cfg.dataBytes);
  for (let i = 0; i < bits.length / 8; i++) {
    let byte = 0;
    for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i * 8 + b];
    codewords[i] = byte;
  }
  const pads = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < cfg.dataBytes; i++, p ^= 1) {
    codewords[i] = pads[p];
  }

  const ec = rsComputeEc(codewords, cfg.ecBytes);
  const allBytes = new Uint8Array(codewords.length + ec.length);
  allBytes.set(codewords);
  allBytes.set(ec, codewords.length);

  const size = cfg.size;
  const modules: (boolean | null)[][] = Array.from({ length: size }, () =>
    Array<boolean | null>(size).fill(null),
  );
  const reserved: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false),
  );

  const setFixed = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r][c] = dark;
      reserved[r][c] = true;
    }
  };

  const placeFinder = (row: number, col: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const inBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const inCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setFixed(row + r, col + c, inOuter && (inBorder || inCore));
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  if (cfg.align.length > 0) {
    const center = cfg.align[cfg.align.length - 1];
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const dark =
          Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
        setFixed(center + r, center + c, dark);
      }
    }
  }

  for (let i = 8; i < size - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  setFixed(4 * cfg.version + 9, 8, true);
  for (let i = 0; i <= 8; i++) {
    if (!reserved[8][i]) reserved[8][i] = true;
    if (!reserved[i][8]) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    if (i < 7) reserved[size - 1 - i][8] = true;
  }

  let bitIdx = 0;
  const totalBits = allBytes.length * 8;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (!reserved[r][c]) {
          const rawBit =
            bitIdx < totalBits
              ? ((allBytes[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1
              : false;
          bitIdx++;
          const mask = (r + c) % 2 === 0;
          modules[r][c] = rawBit !== mask;
        }
      }
    }
    upward = !upward;
  }

  const fmt = 0x77c4;
  for (let i = 0; i < 6; i++) modules[8][i] = ((fmt >> (14 - i)) & 1) === 1;
  modules[8][7] = ((fmt >> 8) & 1) === 1;
  modules[8][8] = ((fmt >> 7) & 1) === 1;
  modules[7][8] = ((fmt >> 6) & 1) === 1;
  for (let i = 0; i < 6; i++) modules[5 - i][8] = ((fmt >> i) & 1) === 1;

  for (let i = 0; i < 8; i++) {
    modules[8][size - 1 - i] = ((fmt >> i) & 1) === 1;
  }
  for (let i = 0; i < 7; i++) {
    modules[size - 1 - i][8] = ((fmt >> (14 - i)) & 1) === 1;
  }

  let path = "";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        path += `M${c},${r}h1v1h-1z`;
      }
    }
  }
  return { size, path };
}

/* ============================================================================
   Helpers
   ============================================================================ */
function formatDestination(to?: string): string {
  if (!to) return "";
  const cleaned = to.replace(/^(awaiting|in)\s+/i, "").trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : to;
}

function describe(e: EventRow): string {
  const st = stationName(e.station);
  if (e.type === "OPENED") return `Opened at ${st}`;
  if (e.type === "SENT") {
    const verdict = e.details.outcome === "pass" ? "Passed" : "Failed";
    const dest = formatDestination(e.details.to);
    return dest ? `${verdict} at ${st}, sent to ${dest}` : `${verdict} at ${st}`;
  }
  if (e.type === "PUT_BACK") {
    const dest = formatDestination(e.details.to);
    return dest
      ? `Put back at ${st} (${e.details.reason}), returned to ${dest}`
      : `Put back at ${st} (${e.details.reason})`;
  }
  if (e.type === "FFS_ASSIGNED") {
    return e.details.isSpare
      ? "Assigned as FFS Spare"
      : `Assigned to Flight Sim #${e.details.simNumber} (${e.details.slotKey ?? ""})`;
  }
  if (e.type === "FFS_INSTALLED") {
    const verb = e.details.mode === "replaced" ? "Installed (replacement)" : "Installed";
    return `${verb} in Flight Sim #${e.details.simNumber} (${e.details.slotKey ?? ""})`;
  }
  if (e.type === "FFS_REPLACED") {
    return `Replaced in Flight Sim #${e.details.simNumber}${e.details.replacedBy ? ` by ${e.details.replacedBy}` : ""}`;
  }
  if (e.type === "FFS_TESTED") {
    const v = e.details.verdict === "pass" ? "Pass" : "Replace";
    return `FFS Testing (Sim #${e.details.simNumber}): ${v}`;
  }
  if (e.type === "FFS_PASSED") {
    return `Flight Sim #${e.details.simNumber} passed FFS Testing`;
  }
  return e.type;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function parseUnitCode(unitCode: string, fallbackId: number) {
  const parts = unitCode.split("/");
  if (parts.length >= 3) {
    return {
      po: parts[0],
      productCode: parts[1],
      unitNumber: parts[2].padStart(3, "0"),
    };
  }
  return {
    po: "—",
    productCode: unitCode || "—",
    unitNumber: String(fallbackId).padStart(3, "0"),
  };
}

function getAssessmentColor(passed: number, total: number): string {
  if (total <= 0) return "#7D838D";
  const ratio = Math.max(0, Math.min(1, passed / total));

  const red = [166, 82, 82];
  const yellow = [165, 155, 66];
  const green = [91, 154, 83];

  const [from, to, t] =
    ratio < 0.5
      ? [red, yellow, ratio / 0.5]
      : [yellow, green, (ratio - 0.5) / 0.5];

  const r = Math.round(from[0] + (to[0] - from[0]) * t);
  const g = Math.round(from[1] + (to[1] - from[1]) * t);
  const b = Math.round(from[2] + (to[2] - from[2]) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

/* ============================================================================
   Component
   ============================================================================ */
export default function UnitHistoryScreen() {
  const [params, setParams] = useSearchParams();
  const id = params.get("id");

  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UnitRow[] | null>(null);
  const [detail, setDetail] = useState<UnitDetail | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);

  // Load the history whenever a unit is chosen (the unit's id is in the address).
  useEffect(() => {
    if (!id) {
      setDetail(null);
      setSelectedEventId(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    getJson<UnitDetail>(`/api/reports/unit/${encodeURIComponent(id)}`).then(
      (res) => {
        if (cancelled) return;
        setLoading(false);
          if (res.ok) {
          setDetail(res.data);
          // Open the most recent event that has a checklist, so the panel is not empty.
          const latest = [...res.data.events]
            .reverse()
            .find((ev) => (ev.details.items?.length ?? 0) > 0);
          setSelectedEventId(latest ? latest.id : null);
          setNotFound(false);
        } else {
          setDetail(null);
          setSelectedEventId(null);
          setNotFound(true);
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [id]);

  // Original scanning/search mechanism: sends scanned/typed value straight to /api/reports/units
  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;

    setQuery("");
    setLoading(true);
    setNotFound(false);

    const res = await getJson<{ units: UnitRow[] }>(
      `/api/reports/units?q=${encodeURIComponent(q)}`,
    );

    if (!res.ok) {
      setLoading(false);
      setResults(null);
      setDetail(null);
      setSelectedEventId(null);
      setNotFound(true);
      inputRef.current?.focus();
      return;
    }

    const units = res.data.units;

    if (units.length === 1) {
      setLoading(false);
      setResults(null);
      setNotFound(false);
      setParams({ id: String(units[0].id) });
      inputRef.current?.focus();
      return;
    }

    const exact = units.find(
      (u) => u.unitCode.toLowerCase() === q.toLowerCase(),
    );
    if (exact) {
      setLoading(false);
      setResults(null);
      setNotFound(false);
      setParams({ id: String(exact.id) });
      inputRef.current?.focus();
      return;
    }

    if (units.length > 1) {
      setLoading(false);
      setDetail(null);
      setSelectedEventId(null);
      setNotFound(false);
      setResults(units);
      setParams({});
      inputRef.current?.focus();
      return;
    }

    // Fallback for TRF-Unit No. format (e.g., 1915-001)
    const trfUnitMatch = q.match(/^([A-Za-z0-9]+)-(\d+)$/);
    if (trfUnitMatch) {
      const trf = trfUnitMatch[1];
      const unitNo = parseInt(trfUnitMatch[2], 10);
      const paddedUnit = String(unitNo).padStart(3, "0");
      const trfRes = await getJson<{ units: UnitRow[] }>(
        `/api/reports/trf/${encodeURIComponent(trf)}`,
      );
      if (trfRes.ok) {
        const match = trfRes.data.units.find((u) => {
          const info = parseUnitCode(u.unitCode, u.id);
          return (
            info.unitNumber === paddedUnit ||
            parseInt(info.unitNumber, 10) === unitNo
          );
        });
        if (match) {
          setLoading(false);
          setResults(null);
          setNotFound(false);
          setParams({ id: String(match.id) });
          inputRef.current?.focus();
          return;
        }
      }
    }

    setLoading(false);
    setResults(null);
    setDetail(null);
    setSelectedEventId(null);
    setNotFound(true);
    inputRef.current?.focus();
  }

  function choose(unitId: number) {
    setResults(null);
    setNotFound(false);
    setParams({ id: String(unitId) });
    inputRef.current?.focus();
  }

  function handleClear() {
    setQuery("");
    setResults(null);
    setDetail(null);
    setSelectedEventId(null);
    setNotFound(false);
    setParams({});
    inputRef.current?.focus();
  }

  const labelMeta = useMemo(() => {
    if (!detail) return null;
    const parsed = parseUnitCode(detail.unit.unitCode, detail.unit.id);
    const qr = buildQrSvgData(detail.unit.unitCode);
    return {
      ...parsed,
      trf: detail.unit.trf,
      qr,
    };
  }, [detail]);

  const selectedEvent = useMemo(() => {
    if (!detail || selectedEventId === null) return null;
    return detail.events.find((ev) => ev.id === selectedEventId) ?? null;
  }, [detail, selectedEventId]);

  const checklistItems = selectedEvent?.details.items ?? [];
  const totalChecklistCount = checklistItems.length;
  const passedChecklistCount = checklistItems.filter(
    (item) => item.result === "pass",
  ).length;

  const hasChecklist = Boolean(selectedEvent && totalChecklistCount > 0);
  const assessmentBg = hasChecklist
    ? getAssessmentColor(passedChecklistCount, totalChecklistCount)
    : "#7D838D";

  const hasMultiResults = Boolean(results && results.length > 1);

  const bannerState = loading
    ? "idle"
    : notFound
      ? "error"
      : detail || hasMultiResults
        ? "found"
        : "idle";

  const bannerText = loading
    ? "Looking up unit…"
    : notFound
      ? "Unit not found"
      : detail
        ? "Unit found"
        : hasMultiResults
          ? `${results!.length} units found`
          : "Scan QR or enter TRF-Unit No. (e.g., 1915-001)";

  return (
    <div className="uh-bento">
      {/* ====================================================================
          LEFT COLUMN: Search Card (Top) + Timeline Card (Bottom)
          ==================================================================== */}
      <div className="uh-left-col">
        {/* Top-Left: Unit History Lookup Card */}
        <div className="card uh-search-card">
          <h2 className="uh-card-heading">Unit History</h2>

          <form className="uh-search-row" onSubmit={handleSearch}>
            <input
              ref={inputRef}
              id="history-search"
              type="text"
              className="uh-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Scan a label or search"
              autoComplete="off"
              autoFocus
            />
            <button type="submit" className="uh-btn uh-lookup-btn">
              Look Up
            </button>
            <button
              type="button"
              className="uh-btn uh-clear-btn"
              onClick={handleClear}
            >
              Clear
            </button>
          </form>

          <div
            className={`uh-status-banner ${
              bannerState === "found"
                ? "is-found"
                : bannerState === "error"
                  ? "is-error"
                  : ""
            }`}
            role="status"
          >
            {bannerText}
          </div>
        </div>

        {/* Bottom-Left: Timeline Card */}
        <div className="card uh-timeline-card">
          <h3 className="uh-timeline-title">
            {hasMultiResults ? "Matching Units" : "Timeline"}
          </h3>

          {loading && !detail ? (
            <div className="uh-empty-state">Loading unit history…</div>
          ) : hasMultiResults ? (
            <>
              <div className="uh-timeline-head">
                <span>Unit</span>
                <span>TRF</span>
                <span>Assembler</span>
                <span>Status</span>
              </div>

              <div className="uh-timeline-body">
                {results!.map((u, index) => {
                  const isBlue = index % 2 === 1;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      className="uh-timeline-row"
                      onClick={() => choose(u.id)}
                    >
                      <span className="uh-action-cell">
                        <span
                          className={`uh-tl-bar ${
                            isBlue ? "is-blue" : "is-gray"
                          }`}
                        />
                        <span className="uh-action-text">{u.unitCode}</span>
                      </span>
                      <span>{u.trf}</span>
                      <span>{u.assembler || "—"}</span>
                      <span>{u.status}</span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : !detail ? null : detail.events.length === 0 ? (
            <div className="uh-empty-state">
              Nothing has happened to this unit yet.
            </div>
          ) : (
            <>
              <div className="uh-timeline-head">
                <span>Action</span>
                <span>User</span>
                <span>Date</span>
                <span>Time</span>
              </div>

              <div className="uh-timeline-body">
                {detail.events.map((ev, index) => {
                  const isSelected = ev.id === selectedEventId;
                  const isBlue = index % 2 === 1;

                  return (
                    <button
                      key={ev.id}
                      type="button"
                      className={`uh-timeline-row ${
                        isSelected ? "is-selected" : ""
                      }`}
                      onClick={() =>
                        setSelectedEventId((prev) =>
                          prev === ev.id ? null : ev.id,
                        )
                      }
                    >
                      <span className="uh-action-cell">
                        <span
                          className={`uh-tl-bar ${
                            isBlue ? "is-blue" : "is-gray"
                          } ${isSelected ? "is-active" : ""}`}
                        />
                        <span className="uh-action-text">{describe(ev)}</span>
                      </span>
                      <span className="uh-tl-shift">{ev.username || "—"}</span>
                      <span className="uh-tl-shift">{formatDate(ev.at)}</span>
                      <span className="uh-tl-shift">{formatTime(ev.at)}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* ====================================================================
          RIGHT COLUMN: Label Preview Card (Top) + Status Checklist Card (Bottom)
          ==================================================================== */}
      <div className="uh-right-col">
        {/* Top-Right: Label Preview Card */}
        <div className="card uh-preview-card">
          <h3 className="uh-preview-title">Label Preview</h3>

          <div className="uh-preview-stage">
            {!labelMeta ? (
              <div className="uh-qr-placeholder" aria-hidden="true" />
            ) : (
              <div className="uh-preview-live">
                <div className="uh-qr-box">
                  <svg
                    viewBox={`0 0 ${labelMeta.qr.size} ${labelMeta.qr.size}`}
                    shapeRendering="crispEdges"
                    aria-label={`QR code for ${detail?.unit.unitCode}`}
                  >
                    <rect
                      width={labelMeta.qr.size}
                      height={labelMeta.qr.size}
                      fill="#FFFFFF"
                    />
                    <path d={labelMeta.qr.path} fill="#000000" />
                  </svg>
                </div>

                <div className="uh-preview-meta">
                  <div className="uh-preview-wip">{labelMeta.productCode}</div>
                  <div className="uh-preview-line">PO {labelMeta.po}</div>
                  <div className="uh-preview-line">TRF {labelMeta.trf}</div>
                  <div className="uh-preview-line">
                    No. {labelMeta.unitNumber}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom-Right: Status & Checklist Panel */}
{/* Bottom-Right: Status & Checklist Panel */}
        <div className="card uh-status-card">
            {detail && (
            <div className="uh-unit-summary">
              <div>
                <span className="uh-status-label">Current status</span>{" "}
                <strong>{detail.unit.status}</strong>
              </div>
              <div>
                <span className="uh-status-label">Assembler</span>{" "}
                <strong>{detail.unit.assembler || "—"}</strong>
              </div>
              {detail.unit.ffsSimNumber && (
                <div>
                  <span className="uh-status-label">Flight Sim</span>{" "}
                  <strong>
                    Sim #{detail.unit.ffsSimNumber} ({detail.unit.ffsSlotKey})
                  </strong>
                </div>
              )}
              {detail.unit.holder && (
                <div>
                  <span className="uh-status-label">Open now</span>{" "}
                  <strong>
                    {detail.unit.holder} at {stationName(detail.unit.holderStation)}
                  </strong>
                </div>
              )}
            </div>
          )}
          <div className="uh-status-head">
            <span className="uh-status-action">
              {selectedEvent ? describe(selectedEvent) : ""}
            </span>

            <div className="uh-status-right">
              <span className="uh-status-label">Status</span>
              <span
                className="uh-assessment-pill"
                style={{ backgroundColor: assessmentBg }}
              >
                {hasChecklist
                  ? `${passedChecklistCount} / ${totalChecklistCount}`
                  : ""}
              </span>
            </div>
          </div>
          {detail && !selectedEvent && (
            <div className="uh-empty-state">
              Click an event in the timeline to see its checklist.
            </div>
          )}

          {selectedEvent && (
            <div className="uh-checklist-body">
              {(selectedEvent.details.comment || selectedEvent.details.remarks) && (
                <div className="uh-status-comment">
                  <strong>{selectedEvent.details.remarks ? "Remarks:" : "Comment:"}</strong>{" "}
                  {selectedEvent.details.remarks || selectedEvent.details.comment}
                </div>
              )}

              {checklistItems.length === 0 ? (
                <div className="uh-empty-state">
                  No checklist recorded for this event.
                </div>
              ) : (
                checklistItems.map((item) => {
                  const isPass = item.result === "pass";
                  const isFail = item.result === "fail";
                  return (
                    <div key={item.no} className="uh-check-row">
                      <span className="uh-check-text">
                        {item.no}. {item.text}
                      </span>
                      <span
                        className={`uh-check-badge ${
                          isPass
                            ? "is-pass"
                            : isFail
                              ? "is-fail"
                              : "is-unmarked"
                        }`}
                      >
                        {isPass
                          ? "Passed"
                          : isFail
                            ? "Failed"
                            : "Not marked"}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}