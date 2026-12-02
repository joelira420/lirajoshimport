import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import cockpitImg from "../assets/cockpit-ffs.jpg";
import FfsDeviceView from "../components/FfsDeviceView";
import { FFS_COMPONENT_META, metaForSlot } from "../ffsComponents";
import { getJson, sendJson } from "../getJson";
import { useMultiSerial } from "../useMultiSerial";

type SetSummary = {
  id: number;
  po: string;
  productCode: string;
  simNumber: number;
  status: string;
  updatedAt: string;
  completedAt: string | null;
  installedCount: number;
  assignedCount: number;
  passedCount: number;
  replaceCount: number;
  totalComponents: number;
};

type PoGroup = {
  po: string;
  productCode: string;
  poQty: number | null;
  dashboardError: string | null;
  sets: SetSummary[];
};

type ComponentState = {
  slotKey: string;
  shortCode: string;
  name: string;
  pid: string;
  hasRx: boolean;
  checklistSummary: string;
  items: { no: number; text: string }[];
  assignment: {
    id: number;
    unitId: number;
    unitCode: string;
    trf: string;
    wipCode: string;
    unitNumber: number;
    assembler: string;
    unitStatus: string;
    state: string;
    assignedAt: string;
    installedAt: string | null;
  } | null;
  verdict: "pass" | "replace" | null;
  remarks: string;
  checklist: Record<string, boolean>;
  rxVerdict: "pass" | "fail" | null;
  testedByName: string | null;
  updatedAt: string | null;
};

type SetDetail = {
  id: number;
  po: string;
  productCode: string;
  simNumber: number;
  status: string;
  updatedAt: string;
  completedAt: string | null;
  components: ComponentState[];
};

