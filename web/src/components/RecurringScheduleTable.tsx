import { Fragment, useState } from "react";
import { api } from "../api";
import type { ScheduleItem } from "../api";
import { ChevronIcon, PauseIcon, PlayIcon, TrashIcon } from "./icons";

interface Props {
  items: ScheduleItem[];
  onChange: () => void;
}

function fmt(date: string) {
  return new Date(date).toLocaleDateString("he-IL");
}

function isPast(date: string) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime() < new Date(new Date().toDateString()).getTime();
}

export function RecurringScheduleTable({ items, onChange }: Props) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (items.length === 0) {
    return <p className="muted">אין לו"זים מחזוריים בציר זה.</p>;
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
    <>
      {error && <p className="error">{error}</p>}
      <table className="schedule-table">
        <thead>
          <tr>
            <th>כותרת</th>
            <th>מטרה</th>
            <th>בראשות</th>
            <th>מוביל דיון</th>
            <th>משך</th>
            <th>מחזוריות</th>
            <th>סטטוס</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((item) => {
            const expanded = expandedId === item.id;
            return (
              <Fragment key={item.id}>
                <tr className={item.isEnded ? "row-ended" : undefined}>
                  <td>
                    {item.title}
                    {item.isEnded && <span className="badge">הסתיים</span>}
                  </td>
                  <td>{item.purpose}</td>
                  <td>{item.ownerName}</td>
                  <td>{item.facilitatorName}</td>
                  <td>{item.durationMinutes} דק'</td>
                  <td>{item.recurrenceRule ?? "-"}</td>
                  <td>
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={item.isInvited}
                        onChange={() => toggleInvited(item.id, item.isInvited)}
                      />
                      {item.isInvited ? "זומן" : "טרם זומן"}
                    </label>
                  </td>
                  <td>
                    <div className="actions">
                      <button
                        className="link-button"
                        onClick={() => setExpandedId(expanded ? null : item.id)}
                      >
                        <ChevronIcon direction={expanded ? "up" : "down"} />
                        תאריכים ({item.occurrences.length})
                      </button>
                      <button className="link-button" onClick={() => toggleEnded(item.id, item.isEnded)}>
                        {item.isEnded ? <PlayIcon /> : <PauseIcon />}
                        {item.isEnded ? "הפעלה מחדש" : "הפסקת הלו\"ז"}
                      </button>
                      <button className="link-button danger" onClick={() => removeItem(item.id)}>
                        <TrashIcon />
                        מחיקה
                      </button>
                    </div>
                  </td>
                </tr>
                {expanded && (
                  <tr>
                    <td colSpan={8}>
                      <OccurrencesPanel occurrences={item.occurrences} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

function OccurrencesPanel({ occurrences }: { occurrences: ScheduleItem["occurrences"] }) {
  return (
    <div className="occurrences-panel">
      <p className="muted">
        רשימת המועדים של הלו"ז הזה — נוצרת ומתעדכנת אוטומטית כדי להציג תמיד את 4 המועדים הקרובים.
        סימון "זומן" למעלה חל על כל הסדרה בבת אחת, כמו באאוטלוק.
      </p>
      {occurrences.length === 0 ? (
        <p className="muted">אין עדיין תאריכים רשומים.</p>
      ) : (
        <ul className="list">
          {occurrences.map((o) => (
            <li key={o.id}>
              <span className={isPast(o.occurrenceDate) ? "muted" : undefined}>
                {fmt(o.occurrenceDate)} {isPast(o.occurrenceDate) ? "(עבר)" : "(עתידי)"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
