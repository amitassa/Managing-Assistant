import { useState } from "react";
import { api } from "../../api";
import type { ProjectDetail } from "../../api";
import {
  RANGES,
  WEEKLY_CAPACITY_HOURS,
  allScheduleItems,
  breakdownRows,
  canEditSection,
  deadlineState,
  formatDate,
  formatHours,
  initial,
  pendingItems,
  projectHours,
  rankAvatarColors,
  rankColor,
  weeklyHours,
  type BreakdownTab,
  type RangeId,
} from "../../lib/derived";
import { useUser } from "../../user";

const TABS: { id: BreakdownTab; label: string }[] = [
  { id: "project", label: "פרויקט" },
  { id: "epic", label: "ציר" },
  { id: "person", label: "אדם" },
  { id: "system", label: "מערכת" },
];

const ACCENT = "var(--color-accent-700)";

interface Props {
  projects: ProjectDetail[];
  range: RangeId;
  onRangeChange: (range: RangeId) => void;
  onOpenProject: (id: number) => void;
  onGoInvite: () => void;
  onChange: () => void;
}

export function DashboardScreen({ projects, range, onRangeChange, onOpenProject, onGoInvite, onChange }: Props) {
  const user = useUser();
  const [tab, setTab] = useState<BreakdownTab>("project");
  const [error, setError] = useState<string | null>(null);

  const weeks = RANGES.find((r) => r.id === range)?.weeks ?? 1;

  const totalWeekly = projects.reduce((sum, p) => sum + projectHours(p), 0);
  const capacity = WEEKLY_CAPACITY_HOURS * weeks;
  const rangeHours = totalWeekly * weeks;
  const pending = pendingItems(projects);
  const activeMeetings = allScheduleItems(projects).filter(({ item }) => weeklyHours(item) > 0).length;

  const kpis = [
    { label: "זמן מוקצה", value: formatHours(rangeHours), sub: `מתוך ${Math.round(capacity)} שעות בטווח`, color: "var(--color-text)" },
    {
      label: "תפוסה",
      value: `${Math.round((rangeHours / capacity) * 100)}%`,
      sub: "מהזמן נצרך בישיבות",
      color: rangeHours / capacity > 0.5 ? ACCENT : "var(--color-text)",
    },
    { label: "ממתין לזימון", value: String(pending.length), sub: "לו״זים ללא הזמנה", color: pending.length ? ACCENT : "var(--color-text)" },
    { label: "לו״זים פעילים", value: String(activeMeetings), sub: "סדרות מחזוריות רצות", color: "var(--color-text)" },
  ];

  const rows = breakdownRows(projects, tab, weeks).sort((a, b) => b.hours - a.hours);
  const maxHours = rows.length ? rows[0].hours : 1;

  const alerts = projects
    .map((p) => ({ p, s: deadlineState(p) }))
    .filter(({ s }) => s.key === "late" || s.key === "pushed");

  async function toggleInvited(itemId: number, current: boolean) {
    try {
      await api.setScheduleItemInvited(itemId, !current);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
      <header style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 24, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 36, margin: "0 0 4px" }}>צריכת הזמן שלי</h1>
          <p style={{ margin: 0, fontSize: 15, color: "var(--color-neutral-600)" }}>
            כמה מהשבוע שלי כבר מוקצה — ומה עדיין לא זומן
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {RANGES.map((r) => (
            <button key={r.id} className="ma-seg" aria-pressed={range === r.id} onClick={() => onRangeChange(r.id)}>
              {r.label}
            </button>
          ))}
        </div>
      </header>

      {error && <p className="ma-error">{error}</p>}

      <section className="ma-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16 }}>
        {kpis.map((k) => (
          <div key={k.label} className="ma-card" style={{ padding: "24px 24px 22px", display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--color-neutral-600)", flex: 1 }}>{k.label}</span>
              <span className="ma-dot" style={{ color: k.color }} />
            </div>
            <div className="ma-num" style={{ fontSize: 42, fontWeight: 600, lineHeight: 1.1, marginTop: 6, color: k.color }}>
              {k.value}
            </div>
            <div style={{ fontSize: 13, color: "var(--color-neutral-600)" }}>{k.sub}</div>
          </div>
        ))}
      </section>

      <div className="ma-split" style={{ display: "grid", gridTemplateColumns: "minmax(0,1.4fr) minmax(0,1fr)", gap: 16, alignItems: "start" }}>
        <section className="ma-card" style={{ padding: "26px 28px 30px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 24 }}>
            <h2 style={{ fontSize: 20, flex: 1 }}>פירוק הזמן</h2>
            <div style={{ display: "flex", gap: 4, background: "var(--color-neutral-200)", padding: 4, borderRadius: 999 }}>
              {TABS.map((t) => (
                <button key={t.id} className="ma-tab" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {rows.length === 0 && <p className="ma-muted">אין עדיין נתונים להצגה.</p>}
            {rows.map((row, i) => {
              const colors = rankAvatarColors(i);
              const pct = Math.max(4, Math.round((row.hours / maxHours) * 100));
              return (
                <div key={row.name} style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <span className="ma-avatar" style={{ background: colors.bg, color: colors.fg }}>
                    {initial(row.name)}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 7 }}>
                      <span style={{ fontWeight: 600, fontSize: 14.5, flex: 1, minWidth: 0 }}>{row.name}</span>
                      <span style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>{row.meta}</span>
                      <span className="ma-num" style={{ fontSize: 15, fontWeight: 600, minWidth: 70, textAlign: "left" }}>
                        {formatHours(row.hours)}
                      </span>
                    </div>
                    <div className="ma-track">
                      <div className="ma-fill" style={{ background: rankColor(i), width: `${pct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section className="ma-card" style={{ padding: "24px 24px 20px" }}>
            <h2 style={{ fontSize: 19, margin: "0 0 14px" }}>דד-ליינים בסיכון</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {alerts.length === 0 && <p className="ma-muted">אין דד-ליינים בסיכון כרגע.</p>}
              {alerts.map(({ p, s }) => (
                <button
                  key={p.id}
                  className="ma-row ma-lift"
                  onClick={() => onOpenProject(p.id)}
                  style={{
                    border: "1px solid var(--color-neutral-200)",
                    borderRadius: 14,
                    background: "var(--color-bg)",
                    padding: "13px 15px",
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    textAlign: "right",
                    font: "inherit",
                    color: "inherit",
                    width: "100%",
                  }}
                >
                  <span style={{ flex: 1, minWidth: 0, fontWeight: 600, fontSize: 14 }}>
                    {p.name}
                    <span style={{ display: "block", fontWeight: 400, fontSize: 12.5, color: "var(--color-neutral-600)" }}>
                      {p.currentDeadline ? formatDate(p.currentDeadline) : "אין דד-ליין"}
                    </span>
                  </span>
                  <span className="ma-pill" style={{ background: s.tagBg, color: s.tagFg }}>
                    <span className="ma-dot" />
                    {s.label}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="ma-card" style={{ padding: "24px 24px 22px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
              <h2 style={{ fontSize: 19, flex: 1 }}>ממתין לזימון</h2>
              <button className="ma-link" onClick={onGoInvite}>
                לרשימה המלאה
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {pending.slice(0, 4).map(({ item, project }) => {
                const canEdit = canEditSection(user, project.system.sectionId);
                // A <label> whose control is hidden would be a dead click target, so viewers
                // get a plain row. The item still appears as pending either way.
                const Row = canEdit ? "label" : "div";
                return (
                <Row
                  key={item.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 11,
                    padding: "10px 0",
                    borderBottom: "1px solid var(--color-neutral-200)",
                    cursor: canEdit ? "pointer" : "default",
                  }}
                >
                  {canEdit && (
                    <input
                      type="checkbox"
                      className="ma-check"
                      checked={false}
                      onChange={() => toggleInvited(item.id, item.isInvited)}
                    />
                  )}
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600 }}>{item.title}</span>
                  <span style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>{project.name}</span>
                </Row>
                );
              })}
              <p style={{ margin: "12px 0 0", fontSize: 13, color: "var(--color-neutral-600)" }}>
                {pending.length > 4
                  ? `ועוד ${pending.length - 4} ממתינים ברשימה המלאה.`
                  : "זה הכול — אין לו״זים נוספים לזימון."}
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
