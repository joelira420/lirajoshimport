import { QRCodeSVG } from "qrcode.react";
import { formatProductNumber, qrPayload } from "../unitCode";
import type { Trf } from "../types";

type LabelPreviewProps = {
  trf: Trf;
  unitNumber: number;
  variant?: "preview" | "print";
};

export default function LabelPreview({
  trf,
  unitNumber,
  variant = "print",
}: LabelPreviewProps) {
  if (variant === "preview") {
    return (
      <div className="preview-live-wrap">
        <div className="preview-qr-box">
          <QRCodeSVG
            value={qrPayload(trf, unitNumber)}
            size={100}
            level="M"
            marginSize={1}
          />
        </div>
        <div className="preview-meta">
          <div className="preview-meta-title">{trf.wipCode}</div>
          <div>PO {trf.po}</div>
          <div>TRF {trf.trf}</div>  
          <div>No. {formatProductNumber(unitNumber)}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="label">
      <div className="label-qr">
        <QRCodeSVG
          value={qrPayload(trf, unitNumber)}
          size={40}
          level="M"
          marginSize={1}
        />
      </div>
      <div className="label-text">
        <div className="label-product">{trf.wipCode}</div>
        <div>PO {trf.po}</div>
        <div>TRF {trf.trf}</div>
        <div>No. {formatProductNumber(unitNumber)}</div>
      </div>
    </div>
  );
}