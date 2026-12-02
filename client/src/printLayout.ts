// Layout of the label sheet in the printer. All measurements in millimetres.
// PLACEHOLDER VALUES: replace them with the measurements of your actual sheet.
export const SHEET = {
  columns: 5, // labels across
  rows: 14, // labels down
  topMm: 10, // sheet top edge to the first label's top
  leftMm: 8, // sheet left edge to the first label's left
  gapXMm: 1, // space between labels sideways
  gapYMm: 1, // space between label rows
  showBorders: true, // true = draw a border around each label (for test prints)
  cellWidthIn: 1, // width of one sticker on the sheet
  cellHeightIn: 0.5, // height of one sticker on the sheet
};