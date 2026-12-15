import StationScan from "../components/StationScan";

export default function PackagingScreen() {
  return (
    <StationScan
      apiBase="/api/packaging"
      role="packaging"
      title="Packaging"
      intro="Scan a unit to check its condition and feel. A unit that passes becomes finished goods."
      deviceTester={false}
    />
  );
}