import StationScan from "../components/StationScan";

export default function FtcScreen() {
  return (
    <StationScan
      apiBase="/api/ftc"
      role="ftc_repair"
      title="FTC"
      intro="Scan a unit to start testing at FTC."
    />
  );
}