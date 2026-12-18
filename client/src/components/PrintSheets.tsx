import { createPortal } from "react-dom";
import type { Trf } from "../types";
import LabelPreview from "./LabelPreview";
import { SHEET } from "../printLayout";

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
      <style>{`@page { size: ${SHEET.pageWidthMm}mm ${SHEET.pageHeightMm}mm; margin: 0; }`}</style>
      {pages.map((pageItems, pageIdx) => (
        <div
          key={pageIdx}
          className={`sheet-page ${SHEET.showBorders ? "show-borders" : ""}`}
          style={{
            paddingTop: `${SHEET.topMm}mm`,
            paddingLeft: `${SHEET.leftMm}mm`,
            width: `${SHEET.pageWidthMm}mm`,
            height: `${SHEET.pageHeightMm - 1}mm`,
            gridTemplateColumns: `repeat(${SHEET.columns}, ${SHEET.cellWidthMm}mm)`,
            gridTemplateRows: `repeat(${SHEET.rows}, ${SHEET.cellHeightMm}mm)`,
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
