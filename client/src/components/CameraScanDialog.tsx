import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onScanRef = useRef(onScan);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("Point the camera at the label's QR code.");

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
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    let done = false;

    function stopCamera() {
      window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    }

    // Looks at the current camera picture for a QR code.
    function tick() {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (done || !video || !canvas || video.readyState < 2 || video.videoWidth === 0) return;

      // A smaller picture is faster to read.
      const scale = Math.min(1, 960 / video.videoWidth);
      const w = Math.round(video.videoWidth * scale);
      const h = Math.round(video.videoHeight * scale);
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, w, h);

      const code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, {
        inversionAttempts: "dontInvert",
      });
      if (!code) return;

      const text = code.data.trim();
      if (!isOurLabel(text)) {
        setHint("That QR code is not an Aeroworks label. Try the label again.");
        return;
      }
      done = true;
      stopCamera();
      onScanRef.current(text);
    }

    async function start() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError(
          "The camera needs a secure connection. Open the app with https:// and make sure this device trusts the certificate.",
        );
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
      } catch (err) {
        const name = (err as { name?: string }).name;
        if (name === "NotAllowedError") {
          setError(
            "Camera permission was denied. Allow the camera for this site in the browser or device settings, then try again.",
          );
        } else if (name === "NotFoundError") {
          setError("No camera was found on this device.");
        } else {
          setError("Could not start the camera. Close other apps that use it and try again.");
        }
        return;
      }
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      timer = window.setInterval(tick, 150);
    }

    void start();
    return () => {
      stopped = true;
      stopCamera();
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
        <canvas ref={canvasRef} hidden />
        <div className="dialog-actions">
          <button className="btn" type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}