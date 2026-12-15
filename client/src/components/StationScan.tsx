import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useAuth } from "../auth";
import type { FfsAssignmentInfo, Mark, Role, ScanResponse, SubmitResponse, VisitState } from "../types";
import { formatUnitCode } from "../unitCode";
import DeviceTester from "./DeviceTester";
import LastFailureBanner from "./LastFailureBanner";
import SubmitDialog from "./SubmitDialog";
import { stationName } from "../statuses";
import CameraScanDialog from "./CameraScanDialog";

type Message = { kind: "ok" | "info" | "error"; text: string };

type PostResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function post<T>(url: string, body: unknown): Promise<PostResult<T>> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error ?? "Something went wrong." };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: "Cannot reach the server. Check that it is running." };
  }
}

function unitName(state: VisitState): string {
  return formatUnitCode(state.unit.po, state.unit.wipCode, state.unit.number);
}

// The station a unit goes to, as shown in the status bar, Submit popup, and confirmation banner.
function destinationName(status: string): string {
  if (status === "In repair") return "Repair";
  return status.replace(/^Awaiting /, "");
}

// Puts the cursor in an input without letting the page move. It remembers the
// scroll position of the window and of every panel around the input, and puts
// them back afterwards.
function focusWithoutScrolling(el: HTMLElement) {
  const saved: [Element, number][] = [];
  for (let p: Element | null = el.parentElement; p; p = p.parentElement) {
    saved.push([p, p.scrollTop]);
  }
  const x = window.scrollX;
  const y = window.scrollY;
  el.focus({ preventScroll: true });
  window.scrollTo(x, y);
  for (const [p, top] of saved) p.scrollTop = top;
}

type Props = {
  apiBase: string; // e.g. "/api/ftc"
  role: Role; // the only role that may scan here
  title: string; // e.g. "FTC"
  intro: string; // the line under the title
  deviceTester?: boolean; // show the Device tester button (default: yes)
};

type Group = VisitState["checklist"]["groups"][number];

