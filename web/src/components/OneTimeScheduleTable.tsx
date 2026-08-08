import { useState } from "react";
import { api } from "../api";
import type { ScheduleItem } from "../api";
import { TrashIcon } from "./icons";

interface Props {
  items: ScheduleItem[];
  onChange: () => void;
}

export function OneTimeScheduleTable({ items, onChange }: Props) {
  const [error, setError] = useState<string | null>(null);

  if (items.length === 0) {
    return <p className="muted">אין לו"זים חד-פעמיים בציר זה.</p>;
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
            <th>סטטוס</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>{item.title}</td>
              <td>{item.purpose}</td>
              <td>{item.ownerName}</td>
              <td>{item.facilitatorName}</td>
              <td>{item.durationMinutes} דק'</td>
              <td>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={item.isInvited}
                    onChange={() => toggle(item.id, item.isInvited)}
                  />
                  {item.isInvited ? "זומן" : "טרם זומן"}
                </label>
              </td>
              <td>
                <button className="link-button danger" onClick={() => remove(item.id)}>
                  <TrashIcon />
                  מחיקה
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
