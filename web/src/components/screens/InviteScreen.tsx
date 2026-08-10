import { useState } from "react";
import { api } from "../../api";
import type { ProjectDetail } from "../../api";
import { allScheduleItems, canEditSection } from "../../lib/derived";
import { ContextChip } from "../ContextChip";
import { useUser } from "../../user";

interface Props {
  projects: ProjectDetail[];
  onChange: () => void;
}

export function InviteScreen({ projects, onChange }: Props) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);

  const rows = allScheduleItems(projects)
    .filter(({ item }) => !item.isEnded)
    .sort((a, b) => Number(a.item.isInvited) - Number(b.item.isInvited));

  async function toggle(itemId: number, current: boolean) {
    try {
      await api.setScheduleItemInvited(itemId, !current);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <header>
        <h1 style={{ fontSize: 36, margin: "0 0 4px" }}>ממתין לזימון</h1>
        <p style={{ margin: 0, fontSize: 15, color: "var(--color-neutral-600)", maxWidth: 640 }}>
          כל הלו״זים שנבנו אך טרם נשלחה עליהם הזמנה. סימון של סדרה מחזורית מכסה את כל המועדים שלה.
        </p>
      </header>

      {error && <p className="ma-error">{error}</p>}

      <div className="ma-card ma-tablewrap" style={{ padding: 0 }}>
        <table className="ma-t">
          <thead>
            <tr>
              <th style={{ width: 60 }}>זומן</th>
              <th>כותרת</th>
              <th>מערכת · פרויקט · ציר</th>
              <th>בראשות</th>
              <th>סוג</th>
              <th>משך</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, epic, project }) => (
              <tr key={item.id} style={{ opacity: item.isInvited ? 0.5 : 1 }}>
                <td>
                  {/* Here the checkbox is not just a control, it is the only place this table
                      shows whether the item was convened — so a viewer gets the status as a
                      pill instead of an empty cell. */}
                  {canEditSection(user, project.system.sectionId) ? (
                    <input
                      type="checkbox"
                      className="ma-check"
                      checked={item.isInvited}
                      onChange={() => toggle(item.id, item.isInvited)}
                    />
                  ) : (
                    <span
                      className="ma-pill"
                      style={{
                        background: item.isInvited ? "var(--color-neutral-200)" : "var(--color-accent-100)",
                        color: item.isInvited ? "var(--color-neutral-800)" : "var(--color-accent-800)",
                      }}
                    >
                      {item.isInvited ? "זומן" : "טרם"}
                    </span>
                  )}
                </td>
                <td>
                  <span style={{ fontWeight: 600, display: "block" }}>{item.title}</span>
                  <span style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>{item.purpose}</span>
                </td>
                <td>
                  <ContextChip systemName={project.system.name} projectName={project.name} epicName={epic.name} />
                </td>
                <td style={{ color: "var(--color-neutral-700)" }}>{item.ownerName}</td>
                <td>
                  <span
                    className="ma-pill"
                    style={{ background: "var(--color-neutral-200)", color: "var(--color-neutral-800)" }}
                  >
                    {item.scheduleType === "Recurring" ? "מחזורי" : "חד-פעמי"}
                  </span>
                </td>
                <td className="ma-num">{item.durationMinutes} דק׳</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="ma-muted" style={{ padding: 20 }}>
                  אין לו״זים להצגה.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