export default function StationScan({ apiBase, role, title, intro, deviceTester = true }: Props) {
  const { user } = useAuth();
  const canScan = user?.role === role;

  const [open, setOpen] = useState<VisitState | null>(null);
  const [scanText, setScanText] = useState("");
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  // null = the default: the device tester is shown while a unit is open, hidden otherwise.
  const [showTester, setShowTester] = useState<boolean | null>(null);
  const [putBackOpen, setPutBackOpen] = useState(false);
  const [reason, setReason] = useState("wrong_unit");
  const [submitOpen, setSubmitOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [ffsSticker, setFfsSticker] = useState<{
    unitCode: string;
    assignment: FfsAssignmentInfo;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null); // the scrolling checklist panel
  const groupRefs = useRef<(HTMLDivElement | null)[]>([]); // one per checklist section

  // If this account already has a unit open (after a refresh, or on another PC), show it.
  useEffect(() => {
    if (!canScan) return;
    fetch(`${apiBase}/current`)
      .then((res) => res.json())
      .then((body) => setOpen(body.open ?? null))
      .catch(() => setOpen(null));
  }, [canScan, apiBase]);

  // The scanner types into the scan box, so keep the cursor there after any click.
  // Not while a popup (.overlay) is open: the popup keeps the cursor itself.
  useEffect(() => {
    if (!canScan) return;
    function refocus(e: MouseEvent) {
      if (document.querySelector(".overlay")) return;
      const tag = (e.target as HTMLElement).tagName;
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        if (inputRef.current) focusWithoutScrolling(inputRef.current);
      }
    }
    document.addEventListener("click", refocus);
    return () => document.removeEventListener("click", refocus);
  }, [canScan]);

  // The message in the top panel goes away by itself after a few seconds.
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => setMessage(null), 7000);
    return () => window.clearTimeout(t);
  }, [message]);

    // The scanner "types" the label text and presses Enter, which submits this form.
  function handleScan(e: FormEvent) {
    e.preventDefault();
    const code = scanText;
    setScanText("");
    void processCode(code);
  }

  // Sends a label's text to the server. Used by the USB scanner box and by the camera.
  async function processCode(raw: string) {
    const code = raw.trim();
    if (!code || busy || submitOpen) return;

    setBusy(true);
    const res = await post<ScanResponse>(`${apiBase}/scan`, { code });
    setBusy(false);

    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    const data = res.data;
    setOpen(data.state);
    if (data.action === "review") {
      // The second scan: show the Submit popup.
      setMessage(null);
      setSubmitOpen(true);
    } else if (data.action === "opened") {
      setMessage({
        kind: "info",
        text: `${unitName(data.state)} is open. Mark every item, then press Submit or scan the label again.`,
      });
    }
  }

  // Saves marks. Gives back true if it worked.
  async function mark(items: number[], result: Mark): Promise<boolean> {
    if (items.length === 0) return true;

    const res = await post<{ state: VisitState }>(`${apiBase}/mark`, {
      marks: items.map((no) => ({ no, result })),
    });
    if (res.ok) {
      setOpen(res.data.state);
      return true;
    }
    setMessage({ kind: "error", text: res.error });
    return false;
  }

  // Scrolls the checklist panel so section number `index` is at the top.
  // Past the last section it scrolls to the bottom.
  function scrollToGroup(index: number) {
    const list = listRef.current;
    if (!list) return;
    const target = groupRefs.current[index];
    const top = target
      ? target.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop - 8
      : list.scrollHeight;
    list.scrollTo({ top, behavior: "smooth" });
  }

  // Pass All never overrides an item you already marked Fail. Then go to the next section.
  async function passAll(index: number, g: Group) {
    if (!open) return;
    const ok = await mark(
      g.items.filter((i) => open.results[String(i.no)] !== "fail").map((i) => i.no),
      "pass",
    );
    if (ok) scrollToGroup(index + 1);
  }

  async function confirmSubmit(comment: string) {
    setSubmitting(true);
    const res = await post<SubmitResponse>(`${apiBase}/submit`, { comment });
    setSubmitting(false);
    setSubmitOpen(false);
    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    setOpen(null);
    setPutBackOpen(false);
    setShowTester(null);
    if (res.data.ffsAssignment) {
      setFfsSticker({
        unitCode: res.data.unitCode,
        assignment: res.data.ffsAssignment,
      });
      setMessage({
        kind: "ok",
        text: res.data.ffsAssignment.isSpare
          ? `${res.data.unitCode} sent to: ${destinationName(res.data.sentTo)} (FFS Spare — all ${res.data.ffsAssignment.poQty} sims filled).`
          : `${res.data.unitCode} assigned to Flight Sim #${res.data.ffsAssignment.simNumber} (${res.data.ffsAssignment.slotKey}) — put sticker #${res.data.ffsAssignment.simNumber}!`,
      });
    } else {
      setFfsSticker(null);
      setMessage({
        kind: res.data.outcome === "pass" ? "ok" : "info",
        text: `${res.data.unitCode} sent to: ${destinationName(res.data.sentTo)}.`,
      });
    }
  }

  async function confirmPutBack() {
    const res = await post<{ unitCode: string; backTo: string }>(`${apiBase}/putback`, { reason });
    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    setOpen(null);
    setPutBackOpen(false);
    setShowTester(null);
    setReason("wrong_unit");
    setMessage({
      kind: "info",
      text: `${res.data.unitCode} was put back (${res.data.backTo}). Nothing was sent on.`,
    });
  }

  const items = open ? open.checklist.groups.flatMap((g) => g.items) : [];
  const marked = open ? items.filter((i) => open.results[String(i.no)]).length : 0;
  const passed = open ? items.filter((i) => open.results[String(i.no)] === "pass").length : 0;
  const failed = open ? items.filter((i) => open.results[String(i.no)] === "fail").length : 0;
  const failedTexts = open
    ? items.filter((i) => open.results[String(i.no)] === "fail").map((i) => i.text)
    : [];
  // At FTC and Clearing a Fail must be recorded, so Put back is off while one is marked.
  const putBackBlocked = open ? !open.requireAllPass && failed > 0 : false;
  // Submit waits until every item is marked (and, at Repair, until none is Fail).
  const submitBlocked = open ? marked < items.length || (open.requireAllPass && failed > 0) : true;
  const goesTo = open ? destinationName(failed > 0 ? open.next.fail : open.next.pass) : "";
  const testerOn = deviceTester && (showTester ?? open !== null);

  return (
    <div className={open ? "st-page" : "st-idle"}>
       {cameraOpen && (
        <CameraScanDialog
          onCancel={() => setCameraOpen(false)}
          onScan={(text) => {
            setCameraOpen(false);
            void processCode(text);
          }}
        />
      )}
      {/* Panel 1: station, message, and the main buttons */}
      <div className="st-panel st-bar">
        <div className="st-bar-title">
          <h2>{title}</h2>
          {message ? <p className={`st-msg ${message.kind}`}>{message.text}</p> : <p>{intro}</p>}
        </div>
        <div className="st-bar-actions">
          {canScan && (
            <button
              className="btn"
              type="button"
              disabled={busy || submitOpen}
              onClick={() => setCameraOpen(true)}
            >
              Scan with camera
            </button>
          )}
          {open && (
            <button
              className="btn"
              type="button"
              disabled={putBackBlocked}
              title={
                putBackBlocked
                  ? "Not available while an item is marked Fail. Submit the unit so the failure is recorded."
                  : "Close this unit without sending it on"
              }
              onClick={() => setPutBackOpen((p) => !p)}
            >
              Put back
            </button>
          )}
          {deviceTester && (
            <button className="btn" type="button" onClick={() => setShowTester(!testerOn)}>
              {testerOn ? "Hide device tester" : "Show device tester"}
            </button>
          )}
          {open && (
            <button
              className="btn primary"
              type="button"
              disabled={submitBlocked}
              onClick={() => setSubmitOpen(true)}
            >
              Submit
            </button>
          )}
        </div>
      </div>

      {/* The scan box. While a unit is open it is hidden, but the scanner still types into it. */}
      {canScan ? (
        <form className={open ? "st-scan-hidden" : "st-panel st-scan"} onSubmit={handleScan}>
          <label className="field-label" htmlFor="scan-input">
            Scan a label
          </label>
          <input
            id="scan-input"
            ref={inputRef}
            className="input"
            value={scanText}
            onChange={(e) => setScanText(e.target.value)}
            placeholder="Click here, then scan"
            autoComplete="off"
            inputMode="none"
            autoFocus
          />
        </form>
      ) : (
        <p className="msg info">View only: your account cannot scan at {title}.</p>
      )}

      {!open && ffsSticker && (
        <div className="st-panel ffs-sticker-banner" role="status">
          <div className="ffs-sticker-badge">
            {ffsSticker.assignment.isSpare
              ? "SPARE"
              : `SIM #${ffsSticker.assignment.simNumber}`}
          </div>
          <div className="ffs-sticker-info">
            <div className="ffs-sticker-title">
              {ffsSticker.assignment.isSpare
                ? "All Flight Sims Filled — Mark as Spare"
                : `Put Sticker "${ffsSticker.assignment.simNumber}" on this Product`}
            </div>
            <div className="ffs-sticker-sub">
              Unit <strong>{ffsSticker.unitCode}</strong> · Slot{" "}
              <strong>{ffsSticker.assignment.slotKey}</strong> · Status:{" "}
              <strong>Awaiting FFS installation</strong>
            </div>
          </div>
          <button className="btn" type="button" onClick={() => setFfsSticker(null)}>
            Dismiss
          </button>
        </div>
      )}

      {!open && testerOn && (
        <div className="st-panel st-tester-idle">
          <DeviceTester />
        </div>
      )}

      {open && (
        <>
          {putBackOpen && !putBackBlocked && (
            <div className="st-panel st-putback">
              <h3 className="card-title">Put this unit back?</h3>
              <p className="note">
                The unit goes back to where it was before you scanned it. Your Pass/Fail marks on
                it are cleared (a copy stays in the log).
              </p>
              <label className="radio-row">
                <input
                  type="radio"
                  name="putback-reason"
                  checked={reason === "wrong_unit"}
                  onChange={() => setReason("wrong_unit")}
                />
                Scanned the wrong unit
              </label>
              <label className="radio-row">
                <input
                  type="radio"
                  name="putback-reason"
                  checked={reason === "other"}
                  onChange={() => setReason("other")}
                />
                Other
              </label>
              <div className="putback-actions">
                <button className="btn" type="button" onClick={() => setPutBackOpen(false)}>
                  Cancel
                </button>
                <button className="btn primary" type="button" onClick={confirmPutBack}>
                  Put back
                </button>
              </div>
            </div>
          )}

          {/* Panel 2: which product, and how the checklist is going */}
          <div className="st-panel st-id">
            <dl className="st-fields">
              <div>
                <dt>PO #</dt>
                <dd>{open.unit.po}</dd>
              </div>
              <div>
                <dt>TRF</dt>
                <dd>{open.unit.trf}</dd>
              </div>
              <div>
                <dt>Product code</dt>
                <dd>{open.unit.wipCode}</dd>
              </div>
              <div>
                <dt>Product number</dt>
                <dd>{String(open.unit.number).padStart(3, "0")}</dd>
              </div>
            </dl>
            <dl className="st-fields st-results">
              <div>
                <dt>Progress</dt>
                <dd>
                  {marked}/{items.length}
                </dd>
              </div>
              <div>
                <dt>Passed</dt>
                <dd className="pass">{passed}</dd>
              </div>
              <div>
                <dt>Failed</dt>
                <dd className={failed > 0 ? "fail" : ""}>{failed}</dd>
              </div>
              <div>
                <dt>Goes to</dt>
                <dd className="small">{goesTo}</dd>
              </div>
            </dl>
          </div>

          <div className={testerOn ? "st-body" : "st-body one"}>
            {/* Panel 3: the checklist */}
            <section className="st-panel st-list-panel">
              <div className="st-panel-title">
                Checklist
                <span>
                  {marked} / {items.length} answered
                </span>
              </div>
              <div className="st-scroll" ref={listRef}>
                {open.lastFailure && (
                  <LastFailureBanner
                    station={stationName(open.lastFailure.station)}
                    username={open.lastFailure.username}
                    at={open.lastFailure.at}
                    items={open.lastFailure.items}
                    comment={open.lastFailure.comment}
                  />
                )}

                {open.checklist.groups.map((g, gi) => (
                  <div
                    className="st-group"
                    key={`${gi}-${g.title}`}
                    ref={(el) => {
                      groupRefs.current[gi] = el;
                    }}
                  >
                    <div className="st-group-head">
                      <h3>{g.title}</h3>
                      <button className="btn" type="button" onClick={() => passAll(gi, g)}>
                        Pass All
                      </button>
                    </div>
                    {g.items.map((it) => {
                      const r = open.results[String(it.no)];
                      const lf = open.lastFailure;
                      const flagged = lf
                        ? lf.items.some((f) => f.group === g.title && f.text === it.text)
                        : false;
                      return (
                        <div className="st-item" key={it.no}>
                          <span className="st-item-no">{it.no}.</span>
                          <span className="st-item-text">
                            {it.text}
                            {flagged && lf && (
                              <span className="flag">Failed at {stationName(lf.station)}</span>
                            )}
                          </span>
                          <button
                            type="button"
                            className={r === "pass" ? "mark pass active" : "mark pass"}
                            onClick={() => mark([it.no], "pass")}
                          >
                            Pass
                          </button>
                          <button
                            type="button"
                            className={r === "fail" ? "mark fail active" : "mark fail"}
                            onClick={() => mark([it.no], "fail")}
                          >
                            Fail
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}

                {open.requireAllPass && failed > 0 ? (
                  <p className="note">
                    Every item must be Pass before this unit can be sent on. Fix it and mark Pass,
                    or use Put back to leave it in repair.
                  </p>
                ) : (
                  <p className="note">
                    When every item is marked, press Submit or scan the label again.
                  </p>
                )}
              </div>
            </section>

            {/* Panel 4: the device tester */}
            {testerOn && (
              <section className="st-panel st-tester-panel">
                <div className="st-panel-title">Device tester</div>
                <div className="st-scroll">
                  <DeviceTester />
                </div>
              </section>
            )}
          </div>

          {submitOpen && (
            <SubmitDialog
              destination={goesTo}
              trf={open.unit.trf}
              po={open.unit.po}
              wipCode={open.unit.wipCode}
              productNumber={String(open.unit.number).padStart(3, "0")}
              failedTexts={failedTexts}
              busy={submitting}
              onCancel={() => setSubmitOpen(false)}
              onConfirm={confirmSubmit}
            />
          )}
        </>
      )}
    </div>
  );
}