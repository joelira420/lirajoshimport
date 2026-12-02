import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth";
import Sidebar from "./components/Sidebar";
import SettingsModal from "./components/SettingsModal";
import LoginScreen from "./screens/LoginScreen";
import { screensFor } from "./routes";
import ForcedPasswordScreen from "./screens/ForcedPasswordScreen";

const BASE_WIDTH = 1920;
const BASE_HEIGHT = 1080;

function useStandardViewport() {
  useEffect(() => {
    const applyScale = () => {
      const scaleX = window.innerWidth / BASE_WIDTH;
      const scaleY = window.innerHeight / BASE_HEIGHT;
      const scale = Math.max(Math.min(scaleX, scaleY, 1), 0.65);

      document.documentElement.style.zoom = String(scale);
      document.documentElement.style.setProperty("--scale", String(scale));
    };

    applyScale();
    window.addEventListener("resize", applyScale);
    return () => {
      window.removeEventListener("resize", applyScale);
      document.documentElement.style.zoom = "";
      document.documentElement.style.removeProperty("--scale");
    };
  }, []);
}

function AppContent() {
  const { user, loading } = useAuth();
  const [settingsOpen, setSettingsOpen] = useState(false);

  if (loading) {
    return (
      <div className="content">
        <p className="note">Loading…</p>
      </div>
    );
  }
  if (!user) return <LoginScreen />;
  if (user.mustChangePassword) return <ForcedPasswordScreen />;

  const allowed = screensFor(user.role);

  return (
    <div className="shell">
      <Sidebar
        settingsOpen={settingsOpen}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      <main className="content">
        <Routes>
          {allowed.map((s) => (
            <Route key={s.path} path={s.path} element={s.element} />
          ))}
          <Route
            path="/settings"
            element={<Navigate to={allowed[0].path} replace />}
          />
          {/* "/" and any screen your role may not open go to your first screen. */}
          <Route path="*" element={<Navigate to={allowed[0].path} replace />} />
        </Routes>
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}

export default function App() {
  useStandardViewport();

  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}