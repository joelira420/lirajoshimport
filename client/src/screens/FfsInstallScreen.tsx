import { useCallback, useEffect, useMemo, useState } from "react";
import { getJson, sendJson } from "../getJson";

type PoItem = {
  po: string;
  productCode: string;
  poQty: number | null;
  awaitingCount: number;
  installedCount: number;
};

type InstallUnit = {
  unitId: number;
  unitCode: string;
  trf: string;
  po: string;
  productCode: string;
  wipCode: string;
  unitNumber: number;
  assembler: string;
  status: string;
  assignedSimNumber: number | null;
  slotKey: string | null;
  isSpare: boolean;
  assignmentState: string | null;
};

type OccupiedSlot = {
  simNumber: number;
  slotKey: string;
  slotName: string;
  occupiedUnitCode: string | null;
  occupiedState: string | null;
};

type InstallSubmitResult = {
  ok: boolean;
  unitCode: string;
  simNumber: number;
  slotKey: string;
  status: string;
};

export default function FfsInstallScreen() {
  const [pos, setPos] = useState<PoItem[]>([]);
  const [selectedPoKey, setSelectedPoKey] = useState("");
  const [poQty, setPoQty] = useState<number | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [units, setUnits] = useState<InstallUnit[]>([]);
  const [occupiedSlots, setOccupiedSlots] = useState<OccupiedSlot[]>([]);
  const [wipFilter, setWipFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [targetSim, setTargetSim] = useState<number>(1);
  const [targetSlotKey, setTargetSlotKey] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error" | "info"; text: string } | null>(
    null,
  );

  const selectedPo = useMemo(() => {
    return pos.find((p) => `${p.po}::${p.productCode}` === selectedPoKey) ?? null;
  }, [pos, selectedPoKey]);

  const loadPos = useCallback(async () => {
    const res = await getJson<{ pos: PoItem[] }>("/api/ffs-install/pos");
    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    setPos(res.data.pos);
    setSelectedPoKey((prev) => {
      if (prev && res.data.pos.some((p) => `${p.po}::${p.productCode}` === prev)) {
        return prev;
      }
      const firstWithAwaiting =
        res.data.pos.find((p) => p.awaitingCount > 0) ?? res.data.pos[0];
      return firstWithAwaiting ? `${firstWithAwaiting.po}::${firstWithAwaiting.productCode}` : "";
    });
  }, []);

  const loadUnits = useCallback(async (po: string, productCode: string) => {
    setLoading(true);
    const res = await getJson<{
      po: string;
      productCode: string;
      poQty: number | null;
      dashboardError: string | null;
      units: InstallUnit[];
      occupiedSlots: OccupiedSlot[];
    }>(`/api/ffs-install/po/${encodeURIComponent(po)}/units?productCode=${encodeURIComponent(productCode)}`);
    setLoading(false);
    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    setPoQty(res.data.poQty);
    setDashboardError(res.data.dashboardError);
    setUnits(res.data.units);
    setOccupiedSlots(res.data.occupiedSlots);
    setSelectedUnitId((prev) => {
      if (prev && res.data.units.some((u) => u.unitId === prev && u.status === "Awaiting FFS installation")) {
        return prev;
      }
      const firstAwaiting = res.data.units.find((u) => u.status === "Awaiting FFS installation");
      return firstAwaiting ? firstAwaiting.unitId : null;
    });
  }, []);

  useEffect(() => {
    void loadPos();
  }, [loadPos]);

  useEffect(() => {
    if (!selectedPo) {
      setUnits([]);
      setOccupiedSlots([]);
      return;
    }
    void loadUnits(selectedPo.po, selectedPo.productCode);
  }, [selectedPo, loadUnits]);

  const awaitingUnits = useMemo(
    () => units.filter((u) => u.status === "Awaiting FFS installation"),
    [units],
  );

  const wipOptions = useMemo(() => {
    const set = new Set(awaitingUnits.map((u) => u.wipCode));
    return ["ALL", ...[...set].sort()];
  }, [awaitingUnits]);

  const filteredAwaiting = useMemo(() => {
    const q = search.trim().toLowerCase();
    return awaitingUnits.filter((u) => {
      if (wipFilter !== "ALL" && u.wipCode !== wipFilter) return false;
      if (!q) return true;
      return (
        u.unitCode.toLowerCase().includes(q) ||
        u.trf.toLowerCase().includes(q) ||
        u.wipCode.toLowerCase().includes(q) ||
        String(u.unitNumber).includes(q) ||
        (u.assignedSimNumber !== null && `sim ${u.assignedSimNumber}`.includes(q))
      );
    });
  }, [awaitingUnits, wipFilter, search]);

  const selectedUnit = useMemo(
    () => units.find((u) => u.unitId === selectedUnitId) ?? null,
    [units, selectedUnitId],
  );

  // Sync targetSim and targetSlotKey when the selected unit changes
  useEffect(() => {
    if (!selectedUnit) return;
    if (selectedUnit.assignedSimNumber !== null) {
      setTargetSim(selectedUnit.assignedSimNumber);
    } else {
      setTargetSim(1);
    }
    setTargetSlotKey(selectedUnit.slotKey ?? "");
  }, [selectedUnit]);

  const g1000SlotsForTargetSim = useMemo(() => {
    if (!selectedUnit || selectedUnit.wipCode.toUpperCase() !== "G1T-XFD") return null;
    return ["G1T-XFD-1", "G1T-XFD-2"].map((sk) => {
      const occ = occupiedSlots.find((o) => o.simNumber === targetSim && o.slotKey === sk);
      return {
        slotKey: sk,
        label: sk === "G1T-XFD-1" ? "G1000 1 (PFD)" : "G1000 2 (MFD)",
        occupant: occ?.occupiedUnitCode ?? null,
        state: occ?.occupiedState ?? null,
      };
    });
  }, [selectedUnit, occupiedSlots, targetSim]);

  async function handleSubmit() {
    if (!selectedUnit || !selectedPo) return;
    setSubmitting(true);
    setMessage(null);
    const res = await sendJson<InstallSubmitResult>("POST", "/api/ffs-install/submit", {
      unitId: selectedUnit.unitId,
      simNumber: targetSim,
      slotKey: targetSlotKey || undefined,
    });
    setSubmitting(false);
    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    const r = res.data;
    setMessage({
      kind: "ok",
      text: `${r.unitCode} installed in Flight Sim #${r.simNumber} (${r.slotKey}). Status: ${r.status}.`,
    });
    await Promise.all([loadPos(), loadUnits(selectedPo.po, selectedPo.productCode)]);
  }
  
  async function handleUndo(u: InstallUnit) {
    if (!selectedPo) return;
    const label = `${u.wipCode} #${String(u.unitNumber).padStart(3, "0")}`;
    const ok = window.confirm(
      `Undo the installation of ${label} (Sim #${u.assignedSimNumber ?? "?"})?\n\n` +
        `It returns to the unassigned pool and any test result for that position is cleared.`,
    );
    if (!ok) return;
    setSubmitting(true);
    setMessage(null);
    const res = await sendJson<{ unitCode: string }>("POST", "/api/ffs-install/undo", {
      unitId: u.unitId,
    });
    setSubmitting(false);
    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    setMessage({
      kind: "ok",
      text: `${res.data.unitCode} install undone. It is back in the unassigned pool.`,
    });
    await Promise.all([loadPos(), loadUnits(selectedPo.po, selectedPo.productCode)]);
  }

  const simNumbers = useMemo(() => {
    const count = poQty ?? 0;
    return Array.from({ length: count }, (_, i) => i + 1);
  }, [poQty]);

  

  return (
    <div className="st-page">
      {/* Top Bar */}
      <div className="st-panel st-bar">
        <div className="st-bar-title">
          <h2>FFS Installation</h2>
          {message ? (
            <p className={`st-msg ${message.kind}`}>{message.text}</p>
          ) : (
            <p>
              Choose the PO number, pick the unit you installed in the Flight Sim, and mark it Installed.
            </p>
          )}
        </div>
        <div className="st-bar-actions">
          <button
            className="btn"
            type="button"
            onClick={() => {
              void loadPos();
              if (selectedPo) void loadUnits(selectedPo.po, selectedPo.productCode);
            }}
          >
            Refresh
          </button>
        </div>
      </div>

      {/* PO Selector Bar */}
      <div className="st-panel ffs-inst-toolbar">
        <div className="ffs-inst-field">
          <label className="field-label" htmlFor="ffs-inst-po">
            PO Number
          </label>
          <select
            id="ffs-inst-po"
            className="input ffs-inst-select"
            value={selectedPoKey}
            onChange={(e) => {
              setSelectedPoKey(e.target.value);
              setWipFilter("ALL");
              setSearch("");
            }}
          >
            {pos.length === 0 && <option value="">No FFS POs found</option>}
            {pos.map((p) => (
              <option key={`${p.po}::${p.productCode}`} value={`${p.po}::${p.productCode}`}>
                PO {p.po} — {p.productCode} ({p.awaitingCount} awaiting, {p.installedCount}{" "}
                installed{p.poQty ? ` · ${p.poQty} Sims` : ""})
              </option>
            ))}
          </select>
        </div>

        <div className="ffs-inst-field">
          <label className="field-label" htmlFor="ffs-inst-wip">
            Product / WIP Code
          </label>
          <select
            id="ffs-inst-wip"
            className="input ffs-inst-select"
            value={wipFilter}
            onChange={(e) => setWipFilter(e.target.value)}
          >
            {wipOptions.map((w) => (
              <option key={w} value={w}>
                {w === "ALL" ? "All Products" : w}
              </option>
            ))}
          </select>
        </div>

        <div className="ffs-inst-field ffs-inst-search">
          <label className="field-label" htmlFor="ffs-inst-search">
            Search / Scan Unit
          </label>
          <input
            id="ffs-inst-search"
            className="input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="TRF, unit #, WIP, or sim #"
            autoComplete="off"
          />
        </div>

        {selectedPo && (
          <div className="ffs-inst-stats">
            <div>
              <span className="ffs-stat-label">PO Qty (Dashboard)</span>
              <strong>{poQty !== null ? `${poQty} Flight Sims` : "—"}</strong>
            </div>
            <div>
              <span className="ffs-stat-label">Awaiting Install</span>
              <strong className="ffs-stat-amber">{awaitingUnits.length}</strong>
            </div>
            <div>
              <span className="ffs-stat-label">FFS Installed</span>
              <strong className="ffs-stat-green">
                {units.filter((u) => u.status === "FFS Installed").length}
              </strong>
            </div>
          </div>
        )}
      </div>

      {dashboardError && <p className="msg error">{dashboardError}</p>}

      {/* Main Split: Left = Units Awaiting Installation, Right = Confirm Installed / Replaced */}
      <div className="st-body">
        <section className="st-panel st-list-panel">
          <div className="st-panel-title">
            Units Awaiting FFS Installation
            <span>{filteredAwaiting.length} ready</span>
          </div>
          <div className="st-scroll">
            {loading ? (
              <p className="note">Loading units…</p>
            ) : filteredAwaiting.length === 0 ? (
              <p className="note">
                No units awaiting FFS installation for this PO{wipFilter !== "ALL" ? ` (${wipFilter})` : ""}.
              </p>
            ) : (
              <div className="ffs-unit-list">
                {filteredAwaiting.map((u) => {
                  const isSel = u.unitId === selectedUnitId;
                  return (
                    <button
                      key={u.unitId}
                      type="button"
                      className={`ffs-unit-card${isSel ? " selected" : ""}`}
                      onClick={() => setSelectedUnitId(u.unitId)}
                    >
                      <div className="ffs-unit-card-top">
                        <strong>{u.unitCode}</strong>
                        <span className={`ffs-sim-pill${u.isSpare ? " spare" : ""}`}>
                          {u.isSpare
                            ? "Spare"
                            : u.assignedSimNumber
                              ? `Sim #${u.assignedSimNumber}`
                              : "Unassigned"}
                        </span>
                      </div>
                      <div className="ffs-unit-card-meta">
                        <span>TRF {u.trf}</span>
                        <span>Slot: {u.slotKey ?? u.wipCode}</span>
                        <span>Asm: {u.assembler || "—"}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className="st-panel st-list-panel">
          <div className="st-panel-title">Record Installation</div>
          <div className="st-scroll">
            {!selectedUnit ? (
               <p className="note">
                {awaitingUnits.length === 0
                  ? "Nothing is waiting for installation. Use the Flight Sims panel below to check or undo an installation."
                  : "Select a product from the list on the left to record installation."}
              </p>
            ) : (
              <div className="ffs-install-detail">
                <div className="ffs-install-header">
                  <div>
                    <div className="ffs-install-code">{selectedUnit.unitCode}</div>
                    <div className="ffs-install-sub">
                      PO {selectedUnit.po} · {selectedUnit.productCode} · TRF {selectedUnit.trf} ·
                      Assembled by {selectedUnit.assembler || "—"}
                    </div>
                  </div>
                  <div className="ffs-sticker-callout">
                    <span>Sticker</span>
                    <strong>
                      {selectedUnit.isSpare
                        ? "SPARE"
                        : selectedUnit.assignedSimNumber
                          ? `#${selectedUnit.assignedSimNumber}`
                          : "—"}
                    </strong>
                  </div>
                </div>

                <div className="ffs-install-form">
                  <div className="ffs-form-row">
                    <label className="field-label" htmlFor="ffs-target-sim">
                      Flight Sim Number
                    </label>
                    <select
                      id="ffs-target-sim"
                      className="input"
                      value={targetSim}
                      onChange={(e) => setTargetSim(Number(e.target.value))}
                    >
                      {simNumbers.length === 0 ? (
                        <option value={targetSim}>Sim #{targetSim}</option>
                      ) : (
                        simNumbers.map((n) => (
                          <option key={n} value={n}>
                            Flight Sim #{n}
                            {selectedUnit.assignedSimNumber === n ? " (Assigned sticker)" : ""}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  {g1000SlotsForTargetSim && (
                    <div className="ffs-form-row">
                      <label className="field-label" htmlFor="ffs-target-slot">
                        G1000 Position (PFD / MFD)
                      </label>
                      <select
                        id="ffs-target-slot"
                        className="input"
                        value={targetSlotKey}
                        onChange={(e) => setTargetSlotKey(e.target.value)}
                      >
                        {g1000SlotsForTargetSim.map((s) => (
                          <option key={s.slotKey} value={s.slotKey}>
                            {s.label}
                            {s.occupant
                              ? ` — Occupied by ${s.occupant}`
                              : " — Empty"}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="ffs-install-actions">
                  <button
                    type="button"
                    className="btn primary ffs-install-btn"
                    disabled={submitting || poQty === null}
                    onClick={() => handleSubmit()}
                  >
                    {submitting ? "Saving…" : "Installed"}
                  </button>
                </div>

                <p className="note ffs-install-hint">
                  Choose the Flight Sim number, then press <strong>Installed</strong> once this unit
                  is mounted in Flight Sim #{targetSim}.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Flight Sims of the selected PO: always visible, even when nothing is awaiting */}
      {selectedPo && (
        <section className="st-panel ffs-sims-panel">
          <div className="st-panel-title">
            Flight Sims — PO {selectedPo.po} · {selectedPo.productCode}
            <span>
              {units.filter((u) => u.status === "FFS Installed").length} installed
              {poQty !== null ? ` of ${poQty} Sims` : ""}
            </span>
          </div>
          <div className="ffs-sims-grid">
            {(simNumbers.length > 0
              ? simNumbers
              : Array.from(
                  new Set(
                    units
                      .map((u) => u.assignedSimNumber)
                      .filter((n): n is number => n !== null),
                  ),
                ).sort((a, b) => a - b)
            ).map((n) => {
              const inSim = units
                .filter((u) => u.assignedSimNumber === n && !u.isSpare)
                .sort((a, b) => a.wipCode.localeCompare(b.wipCode) || a.unitNumber - b.unitNumber);
              const installed = inSim.filter((u) => u.status === "FFS Installed");
              const waiting = inSim.filter((u) => u.status !== "FFS Installed");
              return (
                <div key={n} className={`ffs-sim-card${installed.length > 0 ? " has-units" : ""}`}>
                  <div className="ffs-sim-card-head">
                    <strong>Flight Sim #{n}</strong>
                    <span>{installed.length} installed</span>
                  </div>
                  {inSim.length === 0 && <p className="ffs-sim-empty">Empty</p>}
                  {installed.map((u) => (
                    <div key={u.unitId} className="ffs-sim-row installed">
                      <span>
                        {u.wipCode} #{String(u.unitNumber).padStart(3, "0")}
                        {u.slotKey && u.slotKey !== u.wipCode ? ` · ${u.slotKey}` : ""}
                      </span>
                      <button
                        type="button"
                        className="btn small"
                        disabled={submitting}
                        onClick={() => void handleUndo(u)}
                      >
                        Undo
                      </button>
                    </div>
                  ))}
                  {waiting.map((u) => (
                    <div key={u.unitId} className="ffs-sim-row waiting">
                      <span>
                        {u.wipCode} #{String(u.unitNumber).padStart(3, "0")}
                      </span>
                      <em>sticker, awaiting</em>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
