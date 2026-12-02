import StationScan from "../components/StationScan";

export default function ClearingScreen() {
  return (
    <StationScan
      apiBase="/api/clearing"
      role="clearing"
      title="Clearing"
      intro="Scan a unit to start its second test at Clearing."
    />
  );
}