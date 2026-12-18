import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getJson } from "../getJson";
import { DONE_STATUSES, stationName } from "../statuses";
import { useLiveUpdates } from "../useLiveUpdates";

type TrfSummary = {
  trf: string;
  total: number;
  counts: Record<string, number>;
};

type TrfUnit = {
  id: number;
  unitCode: string;
  assembler: string;
  status: string;
  holder: string | null;
  holderStation: string | null;
  ffsSimNumber?: number | null;
};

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

// The statuses of a unit that is somewhere in the process (not first, not finished).
const IN_PROGRESS_STATUSES = [
  "In test",
  "Awaiting Clearing",
  "In Clearing",
  "Awaiting Packaging",
  "In Packaging",
  "Awaiting FFS installation",
  "FFS Installed",
];

type BadgeKey = "not-started" | "in-progress" | "repair" | "done" | "void";

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

function getStatusBadge(status: string, holder?: string | null) {
  const s = status.toLowerCase();

  if (DONE_STATUSES.includes(status) || s === "done") {
    return {
      label: s === "done" ? "Finished Goods" : status,
      className: "done",
      key: "done" as BadgeKey,
    };
  }
  if (s.includes("repair")) {
    // Someone has it open at Repair right now, or it is waiting there.
    return {
      label: holder ? "In Repair" : "Awaiting Repair",
      className: "in-repair",
      key: "repair" as BadgeKey,
    };
  }
  if (s === "not started") {
    return { label: "Not Started", className: "not-started", key: "not-started" as BadgeKey };
  }
  if (s === "void") {
    return { label: "Void", className: "not-started", key: "void" as BadgeKey };
  }
  // Awaiting Clearing, In Clearing, Awaiting Packaging, In Packaging, In test
  return { label: titleCase(status), className: "in-progress", key: "in-progress" as BadgeKey };
}

