import { useState } from "react";
import { api } from "../api";
import type { ScheduleItem } from "../api";
import { RECURRENCE_LABELS, formatDate, isPastOccurrence, nextOccurrence } from "../lib/derived";

interface Props {
  items: ScheduleItem[];
  canEdit: boolean;
  onChange: () => void;
}

// "One item's occurrence panel open at a time" (matching the design's expanded: itemId |
// null), scoped to this table rather than the whole project — the one-time table below has
// its own, simpler rows with nothing to expand.
export function RecurringScheduleTable({ items, canEdit, onChange }: Props) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (items.length === 0) {
    return <p className="ma-muted" style={{ margin: "4px 0 8px" }}>אין לו״זים מחזוריים בציר זה.</p>;
  }

  // Active series first, ended ones pushed to the bottom.
  const sorted = [...items].sort((a, b) => Number(a.isEnded) - Number(b.isEnded));

  async function toggleInvited(id: number, current: boolean) {
    try {
      await api.setScheduleItemInvited(id, !current);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggleEnded(id: number, current: boolean) {
    try {
      await api.setScheduleItemEnded(id, !current);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function removeItem(id: number) {
    try {
      await api.deleteScheduleItem(id);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div>
      {error && <p className="ma-error">{error}</p>}
      {sorted.map((item) => {
        const expanded = expandedId === item.id;
        const next = nextOccurrence(item);
        const tag = item.isEnded ? "הסתיים" : item.isInvited ? "זומן" : "טרם זומן";
        const problem = !item.isEnded && !item.isInvited;
        return (
          <div key={item.id} style={{ borderBottom: "1px solid var(--color-neutral-200)", padding: "18px 0", opacity: item.isEnded ? 0.55 : 1 }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 13 }}>
              {/* The status pill to the right already states "זומן"/"טרם זומן", so a viewer
                  loses only the control, never the information. */}
              {canEdit && (
                <input
                  type="checkbox"
                  className="ma-check"
                  style={{ marginTop: 4 }}
                  checked={item.isInvited}
                  onChange={() => toggleInvited(item.id, item.isInvited)}
                />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 600, fontSize: 15.5 }}>{item.title}</span>
                  <span
                    className="ma-pill"
                    style={{
                      background: problem ? "var(--color-accent-100)" : "var(--color-neutral-200)",
                      color: problem ? "var(--color-accent-800)" : "var(--color-neutral-800)",
                    }}
                  >
                    {tag}
                  </span>
                </div>
                <div style={{ fontSize: 13, color: "var(--color-neutral-600)" }}>{item.purpose}</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 12.5, marginTop: 8, whiteSpace: "nowrap" }}>
                  <span className="ma-chip" style={{ color: "var(--color-neutral-700)" }}>
                    בראשות {item.ownerName}
                  </span>
                  <span className="ma-chip" style={{ color: "var(--color-neutral-700)" }}>
                    מוביל דיון {item.facilitatorName}
                  </span>
                  <span className="ma-chip" style={{ color: "var(--color-neutral-700)" }}>
                    {RECURRENCE_LABELS[item.recurrenceRule ?? "WEEKLY"]} · {item.durationMinutes} דק׳
                  </span>
                  <span
                    className="ma-chip"
                    style={{ color: "var(--color-neutral-700)", borderColor: "var(--color-neutral-200)", background: "var(--color-neutral-200)" }}
                  >
                    הבא: {next ? formatDate(next.occurrenceDate) : "—"}
                  </span>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "flex-start", flexWrap: "wrap", justifyContent: "flex-end" }}>
                <button className="ma-link" onClick={() => setExpandedId(expanded ? null : item.id)}>
                  מועדים ({item.occurrences.length})
                </button>
                {canEdit && (
                  <>
                    <button className="ma-link" onClick={() => toggleEnded(item.id, item.isEnded)}>
                      {item.isEnded ? "הפעלה מחדש" : "הפסקה"}
                    </button>
                    <button className="ma-link danger" onClick={() => removeItem(item.id)}>
                      מחיקה
                    </button>
                  </>
                )}
              </div>
            </div>
            {expanded && (
              <div style={{ margin: "14px 0 2px", padding: "16px 18px", background: "var(--color-bg)", borderRadius: 16 }}>
                <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)", marginBottom: 10 }}>
                  המועדים נוצרים אוטומטית — תמיד 4 קרובים קדימה. סימון ״זומן״ חל על כל הסדרה.
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {item.occurrences.length === 0 && <span className="ma-muted">אין עדיין תאריכים רשומים.</span>}
                  {item.occurrences.map((o) => {
                    const past = isPastOccurrence(o.occurrenceDate);
                    return (
                      <span
                        key={o.id}
                        className="ma-chip ma-num"
                        style={{
                          background: past ? "transparent" : "var(--color-neutral-900)",
                          borderColor: past ? "var(--color-neutral-300)" : "var(--color-neutral-900)",
                          color: past ? "var(--color-neutral-600)" : "var(--color-neutral-100)",
                        }}
                      >
                        {formatDate(o.occurrenceDate)}
                        {past ? " · עבר" : ""}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
