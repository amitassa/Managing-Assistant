import { useState, type FormEvent } from "react";
import { api } from "../api";
import type { DeadlineHistoryEntry } from "../api";
import { formatDate } from "../lib/derived";

interface Props {
  projectId: number;
  history: DeadlineHistoryEntry[];
  canEdit: boolean;
  onChange: () => void;
}

export function DeadlineSection({ projectId, history, canEdit, onChange }: Props) {
  const [showForm, setShowForm] = useState(false);
  const [newDeadline, setNewDeadline] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.updateDeadline(projectId, { newDeadline, reason });
      setNewDeadline("");
      setReason("");
      setShowForm(false);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="ma-card" style={{ padding: "22px 22px 18px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <h3 style={{ fontSize: 16, flex: 1 }}>היסטוריית דד-ליין</h3>
        {canEdit && (
          <button className="ma-link" onClick={() => setShowForm((s) => !s)}>
            {showForm ? "ביטול" : "שינוי"}
          </button>
        )}
      </div>

      {error && <p className="ma-error">{error}</p>}

      {canEdit && showForm && (
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
          <input type="date" className="ma-input" required value={newDeadline} onChange={(e) => setNewDeadline(e.target.value)} />
          <input className="ma-input" placeholder="סיבת השינוי" required value={reason} onChange={(e) => setReason(e.target.value)} />
          <button type="submit" className="ma-btn" disabled={submitting}>
            {submitting ? "שומר..." : "עדכון"}
          </button>
        </form>
      )}

      {history.length === 0 ? (
        <p className="ma-muted">אין עדיין שינויי דד-ליין.</p>
      ) : (
        history.map((h) => (
          <div key={h.id} style={{ padding: "10px 0", borderTop: "1px solid var(--color-neutral-200)", fontSize: 13 }}>
            <div className="ma-num" style={{ fontWeight: 600 }}>
              {h.oldDeadline ? formatDate(h.oldDeadline) : "נקבע לראשונה"} ← {formatDate(h.newDeadline)}
            </div>
            <div style={{ color: "var(--color-neutral-600)" }}>
              {h.reasonForChange} · {formatDate(h.changedAt)}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
