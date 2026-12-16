import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import ConfirmDialog from "../components/ConfirmDialog";
import NamesInput from "../components/NamesInput";
import { getJson, sendJson } from "../getJson";
import type { Role } from "../types";

type Account = {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  active: boolean;
  mustChangePassword: boolean;
  assemblerNames: string[];
  canTestAny: boolean;
  openUnit: string | null;
};

type FormValues = {
  username: string;
  displayName: string;
  role: Role;
  assemblerNames: string[];
};

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: "rmtc", label: "RMTC" },
  { value: "ftc_repair", label: "FTC / Repair" },
  { value: "assembler", label: "Assembler (FFS)" },
  { value: "clearing", label: "Clearing" },
  { value: "packaging", label: "Packaging" },
];

function roleLabel(role: Role): string {
  if (role === "supervisor") return "Supervisor";
  return ROLE_OPTIONS.find((r) => r.value === role)?.label ?? role;
}

const EMPTY: FormValues = {
  username: "",
  displayName: "",
  role: "ftc_repair",
  assemblerNames: [],
};

type FormProps = {
  mode: "create" | "edit";
  initial: FormValues;
  knownNames: string[];
  busy: boolean;
  error: string;
  submitLabel: string;
  onSubmit: (v: FormValues) => void;
  onCancel?: () => void;
};

function AccountForm(p: FormProps) {
  const [values, setValues] = useState<FormValues>(p.initial);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    p.onSubmit(values);
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="acc-field">
        <label className="acc-label" htmlFor="acc-username">
          Username <span className="acc-req">*</span>
        </label>
        <input
          id="acc-username"
          className="acc-input"
          value={values.username}
          disabled={p.mode === "edit"}
          onChange={(e) =>
            setValues({
              ...values,
              username: e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ""),
            })
          }
          placeholder="First initial and last name, e.g. jdelacruz"
          autoComplete="off"
          autoFocus={p.mode === "create"}
        />
      </div>

      <div className="acc-field">
        <label className="acc-label" htmlFor="acc-name">
          Name <span className="acc-req">*</span>
        </label>
        <input
          id="acc-name"
          className="acc-input"
          value={values.displayName}
          onChange={(e) => setValues({ ...values, displayName: e.target.value })}
          placeholder="Full name shown on screens"
          autoComplete="off"
          autoFocus={p.mode === "edit"}
        />
      </div>

      <div className="acc-field">
        <label className="acc-label" htmlFor="acc-role">
          Role
        </label>
        <select
          id="acc-role"
          className="acc-select"
          value={values.role}
          onChange={(e) => setValues({ ...values, role: e.target.value as Role })}
        >
          {ROLE_OPTIONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      {values.role === "ftc_repair" && (
        <div className="acc-field">
          <NamesInput
            names={values.assemblerNames}
            known={p.knownNames}
            onChange={(names) => setValues({ ...values, assemblerNames: names })}
          />
        </div>
      )}

      {p.error && <p className="acc-form-error">{p.error}</p>}

      {p.onCancel ? (
        <div className="acc-modal-actions">
          <button
            className="acc-cancel-btn"
            type="button"
            disabled={p.busy}
            onClick={p.onCancel}
          >
            Cancel
          </button>
          <button className="acc-save-btn" type="submit" disabled={p.busy}>
            {p.submitLabel}
          </button>
        </div>
      ) : (
        <button className="acc-submit-btn" type="submit" disabled={p.busy}>
          {p.submitLabel}
        </button>
      )}
    </form>
  );
}

type Confirm = { kind: "disable" | "reset" | "remove"; account: Account };

