import { useState, type FormEvent } from "react";
import { api } from "../api";
import type { DeadlineHistoryEntry } from "../api";

interface Props {
  projectId: number;
  currentDeadline: string | null;
  history: DeadlineHistoryEntry[];
  onChange: () => void;
}

function fmt(date: string | null) {
  return date ? new Date(date).toLocaleDateString("he-IL") : "טרם נקבע";
}

export function DeadlineSection({ projectId, currentDeadline, history, onChange }: Props) {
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
    <section className="card">
      <div className="section-header">
        <h2>דד-ליין: {fmt(currentDeadline)}</h2>
        <button onClick={() => setShowForm((s) => !s)}>{showForm ? "ביטול" : "שינוי דד-ליין"}</button>
      </div>

      {error && <p className="error">{error}</p>}

      {showForm && (
        <form onSubmit={handleSubmit} className="inline-form">
          <input
            type="date"
            required
            value={newDeadline}
            onChange={(e) => setNewDeadline(e.target.value)}
          />
          <input
            placeholder="סיבת השינוי"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button type="submit" disabled={submitting}>
            {submitting ? "שומר..." : "עדכון"}
          </button>
        </form>
      )}

      {history.length > 0 && (
        <>
          <h3>היסטוריית שינויים</h3>
          <ul className="list">
            {history.map((h) => (
              <li key={h.id}>
                <span>
                  {fmt(h.oldDeadline)} ← {fmt(h.newDeadline)} — {h.reasonForChange} (
                  {new Date(h.changedAt).toLocaleDateString("he-IL")})
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
