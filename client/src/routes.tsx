import type { ReactElement } from "react";
import type { Role } from "./types";
import RmtcScreen from "./screens/RmtcScreen";
import FtcScreen from "./screens/FtcScreen";
import ClearingScreen from "./screens/ClearingScreen";
import PackagingScreen from "./screens/PackagingScreen";
import RepairScreen from "./screens/RepairScreen";
import FfsInstallScreen from "./screens/FfsInstallScreen";
import FfsTestingScreen from "./screens/FfsTestingScreen";
import TrfProgressScreen from "./screens/TrfProgressScreen";
import UnitHistoryScreen from "./screens/UnitHistoryScreen";
import AccountsScreen from "./screens/AccountsScreen";

export type ScreenDef = {
  label: string;
  path: string;
  element: ReactElement;
  roles: Role[]; // who may open this screen
};

const everyone: Role[] = ["ftc_repair", "clearing", "packaging", "supervisor", "rmtc", "assembler"];

export const screens: ScreenDef[] = [
  { label: "Generate Label", path: "/rmtc", element: <RmtcScreen />, roles: ["rmtc", "supervisor"] },
  { label: "FTC", path: "/ftc", element: <FtcScreen />, roles: ["ftc_repair", "supervisor"] },
  { label: "Clearing", path: "/clearing", element: <ClearingScreen />, roles: ["clearing", "supervisor"] },
  { label: "Packaging", path: "/packaging", element: <PackagingScreen />, roles: ["packaging", "supervisor"] },
  { label: "Repair", path: "/repair", element: <RepairScreen />, roles: ["ftc_repair", "supervisor"] },
  { label: "FFS Install", path: "/ffs-install", element: <FfsInstallScreen />, roles: ["ftc_repair", "assembler", "supervisor"] },
  { label: "FFS Testing", path: "/ffs-testing", element: <FfsTestingScreen />, roles: ["supervisor"] },
  { label: "TRF progress", path: "/trf", element: <TrfProgressScreen />, roles: everyone },
  { label: "Unit history", path: "/unit", element: <UnitHistoryScreen />, roles: everyone },
  { label: "Accounts", path: "/accounts", element: <AccountsScreen />, roles: ["supervisor"] },
];

export function screensFor(role: Role): ScreenDef[] {
  return screens.filter((s) => s.roles.includes(role));
}