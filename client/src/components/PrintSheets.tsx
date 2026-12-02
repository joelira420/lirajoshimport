import { createPortal } from "react-dom";
import type { Trf } from "../types";
import LabelPreview from "./LabelPreview";
import { SHEET } from "../printLayout";// Keep your existing SHEET import path if named differently

export type CompiledLabelItem = {
  trf: Trf;
  unitNumber: number;
};

type PrintSheetsProps = {
  trf?: Trf;
  numbers?: number[];
  items?: CompiledLabelItem[];
};

export default function PrintSheets({ trf, numbers, items }: PrintSheetsProps) {
  const allLabels: CompiledLabelItem[] =
    items ??
    (trf && numbers ? numbers.map((unitNumber) => ({ trf, unitNumber })) : []);

  if (allLabels.length === 0) return null;

  const perPage = SHEET.columns * SHEET.rows;
  const pages: CompiledLabelItem[][] = [];

  for (let i = 0; i < allLabels.length; i += perPage) {
    pages.push(allLabels.slice(i, i + perPage));
  }

  return createPortal(
    <div className="print-area">
      {pages.map((pageItems, pageIdx) => (
        <div
          key={pageIdx}
          className={`sheet-page ${SHEET.showBorders ? "show-borders" : ""}`}
          style={{
            paddingTop: `${SHEET.topMm}mm`,
            paddingLeft: `${SHEET.leftMm}mm`,
            gridTemplateColumns: `repeat(${SHEET.columns}, ${SHEET.cellWidthIn}in)`,
            gridTemplateRows: `repeat(${SHEET.rows}, ${SHEET.cellHeightIn}in)`,
            columnGap: `${SHEET.gapXMm}mm`,
            rowGap: `${SHEET.gapYMm}mm`,
          }}
        >
          {pageItems.map((item) => (
            <LabelPreview
              key={`${item.trf.trf}-${item.unitNumber}`}
              trf={item.trf}
              unitNumber={item.unitNumber}
              variant="print"
            />
          ))}
        </div>
      ))}
    </div>,
    document.body,
  );
}