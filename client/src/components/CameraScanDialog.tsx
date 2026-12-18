import { useEffect, useRef, useState } from "react";
import QrScanner from "qr-scanner";
import { checkCharacter } from "../unitCode";

type Props = {
  onScan: (text: string) => void; // called once, with the label text
  onCancel: () => void;
};

// Is this QR text one of our labels? Same rule as the server:
// PO/TRF/WIP code/product number/assembler/check character
function isOurLabel(text: string): boolean {
  const parts = text.split("/");
  if (parts.length !== 6) return false;
  return checkCharacter(parts.slice(0, 5).join("/")) === parts[5];
}

// A popup with the camera. It closes itself after reading one label.
export default function CameraScanDialog({ onScan, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const scannerRef = useRef<QrScanner | null>(null);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("Point the camera at the label's QR code.");
  const [hasFlash, setHasFlash] = useState(false);

  // Always call the newest onScan without restarting the camera.
  useEffect(() => {
    onScanRef.current = onScan;
  });

  // Escape closes the popup.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "The camera needs a secure connection. Open the app with https:// and make sure this device trusts the certificate.",
      );
      return;
    }

    let done = false;
    let cancelled = false;

    const scanner = new QrScanner(
      video,
      (result) => {
        if (done) return;
        const text = result.data.trim();
        if (!isOurLabel(text)) {
          setHint("That QR code is not an Aeroworks label. Try the label again.");
          return;
        }
        done = true;
        scanner.stop();
        onScanRef.current(text);
      },
      {
        preferredCamera: "environment",
        returnDetailedScanResult: true,
        maxScansPerSecond: 25,
        highlightScanRegion: false,
        highlightCodeOutline: false,
        // Read a big centre square at a high resolution. The default shrinks the
        // picture to 400 px, which is too small for a long label like ours.
        calculateScanRegion: (v) => {
          const size = Math.round(Math.min(v.videoWidth, v.videoHeight) * 0.85);
          return {
            x: Math.round((v.videoWidth - size) / 2),
            y: Math.round((v.videoHeight - size) / 2),
            width: size,
            height: size,
            downScaledWidth: 1000,
            downScaledHeight: 1000,
          };
        },
      },
    );
    scannerRef.current = scanner;

    scanner
      .start()
      .then(async () => {
        if (cancelled) return;
        setHasFlash(await scanner.hasFlash().catch(() => false));
      })
      .catch((err) => {
        if (cancelled) return;
        const text = String(err);
        if (/NotAllowed|Permission/i.test(text)) {
          setError(
            "Camera permission was denied. Allow the camera for this site in the browser or device settings, then try again.",
          );
        } else if (/NotFound|Camera not found/i.test(text)) {
          setError("No camera was found on this device.");
        } else {
          setError("Could not start the camera. Close other apps that use it and try again.");
        }
      });

    return () => {
      cancelled = true;
      scanner.stop();
      scanner.destroy();
      scannerRef.current = null;
    };
  }, []);

  return (
    <div className="overlay">
      <div className="dialog cam-dialog" role="dialog" aria-modal="true" aria-label="Scan with camera">
        <h3 className="dialog-title">Scan with camera</h3>
        {error ? (
          <p className="msg error">{error}</p>
        ) : (
          <>
            <div className="cam-box">
              <video ref={videoRef} className="cam-video" playsInline muted />
              <div className="cam-frame" />
            </div>
            <p className="cam-hint">{hint}</p>
          </>
        )}
        <div className="dialog-actions">
          {hasFlash && (
            <button
              className="btn"
              type="button"
              onClick={() => void scannerRef.current?.toggleFlash()}
            >
              Light
            </button>
          )}
          <button className="btn" type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}