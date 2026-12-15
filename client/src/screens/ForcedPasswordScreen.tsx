import { useAuth } from "../auth";
import ChangePasswordForm from "../components/ChangePasswordForm";

// Shown instead of the whole app until the person chooses their own password.
export default function ForcedPasswordScreen() {
  const { user, logout } = useAuth();

  return (
    <div className="login-page">
      <div className="card login-card">
        <h2>Choose a new password</h2>
        <p className="note">
          {user?.displayName}, you are using a starting password. Choose your own before you
          continue. Type the starting password as the current password.
        </p>
        {/* The page reloads after the change, so the app starts fresh with the new login state. */}
        <ChangePasswordForm onDone={() => window.location.reload()} />
        <button className="btn" type="button" onClick={logout}>
          Log out
        </button>
      </div>
    </div>
  );
}