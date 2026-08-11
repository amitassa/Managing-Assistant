import { useState } from "react";
import { api } from "../api";
import type { ScheduleItem } from "../api";

interface Props {
  items: ScheduleItem[];
  canEdit: boolean;
  onChange: () => void;
}

export function OneTimeScheduleTable({ items, canEdit, onChange }: Props) {
  const [error, setError] = useState<string | null>(null);

  if (items.length === 0) {
    return <p className="ma-muted" style={{ margin: "4px 0 8px" }}>אין לו״זים חד-פעמיים בציר זה.</p>;
  }

  async function toggle(id: number, current: boolean) {
    try {
      await api.setScheduleItemInvited(id, !current);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(id: number) {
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
      {items.map((item) => {
        const tag = item.isInvited ? "זומן" : "טרם זומן";
        return (
          <div
            key={item.id}
            style={{ borderBottom: "1px solid var(--color-neutral-200)", padding: "18px 0", display: "flex", alignItems: "flex-start", gap: 13 }}
          >
            {/* Hidden rather than disabled — the status pill beside the title already says
                whether it was convened. */}
            {canEdit && (
              <input
                type="checkbox"
                className="ma-check"
                style={{ marginTop: 4 }}
                checked={item.isInvited}
                onChange={() => toggle(item.id, item.isInvited)}
              />
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
                <span style={{ fontWeight: 600, fontSize: 15.5 }}>{item.title}</span>
                <span
                  className="ma-pill"
                  style={{
                    background: item.isInvited ? "var(--color-neutral-200)" : "var(--color-accent-100)",
                    color: item.isInvited ? "var(--color-neutral-800)" : "var(--color-accent-800)",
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
                  {item.durationMinutes} דק׳
                </span>
              </div>
            </div>
            {canEdit && (
              <button className="ma-link danger" onClick={() => remove(item.id)}>
                מחיקה
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
