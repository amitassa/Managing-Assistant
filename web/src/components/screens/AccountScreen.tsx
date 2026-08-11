import { useState, type FormEvent } from "react";
import { api } from "../../api";
import { roleLabel } from "../../lib/derived";
import { useUser } from "../../user";

const MIN_PASSWORD_LENGTH = 8;

const ROLE_LABELS: Record<string, string> = {
  Manager: "מנהל מדור",
  Viewer: "צפייה",
};

// "החשבון שלי" — reachable by every logged-in user, admins and viewers alike, which is exactly
// why it can't live inside AdminScreen. Density follows ProjectDetailScreen's right rail.
export function AccountScreen() {
  const user = useUser();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(false);

    // Checked here rather than on the server: the confirmation field exists only to catch a
    // typo in this form, so there is nothing for the API to validate.
    if (newPassword !== confirmPassword) {
      setError("הסיסמה החדשה ואימות הסיסמה אינם זהים");
      return;
    }

    setSubmitting(true);
    try {
      await api.changeOwnPassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 620 }}>
      <header>
        <h1 style={{ fontSize: 36, margin: "0 0 4px" }}>החשבון שלי</h1>
        <p style={{ margin: 0, fontSize: 15, color: "var(--color-neutral-600)" }}>
          פרטי המשתמש, ההרשאות שלי והחלפת סיסמה
        </p>
      </header>

      <div className="ma-card" style={{ padding: "22px 24px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBlockEnd: 18 }}>
          <span className="ma-avatar" style={{ background: "var(--color-neutral-900)", color: "#fff" }}>
            {user.username.trim().charAt(0)}
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 17 }}>{user.username}</div>
            <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)", marginBlockStart: 2 }}>
              {roleLabel(user)}
            </div>
          </div>
        </div>

        <h3 style={{ fontSize: 15, margin: "0 0 10px" }}>המדורים שלי</h3>
        {user.isAdmin ? (
          <p className="ma-muted" style={{ margin: 0 }}>
            כמנהל מערכת יש לך גישה לכל המדורים.
          </p>
        ) : user.sections.length === 0 ? (
          <p className="ma-muted" style={{ margin: 0 }}>
            עדיין לא ניתנו לך הרשאות לאף מדור. פנה למנהל המערכת או למנהל המדור.
          </p>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
            {user.sections.map((section) => (
              <span key={section.id} className="ma-chip" style={{ color: "var(--color-neutral-700)" }}>
                {section.name} · {ROLE_LABELS[section.role]}
              </span>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="ma-card" style={{ padding: "22px 24px" }}>
        <h3 style={{ fontSize: 15, margin: "0 0 14px" }}>החלפת סיסמה</h3>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>סיסמה נוכחית</span>
            <input
              className="ma-input"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>סיסמה חדשה</span>
            <input
              className="ma-input"
              type="password"
              autoComplete="new-password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <span style={{ fontSize: 12, color: "var(--color-neutral-600)" }}>
              לפחות {MIN_PASSWORD_LENGTH} תווים
            </span>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>אימות סיסמה חדשה</span>
            <input
              className="ma-input"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </label>
        </div>

        {error && <p className="ma-error" style={{ marginBlock: "14px 0" }}>{error}</p>}
        {done && (
          <p className="ma-muted" style={{ marginBlock: "14px 0" }}>
            הסיסמה הוחלפה בהצלחה.
          </p>
        )}

        <button type="submit" className="ma-btn" disabled={submitting} style={{ marginBlockStart: 18 }}>
          {submitting ? "שומר..." : "החלפת סיסמה"}
        </button>
      </form>
    </div>
  );
}
