// Layout of the label sheet in the printer. All measurements in millimetres.
// TEST VALUES: check them against your actual sheet.
export const SHEET = {
  pageWidthMm: 148, // paper width (A5 = 148)
  pageHeightMm: 210, // paper height (A5 = 210)
  columns: 5, // labels across
  rows: 14, // labels down
  topMm: 6, // sheet top edge to the first label's top
  leftMm: 5, // sheet left edge to the first label's left
  gapXMm: 0, // space between labels sideways
  gapYMm: 0, // space between label rows
  showBorders: true, // true = draw a border around each label (for test prints)
  cellWidthMm: 26, // width of one sticker on the sheet
  cellHeightMm: 17, // height of one sticker on the sheet
};