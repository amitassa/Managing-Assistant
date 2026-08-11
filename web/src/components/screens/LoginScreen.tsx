import { useState, type FormEvent } from "react";
import { api } from "../../api";
import type { CurrentUser } from "../../api";

interface Props {
  onLoggedIn: (user: CurrentUser) => void;
}

// No sidebar — this is the only screen that renders before there is a user. Centred .ma-card,
// same input/button vocabulary as every other form in the app.
export function LoginScreen({ onLoggedIn }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      onLoggedIn(await api.login(username, password));
    } catch (err) {
      setError((err as Error).message);
      setSubmitting(false);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        background: "var(--color-bg)",
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="ma-card"
        style={{ width: "100%", maxWidth: 380, padding: "34px 32px" }}
      >
        <h1 style={{ fontSize: 28, margin: "0 0 4px" }}>עוזר הניהול</h1>
        <p style={{ margin: "0 0 24px", fontSize: 15, color: "var(--color-neutral-600)" }}>
          התחברות למערכת
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>שם משתמש</span>
            <input
              className="ma-input"
              autoFocus
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>סיסמה</span>
            <input
              className="ma-input"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        </div>

        {error && <p className="ma-error" style={{ marginBlock: "16px 0" }}>{error}</p>}

        <button
          type="submit"
          className="ma-btn"
          disabled={submitting}
          style={{ width: "100%", marginBlockStart: 20, justifyContent: "center" }}
        >
          {submitting ? "מתחבר..." : "כניסה"}
        </button>
      </form>
    </div>
  );
}