export default function AccountsScreen() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [knownNames, setKnownNames] = useState<string[]>([]);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createKey, setCreateKey] = useState(0);
  const [createError, setCreateError] = useState("");

  const [editing, setEditing] = useState<Account | null>(null);
  const [editError, setEditError] = useState("");
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const load = useCallback(async () => {
    const [a, n] = await Promise.all([
      getJson<{ accounts: Account[] }>("/api/accounts"),
      getJson<{ names: string[] }>("/api/accounts/assembler-names"),
    ]);
    if (a.ok) setAccounts(a.data.accounts);
    else setMessage({ kind: "error", text: a.error });
    if (n.ok) setKnownNames(n.data.names);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!createOpen && !editing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        setCreateOpen(false);
        setEditing(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [createOpen, editing, busy]);

  function openCreateModal() {
    setCreateError("");
    setCreateKey((k) => k + 1);
    setCreateOpen(true);
  }

  async function createAccount(v: FormValues) {
    setBusy(true);
    setCreateError("");
    const res = await sendJson<{ username: string }>("POST", "/api/accounts", v);
    setBusy(false);
    if (!res.ok) {
      setCreateError(res.error);
      return;
    }
    setCreateOpen(false);
    setCreateKey((k) => k + 1);
    setMessage({
      kind: "ok",
      text: `Account ${res.data.username} was created. The starting password is "default", and they must choose a new one at first login.`,
    });
    load();
  }

  async function saveEdit(v: FormValues) {
    if (!editing) return;
    setBusy(true);
    setEditError("");
    const res = await sendJson("PATCH", `/api/accounts/${editing.id}`, {
      displayName: v.displayName,
      role: v.role,
      assemblerNames: v.assemblerNames,
    });
    setBusy(false);
    if (!res.ok) {
      setEditError(res.error);
      return;
    }
    setMessage({ kind: "ok", text: `Saved changes to ${editing.username}.` });
    setEditing(null);
    load();
  }

  async function runAction(kind: "disable" | "enable" | "reset-password" | "remove", a: Account) {
    setBusy(true);
    const res = await sendJson("POST", `/api/accounts/${a.id}/${kind}`, {});
    setBusy(false);
    setConfirm(null);
    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    const text =
      kind === "remove"
        ? `${a.username} was removed. Their past work stays in the history.`
        : kind === "disable"
          ? `${a.username} was disabled and signed out.`
          : kind === "enable"
            ? `${a.username} was enabled.`
            : `${a.username} was reset to the starting password "default". They must choose a new one at next login.`;
    setMessage({ kind: "ok", text });
    load();
  }

  return (
    <div className="acc-page">
      <div className="acc-header">
        <div>
          <h2 className="acc-title">Accounts</h2>
          <p className="acc-subtitle">
            Create and manage accounts. Only the supervisor can see this page.
          </p>
        </div>
        <button className="acc-create-btn" type="button" onClick={openCreateModal}>
          Create New Account
        </button>
      </div>

      {message && <p className={`msg acc-banner ${message.kind}`}>{message.text}</p>}

      <div className="acc-card">
        <h3 className="acc-card-title">Accounts</h3>
        <div className="acc-table-scroll">
          <table className="acc-table">
            <thead>
              <tr>
                <th>Username</th>
                <th>Name</th>
                <th>Role</th>
                <th>Assembler names</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id}>
                  <td>{a.username}</td>
                  <td>{a.displayName}</td>
                  <td>{roleLabel(a.role)}</td>
                  <td>
                    {a.canTestAny ? (
                      <span className="status-chip">Any assembler</span>
                    ) : (
                      a.assemblerNames.join("; ")
                    )}
                  </td>
                  <td>
                    <div className="acc-status-main">{a.active ? "Active" : "Disabled"}</div>
                    {a.active && a.mustChangePassword && (
                      <div className="muted-cell">Starting password</div>
                    )}
                    {a.openUnit && <div className="muted-cell">Open unit: {a.openUnit}</div>}
                  </td>
                  <td className="acc-actions-cell">
                    {a.role === "supervisor" ? (
                      <span className="muted-cell">Supervisor account</span>
                    ) : (
                      <div className="acc-row-actions">
                        <button
                          className="acc-action-btn"
                          type="button"
                          onClick={() => {
                            setEditError("");
                            setEditing(a);
                          }}
                        >
                          Edit
                        </button>
                        {a.active ? (
                          <button
                            className="acc-action-btn"
                            type="button"
                            onClick={() => setConfirm({ kind: "disable", account: a })}
                          >
                            Disable
                          </button>
                        ) : (
                          <button
                            className="acc-action-btn"
                            type="button"
                            onClick={() => runAction("enable", a)}
                          >
                            Enable
                          </button>
                        )}
                        <button
                          className="acc-action-btn"
                          type="button"
                          onClick={() => setConfirm({ kind: "reset", account: a })}
                        >
                      Reset password
                        </button>
                        <button
                          className="acc-action-btn"
                          type="button"
                          onClick={() => setConfirm({ kind: "remove", account: a })}
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {createOpen && (
        <div
          className="acc-modal-overlay"
          onClick={() => {
            if (!busy) setCreateOpen(false);
          }}
        >
          <div
            className="acc-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-account-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="new-account-title" className="acc-modal-title">
              New Account
            </h3>
            <AccountForm
              key={createKey}
              mode="create"
              initial={EMPTY}
              knownNames={knownNames}
              busy={busy}
              error={createError}
              submitLabel="Create Account"
              onSubmit={createAccount}
            />
          </div>
        </div>
      )}

      {editing && (
        <div
          className="acc-modal-overlay"
          onClick={() => {
            if (!busy) setEditing(null);
          }}
        >
          <div
            className="acc-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-account-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="edit-account-title" className="acc-modal-title">
              Edit {editing.username}
            </h3>
            <AccountForm
              mode="edit"
              initial={{
                username: editing.username,
                displayName: editing.displayName,
                role: editing.role,
                assemblerNames: editing.assemblerNames,
              }}
              knownNames={knownNames}
              busy={busy}
              error={editError}
              submitLabel="Save"
              onSubmit={saveEdit}
              onCancel={() => setEditing(null)}
            />
          </div>
        </div>
      )}

      {confirm && confirm.kind === "disable" && (
        <ConfirmDialog
          title={`Disable ${confirm.account.username}?`}
          confirmLabel="Disable"
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => runAction("disable", confirm.account)}
        >
          <p>
            {confirm.account.displayName} will be signed out and cannot log in until the account is
            enabled again.
          </p>
          {confirm.account.openUnit && (
            <p className="warn">
              This account has {confirm.account.openUnit} open. The unit stays locked until a
              supervisor releases it.
            </p>
          )}
        </ConfirmDialog>
      )}

      {confirm && confirm.kind === "remove" && (
        <ConfirmDialog
          title={`Remove ${confirm.account.username}?`}
          confirmLabel="Remove account"
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => runAction("remove", confirm.account)}
        >
          <p>
            {confirm.account.displayName} will be signed out and the account will leave this list
            for good. Everything they did stays in the history. This cannot be undone from this
            page, and the username cannot be used again.
          </p>
          {confirm.account.openUnit && (
            <p className="warn">
              This account has {confirm.account.openUnit} open. Release that unit first.
            </p>
          )}
        </ConfirmDialog>
      )}

      {confirm && confirm.kind === "reset" && (
        <ConfirmDialog
          title={`Reset password for ${confirm.account.username}?`}
          confirmLabel="Reset password"
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => runAction("reset-password", confirm.account)}
        >
          <p>
            The password goes back to "default", {confirm.account.displayName} is signed out, and
            must choose a new password at next login.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}