export default function TrfProgressScreen() {
  const [params, setParams] = useSearchParams();
  const selected = params.get("trf");

  const [trfs, setTrfs] = useState<TrfSummary[]>([]);
  const [trfSearch, setTrfSearch] = useState("");
  const [units, setUnits] = useState<TrfUnit[]>([]);
  const [statusFilter, setStatusFilter] = useState<
    "not-started" | "in-progress" | "repair" | "done" | null
  >(null);
  const [loadingUnits, setLoadingUnits] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    const res = await getJson<{ trfs: TrfSummary[] }>("/api/reports/trfs");
    if (res.ok) {
      setTrfs(res.data.trfs);
      setError(null);
    } else {
      setError(res.error);
    }
  }, []);

    const loadUnits = useCallback(async (trf: string, quiet = false) => {
    if (!quiet) setLoadingUnits(true);
    const res = await getJson<{ units: TrfUnit[] }>(
      `/api/reports/trf/${encodeURIComponent(trf)}`,
    );
    if (res.ok) {
      setUnits(res.data.units);
      setError(null);
    } else {
      setError(res.error);
    }
    setLoadingUnits(false);
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    setStatusFilter(null);
    if (selected) {
      loadUnits(selected);
    } else {
      setUnits([]);
    }
  }, [selected, loadUnits]);

  // Close modal when pressing Escape
  useEffect(() => {
    if (!selected) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setParams({});
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selected, setParams]);

  function refresh() {
    loadList();
    if (selected) loadUnits(selected, true);
  }

  // Update by itself when anyone saves something on any PC.
  useLiveUpdates(refresh);

  const current = trfs.find((t) => t.trf === selected);
  const totalCount = current ? current.total : units.length;
  const doneCount = current
    ? DONE_STATUSES.reduce((sum, s) => sum + (current.counts[s] ?? 0), 0)
    : units.filter((u) => getStatusBadge(u.status).key === "done").length;
  const notStartedCount = current
    ? (current.counts["Not started"] ??
      current.counts["Not Started"] ??
      units.filter((u) => getStatusBadge(u.status).key === "not-started").length)
    : units.filter((u) => getStatusBadge(u.status).key === "not-started").length;
  const repairCount = current
    ? (current.counts["In repair"] ?? current.counts["In Repair"] ?? 0)
    : units.filter((u) => getStatusBadge(u.status).key === "repair").length;
  
    const inProgressCount = current
    ? IN_PROGRESS_STATUSES.reduce((sum, s) => sum + (current.counts[s] ?? 0), 0)
    : units.filter((u) => getStatusBadge(u.status).key === "in-progress").length;

  const trimmedSearch = trfSearch.trim();
  const filteredTrfs = trimmedSearch
    ? trfs.filter((t) =>
        t.trf.toLowerCase().includes(trimmedSearch.toLowerCase()),
      )
    : trfs;

  const filteredUnits = statusFilter
    ? units.filter((u) => getStatusBadge(u.status).key === statusFilter)
    : units;

  return (
      <div className="progress-page">
      {/* Top Header Row: Title/Subtitle on Left, Refresh Button on Far Right */}
      <div className="progress-header">
        <div>
          <h2 className="progress-title">TRF Progress</h2>
          <p className="progress-subtitle">
            How far each TRF has got through the process.
          </p>
        </div>
        <button
          className="progress-refresh-btn"
          type="button"
          onClick={refresh}
        >
          Refresh
        </button>
      </div>

      {error && <p className="msg error">{error}</p>}

      {/* Main TRF List Panel */}
      <div className="card progress-card">
        <div className="progress-card-top">
          <h3 className="progress-card-title">TRFs (newest first)</h3>

          <div className="progress-search-wrap">
            <label
              className="progress-search-label"
              htmlFor="trf-progress-search"
            >
              Search:
            </label>
            <input
              id="trf-progress-search"
              type="text"
              className="progress-search-input"
              value={trfSearch}
              onChange={(e) => setTrfSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && filteredTrfs.length > 0) {
                  const exact = filteredTrfs.find(
                    (t) => t.trf.toLowerCase() === trimmedSearch.toLowerCase(),
                  );
                  const target =
                    exact ?? (filteredTrfs.length === 1 ? filteredTrfs[0] : null);
                  if (target) setParams({ trf: target.trf });
                } else if (e.key === "Escape" && trfSearch) {
                  e.stopPropagation();
                  setTrfSearch("");
                }
              }}
              autoComplete="off"
              aria-label="Search TRF number"
            />
          </div>
        </div>

        <div className="progress-table-head">
          <span>TRF</span>
          <span>Units</span>
          <span>Finished Goods</span>
          <span>In Repair</span>
        </div>

        <div className="progress-table-body">
          {trfs.length === 0 ? (
            <div className="progress-empty">
              No labels have been generated yet.
            </div>
          ) : filteredTrfs.length === 0 ? (
            <div className="progress-empty">
              No TRFs matching "{trimmedSearch}".
            </div>
          ) : (
            filteredTrfs.map((t) => {
              const tDone = DONE_STATUSES.reduce(
                (sum, s) => sum + (t.counts[s] ?? 0),
                0,
              );
              const tRepair =
                t.counts["In repair"] ?? t.counts["In Repair"] ?? 0;

              return (
                <button
                  key={t.trf}
                  type="button"
                  className={`progress-table-row ${
                    t.trf === selected ? "is-selected" : ""
                  }`}
                  onClick={() => setParams({ trf: t.trf })}
                >
                  <span>{t.trf}</span>
                  <span>{t.total}</span>
                  <span>
                    {tDone} out of {t.total}
                  </span>
                  <span>{tRepair}</span>
                </button>
              );
            })
          )}
        </div>
      </div>

            {/* Centered TRF Unit Breakdown Modal */}
      {selected && (
        <div
          className="progress-modal-overlay"
          onClick={() => setParams({})}
          role="dialog"
          aria-modal="true"
          aria-label={`TRF ${selected} Progress`}
        >
          <div
            className="progress-modal"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Top Row: TRF Label on Left, Status Filter Pills on Right */}
            <div className="progress-modal-head">
              <span className="progress-modal-trf-title">TRF {selected}</span>

              <div className="progress-modal-pills">
                <button
                  type="button"
                  className={`progress-summary-pill ${
                    statusFilter === "not-started" ? "active" : ""
                  }`}
                  onClick={() =>
                    setStatusFilter((prev) =>
                      prev === "not-started" ? null : "not-started",
                    )
                  }
                >
                  Not started: {notStartedCount}/{totalCount}
                </button>

                <button
                  type="button"
                  className={`progress-summary-pill ${
                    statusFilter === "in-progress" ? "active" : ""
                  }`}
                  onClick={() =>
                    setStatusFilter((prev) =>
                      prev === "in-progress" ? null : "in-progress",
                    )
                  }
                >
                  In progress: {inProgressCount}/{totalCount}
                </button>

                <button
                  type="button"
                  className={`progress-summary-pill ${
                    statusFilter === "repair" ? "active" : ""
                  }`}
                  onClick={() =>
                    setStatusFilter((prev) => (prev === "repair" ? null : "repair"))
                  }
                >
                  Repair: {repairCount}/{totalCount}
                </button>

                <button
                  type="button"
                  className={`progress-summary-pill ${
                    statusFilter === "done" ? "active" : ""
                  }`}
                  onClick={() =>
                    setStatusFilter((prev) => (prev === "done" ? null : "done"))
                  }
                >
                  Finished Goods: {doneCount}/{totalCount}
                </button>
              </div>
            </div>

            {/* Modal Column Headers */}
            <div className="progress-modal-table-head">
              <span>Unit No.</span>
              <span>PO #</span>
              <span>Product Code</span>
              <span>Assembler</span>
              <span className="status-col-head">Status</span>
              <span>Open now</span>
            </div>

            {/* Modal Scrollable Unit Rows */}
            <div className="progress-modal-table-body">
              {loadingUnits ? (
                <div className="progress-empty">Loading units…</div>
              ) : filteredUnits.length === 0 ? (
                <div className="progress-empty">
                  No units found for TRF {selected}.
                </div>
              ) : (
                filteredUnits.map((u) => {
                  const parsed = parseUnitCode(u.unitCode, u.id);
                  const badge = getStatusBadge(u.status, u.holder);

                  return (
                    <div key={u.id} className="progress-modal-table-row">
                      <span>
                        <Link
                          to={`/unit?id=${u.id}`}
                          className="progress-unit-link"
                        >
                          {parsed.unitNumber}
                        </Link>
                      </span>
                      <span>{parsed.po}</span>
                      <span>{parsed.productCode}</span>
                      <span className="progress-assembler-cell">
                        {u.assembler || "—"}
                      </span>
                      <span className="status-col-cell">
                        <span className={`status-pill ${badge.className}`}>
                          {badge.label}
                        </span>
                      </span>
                      <span>
                        {u.holder
                          ? `${stationName(u.holderStation)} (${u.holder})`
                          : u.ffsSimNumber
                            ? `Sim #${u.ffsSimNumber}`
                            : ""}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}