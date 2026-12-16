import { useState } from "react";
import { useAuth } from "../auth";
import ChangePasswordForm from "../components/ChangePasswordForm";

export default function SettingsScreen() {
  const { user } = useAuth();
  const [done, setDone] = useState(false);

  return (
    <>
      <div className="screen-head">
        <div>
          <h2>Settings</h2>
          <p>
            {user?.displayName} · {user?.username}
          </p>
        </div>
      </div>

      <div className="card settings-card">
        <h3 className="card-title">Change password</h3>
        {done && <p className="msg ok">Your password was changed.</p>}
        <ChangePasswordForm onAttempt={() => setDone(false)} onDone={() => setDone(true)} />
      </div>
    </>
  );
}