export default function FfsTestingScreen() {
  const [groups, setGroups] = useState<PoGroup[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeSet, setActiveSet] = useState<SetDetail | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<string>(FFS_COMPONENT_META[0].slotKey);
  const [remarksDraft, setRemarksDraft] = useState("");
  const [savingMsg, setSavingMsg] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error" | "info"; text: string } | null>(
    null,
  );
  const [streamFilter, setStreamFilter] = useState<"ALL" | "SELECTED" | "RX" | "TX">("ALL");
  const [sendInput, setSendInput] = useState("");
  const [poSearch, setPoSearch] = useState("");

  const serial = useMultiSerial();
  const remarksTimerRef = useRef<number | undefined>(undefined);

  const loadGroups = useCallback(async () => {
    setLoadingList(true);
    const res = await getJson<{ groups: PoGroup[] }>("/api/ffs/sets");
    setLoadingList(false);
    if (res.ok) {
      setGroups(res.data.groups);
    } else {
      setMessage({ kind: "error", text: res.error });
    }
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  const openSet = useCallback(async (setId: number) => {
    setMessage(null);
    const res = await getJson<{ set: SetDetail }>(`/api/ffs/set/${setId}`);
    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    setActiveSet(res.data.set);
  }, []);

  const currentComp = useMemo(() => {
    if (!activeSet) return null;
    return activeSet.components.find((c) => c.slotKey === selectedSlot) ?? activeSet.components[0] ?? null;
  }, [activeSet, selectedSlot]);

  // Keep remarks draft synced when switching component or reloading set
  useEffect(() => {
    window.clearTimeout(remarksTimerRef.current);
    setRemarksDraft(currentComp?.remarks ?? "");
  }, [currentComp?.slotKey, activeSet?.id, currentComp?.remarks]);

  const saveComponentPatch = useCallback(
    async (
      slotKey: string,
      patch: {
        verdict?: "pass" | "replace" | null;
        remarks?: string;
        checklist?: Record<string, boolean>;
        rxVerdict?: "pass" | "fail" | null;
      },
    ) => {
      if (!activeSet) return;
      setSavingMsg("Saving…");
      const res = await sendJson<{ set: SetDetail }>(
        "POST",
        `/api/ffs/set/${activeSet.id}/component/${encodeURIComponent(slotKey)}`,
        patch,
      );
      if (!res.ok) {
        setSavingMsg("");
        setMessage({ kind: "error", text: res.error });
        return;
      }
      setActiveSet(res.data.set);
      setSavingMsg("Saved");
      window.setTimeout(() => setSavingMsg((m) => (m === "Saved" ? "" : m)), 2000);
    },
    [activeSet],
  );

  function handleRemarksChange(val: string) {
    setRemarksDraft(val);
    if (!currentComp) return;
    const sk = currentComp.slotKey;
    window.clearTimeout(remarksTimerRef.current);
    remarksTimerRef.current = window.setTimeout(() => {
      void saveComponentPatch(sk, { remarks: val });
    }, 500);
  }

  function handleRemarksBlur() {
    if (!currentComp || remarksDraft === currentComp.remarks) return;
    window.clearTimeout(remarksTimerRef.current);
    void saveComponentPatch(currentComp.slotKey, { remarks: remarksDraft });
  }

  async function handleToggleCheckItem(no: number) {
    if (!currentComp) return;
    const nextChecklist = {
      ...currentComp.checklist,
      [String(no)]: !currentComp.checklist[String(no)],
    };
    await saveComponentPatch(currentComp.slotKey, { checklist: nextChecklist });
  }

  async function handleCheckAllItems() {
    if (!currentComp) return;
    const nextChecklist: Record<string, boolean> = {};
    for (const item of currentComp.items) {
      nextChecklist[String(item.no)] = true;
    }
    await saveComponentPatch(currentComp.slotKey, { checklist: nextChecklist });
  }

  async function handleSendToRepair() {
    if (!activeSet || !currentComp?.assignment) return;
    setMessage(null);
    const res = await sendJson<{ set: SetDetail }>(
      "POST",
      `/api/ffs/set/${activeSet.id}/component/${encodeURIComponent(currentComp.slotKey)}/send-repair`,
      {},
    );
    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    setActiveSet(res.data.set);
    setMessage({
      kind: "info",
      text: `${currentComp.assignment.unitCode} sent to Repair. Slot ${currentComp.shortCode} is now ready for a replacement unit.`,
    });
  }

  async function handleCompleteSim() {
    if (!activeSet) return;
    setMessage(null);
    const res = await sendJson<{ set: SetDetail }>(
      "POST",
      `/api/ffs/set/${activeSet.id}/complete`,
      {},
    );
    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    setActiveSet(res.data.set);
    setMessage({
      kind: "ok",
      text: `Flight Sim #${res.data.set.simNumber} (PO ${res.data.set.po}) marked FFS Passed!`,
    });
  }

  function handleBackToList() {
    if (currentComp && remarksDraft !== currentComp.remarks) {
      window.clearTimeout(remarksTimerRef.current);
      void saveComponentPatch(currentComp.slotKey, { remarks: remarksDraft });
    }
    setActiveSet(null);
    void loadGroups();
  }

  const filteredStream = useMemo(() => {
    return serial.stream.filter((line) => {
      if (streamFilter === "SELECTED") return line.slotKey === selectedSlot;
      if (streamFilter === "RX") return line.dir === "RX";
      if (streamFilter === "TX") return line.dir === "TX";
      return true;
    });
  }, [serial.stream, streamFilter, selectedSlot]);

  function saveStreamTxt() {
    const content = serial.stream
      .slice()
      .reverse()
      .map((l) => `${l.at} [${l.dir}] [${l.shortCode}] ${l.text}`)
      .join("\n");
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ffs-serial-log-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---------------- VIEW 1: PO & FLIGHT SIM SELECTOR ----------------
  if (!activeSet) {
    const q = poSearch.trim().toLowerCase();
    const visibleGroups = q
      ? groups.filter(
          (g) => g.po.toLowerCase().includes(q) || g.productCode.toLowerCase().includes(q),
        )
      : groups;

    return (
      <div className="st-page">
        <div className="st-panel st-bar">
          <div className="st-bar-title">
            <h2>FFS Testing</h2>
            {message ? (
              <p className={`st-msg ${message.kind}`}>{message.text}</p>
            ) : (
              <p>
                Select a Flight Simulator build (quantities synced automatically from MFG Line
                Dashboard). All progress stays saved when you return.
              </p>
            )}
          </div>
          <div className="st-bar-actions">
            <input
              className="input"
              value={poSearch}
              onChange={(e) => setPoSearch(e.target.value)}
              placeholder="Filter PO or product code"
              aria-label="Filter PO or product code"
            />
            <button className="btn" type="button" onClick={() => void loadGroups()}>
              Refresh
            </button>
          </div>
        </div>

        <div className="ffs-groups-scroll">
          {loadingList ? (
            <div className="st-panel ffs-empty-panel">Loading Flight Sim builds…</div>
          ) : visibleGroups.length === 0 ? (
            <div className="st-panel ffs-empty-panel">
              No Full Flight Sim POs found yet. Generate labels for a Full Set component (where
              Product Code differs from WIP Code) to see it here.
            </div>
          ) : (
            visibleGroups.map((g) => (
              <section className="st-panel ffs-po-group" key={`${g.po}::${g.productCode}`}>
                <div className="ffs-po-head">
                  <div>
                    <h3>
                      PO {g.po} · {g.productCode}
                    </h3>
                    <span className="ffs-po-sub">
                      {g.poQty !== null
                        ? `${g.poQty} Flight Sim${g.poQty === 1 ? "" : "s"} in PO (from MFG Line Dashboard)`
                        : "Dashboard PO QTY unavailable"}
                    </span>
                  </div>
                  {g.dashboardError && <span className="msg error">{g.dashboardError}</span>}
                </div>

                <div className="ffs-sim-grid">
                  {g.sets.map((s) => {
                    const cls =
                      s.status === "Passed"
                        ? "passed"
                        : s.status === "Needs Replacement"
                          ? "replace"
                          : s.status === "In Testing"
                            ? "testing"
                            : "building";
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className={`ffs-sim-card ${cls}`}
                        onClick={() => void openSet(s.id)}
                      >
                        <div className="ffs-sim-card-top">
                          <strong>Flight Sim #{s.simNumber}</strong>
                          <span className={`ffs-status-pill ${cls}`}>{s.status}</span>
                        </div>
                        <div className="ffs-sim-card-stats">
                          <span>
                            Installed: <b>{s.installedCount}</b>/{s.totalComponents}
                          </span>
                          <span>
                            Passed: <b>{s.passedCount}</b>/{s.totalComponents}
                          </span>
                          {s.replaceCount > 0 && (
                            <span className="fail">
                              Replace: <b>{s.replaceCount}</b>
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    );
  }

  // ---------------- VIEW 2: FFS TESTING WORKSPACE ----------------
  const passedCount = activeSet.components.filter((c) => c.verdict === "pass").length;
  const replaceCount = activeSet.components.filter((c) => c.verdict === "replace").length;
  const installedCount = activeSet.components.filter(
    (c) => c.assignment?.state === "installed" || c.assignment?.state === "replace_requested",
  ).length;
  const allPassed = passedCount === activeSet.components.length;
  const selectedMeta = metaForSlot(selectedSlot) ?? FFS_COMPONENT_META[0];
  const compBySlot = new Map(activeSet.components.map((c) => [c.slotKey, c]));

  return (
    <div className="ffs-workspace">
      {/* Top Bar */}
      <div className="st-panel ffs-topbar">
        <div className="ffs-topbar-left">
          <button type="button" className="btn" onClick={handleBackToList}>
            ← Back
          </button>
          <div>
            <div className="ffs-topbar-title">
              FFS Testing — PO {activeSet.po} · {activeSet.productCode} · Sim #{activeSet.simNumber}
              <span
                className={`ffs-status-pill ${
                  activeSet.status === "Passed"
                    ? "passed"
                    : activeSet.status === "Needs Replacement"
                      ? "replace"
                      : activeSet.status === "In Testing"
                        ? "testing"
                        : "building"
                }`}
              >
                {activeSet.status}
              </span>
              {savingMsg && <span className="ffs-saving-tag">{savingMsg}</span>}
            </div>
            {message ? (
              <p className={`st-msg ${message.kind}`}>{message.text}</p>
            ) : serial.error ? (
              <p className="st-msg error">{serial.error}</p>
            ) : (
              <p className="ffs-topbar-sub">
                USB Connected: {serial.connectedCount}/16 · Installed: {installedCount}/16 · Passed:{" "}
                {passedCount}/16{replaceCount > 0 ? ` · Replace: ${replaceCount}` : ""}
              </p>
            )}
          </div>
        </div>

        <div className="ffs-topbar-actions">
          <button
            type="button"
            className="btn primary"
            disabled={serial.busy || !serial.supported}
            onClick={() => void serial.connectAll()}
          >
            {serial.busy ? "Connecting…" : "Connect All"}
          </button>
          <button
            type="button"
            className="btn"
            disabled={!serial.supported}
            onClick={() => void serial.pairDevice()}
          >
            + Pair USB
          </button>
          <button
            type="button"
            className="btn"
            disabled={serial.connectedCount === 0}
            onClick={serial.disconnectAll}
          >
            Disconnect All
          </button>
          <button
            type="button"
            className="btn"
            disabled={serial.connectedCount === 0 || serial.autoTesting}
            onClick={() => void serial.runAutoLightTest()}
          >
            {serial.autoTesting ? "Testing Lights…" : "Auto Light Test"}
          </button>
          <button
            type="button"
            className="btn ffs-complete-btn"
            disabled={!allPassed || activeSet.status === "Passed"}
            title={
              allPassed
                ? "Finalize this Flight Sim as Passed"
                : "Mark all 16 components Pass first"
            }
            onClick={() => void handleCompleteSim()}
          >
            {activeSet.status === "Passed" ? "Sim Passed" : "Complete Sim Test"}
          </button>
        </div>
      </div>

      {/* Middle 3-Column Workspace: Left Component List | Center Cockpit Hotspots | Right (Tester + Checklist) */}
      <div className="ffs-main-grid">
        {/* Left: Component List */}
        <section className="st-panel ffs-col-panel">
          <div className="st-panel-title">
            Components
            <span>
              {passedCount}/{activeSet.components.length} Pass
            </span>
          </div>
          <div className="st-scroll ffs-comp-list">
            {activeSet.components.map((c) => {
              const tel = serial.slots[c.slotKey];
              const isConn = tel?.connected ?? false;
              const isSel = c.slotKey === selectedSlot;
              return (
                <button
                  key={c.slotKey}
                  type="button"
                  className={`ffs-comp-row${isSel ? " selected" : ""}`}
                  onClick={() => setSelectedSlot(c.slotKey)}
                >
                  <div className="ffs-comp-row-top">
                    <span className="ffs-comp-name">
                      <span className={`ffs-usb-dot${isConn ? " on" : ""}`} title={isConn ? "USB Connected" : "Disconnected"} />
                      <strong>{c.shortCode}</strong> · {c.name}
                    </span>
                    <span
                      className={`ffs-verdict-chip ${
                        c.verdict === "pass"
                          ? "pass"
                          : c.verdict === "replace"
                            ? "replace"
                            : "pending"
                      }`}
                    >
                      {c.verdict === "pass" ? "Pass" : c.verdict === "replace" ? "Replace" : "Pending"}
                    </span>
                  </div>
                  <div className="ffs-comp-row-sub">
                    <span>PID 0x{c.pid}</span>
                    <span>
                      {c.assignment
                        ? `TRF ${c.assignment.trf} · #${String(c.assignment.unitNumber).padStart(3, "0")} (${c.assignment.unitStatus})`
                        : "No unit assigned"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Center: Cockpit Photo with Hotspots */}
        <section className="st-panel ffs-col-panel ffs-cockpit-panel">
          <div className="st-panel-title">
            Cockpit Hotspots
            <span>Click a component</span>
          </div>
          <div className="ffs-cockpit-stage">
            <div className="ffs-cockpit-frame">
              <img src={cockpitImg} alt="Full Flight Sim Cockpit" className="ffs-cockpit-img" />
              {FFS_COMPONENT_META.map((m) => {
                const comp = compBySlot.get(m.slotKey);
                const isConn = serial.slots[m.slotKey]?.connected ?? false;
                const isSel = m.slotKey === selectedSlot;
                const verdict = comp?.verdict;
                const cls =
                  verdict === "pass"
                    ? "pass"
                    : verdict === "replace"
                      ? "replace"
                      : isConn
                        ? "connected"
                        : "idle";
                return (
                  <button
                    key={m.slotKey}
                    type="button"
                    style={{ left: `${m.hotspot.cx}%`, top: `${m.hotspot.cy}%` }}
                    className={`ffs-hotspot ${cls}${isSel ? " selected" : ""}`}
                    title={`${m.name} (${m.shortCode}) — PID 0x${m.pid}`}
                    onClick={() => setSelectedSlot(m.slotKey)}
                  >
                    <span className={`ffs-usb-dot${isConn ? " on" : ""}`} />
                    {m.shortCode}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right: Device Tester (Top) + Checklist & Verdict (Bottom) */}
        <div className="ffs-right-col">
          <section className="st-panel ffs-col-panel">
            <div className="st-panel-title">
              Device Tester — {selectedMeta.name}
              <span>{selectedMeta.slotKey}</span>
            </div>
            <div className="st-scroll">
              <FfsDeviceView
                meta={selectedMeta}
                telemetry={serial.slots[selectedMeta.slotKey]}
                trimState={serial.trimState}
                rxVerdict={currentComp?.rxVerdict ?? null}
                onRxVerdict={(v) => void saveComponentPatch(selectedMeta.slotKey, { rxVerdict: v })}
                onSend={serial.sendToSlot}
                onSwapG1000={serial.swapG1000Ports}
              />
            </div>
          </section>

          <section className="st-panel ffs-col-panel">
            <div className="st-panel-title">
              FFS Checklist &amp; Verdict
              <span>
                {currentComp
                  ? `${currentComp.items.filter((i) => currentComp.checklist[String(i.no)]).length}/${currentComp.items.length} checked`
                  : ""}
              </span>
            </div>
            {currentComp && (
              <div className="st-scroll ffs-checklist-body">
                {/* Assigned Unit Card */}
                <div className="ffs-assigned-bar">
                  {currentComp.assignment ? (
                    <>
                      <div>
                        <strong>{currentComp.assignment.unitCode}</strong> · TRF{" "}
                        {currentComp.assignment.trf} · Asm:{" "}
                        {currentComp.assignment.assembler || "—"}
                      </div>
                      <span className="ffs-unit-status-tag">
                        {currentComp.assignment.unitStatus}
                      </span>
                    </>
                  ) : (
                    <span className="note">No physical unit assigned to {currentComp.shortCode} yet.</span>
                  )}
                </div>

                {/* Checklist Items */}
                <div className="ffs-check-head">
                  <span>{currentComp.name} Checks</span>
                  <button type="button" className="btn ffs-mini-btn" onClick={() => void handleCheckAllItems()}>
                    Check All
                  </button>
                </div>
                <div className="ffs-check-items">
                  {currentComp.items.map((it) => {
                    const checked = currentComp.checklist[String(it.no)] === true;
                    return (
                      <label key={it.no} className={`ffs-check-item${checked ? " checked" : ""}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => void handleToggleCheckItem(it.no)}
                        />
                        <span>
                          {it.no}. {it.text}
                        </span>
                      </label>
                    );
                  })}
                </div>

                {/* Component Verdict: Pass or Replace + Remarks */}
                <div className="ffs-verdict-box">
                  <div className="ffs-verdict-buttons">
                    <button
                      type="button"
                      className={`mark pass ffs-big-verdict${currentComp.verdict === "pass" ? " active" : ""}`}
                      onClick={() => void saveComponentPatch(currentComp.slotKey, { verdict: "pass" })}
                    >
                      Pass
                    </button>
                    <button
                      type="button"
                      className={`mark fail ffs-big-verdict${currentComp.verdict === "replace" ? " active" : ""}`}
                      onClick={() => void saveComponentPatch(currentComp.slotKey, { verdict: "replace" })}
                    >
                      Replace
                    </button>
                  </div>

                  {currentComp.verdict === "replace" && currentComp.assignment && (
                    <button
                      type="button"
                      className="btn ffs-send-repair-btn"
                      onClick={() => void handleSendToRepair()}
                    >
                      Send {currentComp.assignment.unitCode} to Repair &amp; Free Slot
                    </button>
                  )}

                  <label className="field-label" htmlFor="ffs-remarks">
                    Remarks ({currentComp.shortCode})
                  </label>
                  <textarea
                    id="ffs-remarks"
                    className="input ffs-remarks-input"
                    rows={2}
                    maxLength={1000}
                    value={remarksDraft}
                    onChange={(e) => handleRemarksChange(e.target.value)}
                    onBlur={handleRemarksBlur}
                    placeholder="Notes, issues found, or reason for replacement…"
                  />
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Bottom: JSON Stream Console (RX / TX) */}
      <section className="st-panel ffs-stream-panel">
        <div className="ffs-stream-bar">
          <div className="ffs-stream-controls">
            <span className="ffs-stream-title">JSON STREAM (RX / TX)</span>
            <select
              className="input ffs-stream-select"
              value={streamFilter}
              onChange={(e) => setStreamFilter(e.target.value as typeof streamFilter)}
              aria-label="Filter JSON stream"
            >
              <option value="ALL">All Devices ({serial.stream.length})</option>
              <option value="SELECTED">Selected ({selectedMeta.shortCode})</option>
              <option value="RX">RX Only (Device → PC)</option>
              <option value="TX">TX Only (PC → Device)</option>
            </select>
            <button type="button" className="btn ffs-mini-btn" onClick={() => serial.setPaused(!serial.paused)}>
              {serial.paused ? "Resume" : "Pause"}
            </button>
            <button type="button" className="btn ffs-mini-btn" onClick={serial.clearStream}>
              Clear
            </button>
            <button type="button" className="btn ffs-mini-btn" onClick={saveStreamTxt}>
              Save .txt
            </button>
          </div>

          <form
            className="ffs-stream-send"
            onSubmit={(e) => {
              e.preventDefault();
              if (serial.sendToSlot(selectedSlot, sendInput)) {
                setSendInput("");
              }
            }}
          >
            <input
              className="input ffs-stream-input"
              value={sendInput}
              onChange={(e) => setSendInput(e.target.value)}
              placeholder={`Send JSON to ${selectedMeta.shortCode} (e.g. {"Lights":50})`}
            />
            <button
              type="submit"
              className="btn primary ffs-mini-btn"
              disabled={!serial.slots[selectedSlot]?.connected || !sendInput.trim()}
            >
              Send JSON
            </button>
          </form>
        </div>

        <div className="ffs-stream-log">
          {filteredStream.length === 0 ? (
            <div className="di-empty">
              Waiting for serial JSON data… Click <strong>Connect All</strong> above to open your USB hub devices.
            </div>
          ) : (
            filteredStream.map((l) => (
              <div key={l.id} className={`ffs-stream-line ${l.dir.toLowerCase()}`}>
                <span className="di-time">{l.at}</span>{" "}
                <span className="ffs-stream-dir">[{l.dir}]</span>{" "}
                <span className="ffs-stream-tag">[{l.shortCode}]</span> {l.text}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
