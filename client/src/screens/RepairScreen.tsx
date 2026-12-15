import StationScan from "../components/StationScan";

export default function RepairScreen() {
  return (
    <StationScan
      apiBase="/api/repair"
      role="ftc_repair"
      title="Repair"
      intro="Scan a repaired unit to check it and send it to Clearing."
    />
  );
}