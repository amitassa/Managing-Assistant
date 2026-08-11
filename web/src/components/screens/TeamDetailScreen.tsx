import { useState, type FormEvent } from "react";
import { api } from "../../api";
import type { ProjectDetail, System, Team } from "../../api";
import {
  RECURRENCE_LABELS,
  canEditSection,
  deadlineState,
  formatDate,
  formatHours,
  initial,
  projectHours,
  projectPending,
  projectsForTeam,
  rankAvatarColors,
  rankColor,
  weeklyHours,
} from "../../lib/derived";
import { useUser } from "../../user";
import { BackArrowIcon, ChevronIcon, PencilIcon } from "../icons";

const ACCENT = "var(--color-accent-700)";

interface Props {
  teamId: number;
  projects: ProjectDetail[];
  teams: Team[];
  systems: System[];
  weeks: number;
  collapsed: Record<string, boolean>;
  onToggleEpic: (projectId: number, epicName: string) => void;
  onOpenProject: (id: number) => void;
  onBack: () => void;
  onChange: () => void;
}

export function TeamDetailScreen({
  teamId,
  projects,
  teams,
  systems,
  weeks,
  collapsed,
  onToggleEpic,
  onOpenProject,
  onBack,
  onChange,
}: Props) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [showSystemPicker, setShowSystemPicker] = useState(false);
  const [systemChoice, setSystemChoice] = useState("");
  const [editingLead, setEditingLead] = useState(false);
  const [leadDraft, setLeadDraft] = useState("");

  const team = teams.find((t) => t.id === teamId);
  const teamProjects = projectsForTeam(projects, teamId);

  const canEdit = team !== undefined && canEditSection(user, team.sectionId);

  if (!team) {
    return <p className="ma-muted">הצוות לא נמצא.</p>;
  }

  const weeklyTotal = teamProjects.reduce((sum, p) => sum + projectHours(p), 0);
  const pending = teamProjects.reduce((sum, p) => sum + projectPending(p), 0);
  const risky = teamProjects.filter((p) => {
    const key = deadlineState(p).key;
    return key === "late" || key === "pushed";
  }).length;

  async function toggleInvited(itemId: number, current: boolean) {
    try {
      await api.setScheduleItemInvited(itemId, !current);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleDeleteTeam() {
    try {
      await api.deleteTeam(teamId);
      onChange();
      onBack();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function saveLead(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.updateTeamLead(teamId, leadDraft);
      setEditingLead(false);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function addSystem() {
    if (!systemChoice) return;
    try {
      await api.addTeamSystem(teamId, Number(systemChoice));
      setSystemChoice("");
      setShowSystemPicker(false);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function removeSystem(systemId: number) {
    try {
      await api.removeTeamSystem(teamId, systemId);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  // Restricted to this team's own section: the server refuses a cross-section link, so
  // offering one would only produce a 400 the user can do nothing about.
  const availableSystems = systems.filter(
    (s) => s.sectionId === team.sectionId && !team.systems.some((linked) => linked.id === s.id)
  );

  // Every axis across every project associated with this team, flattened for one shared
  // section — a project (and so its epics) can appear under more than one team.
  const teamEpics = teamProjects.flatMap((project) => project.epics.map((epic) => ({ project, epic })));

  const people = new Map<string, { hours: number; count: number }>();
  for (const project of teamProjects) {
    for (const epic of project.epics) {
      for (const item of epic.scheduleItems) {
        const h = weeklyHours(item);
        if (!h) continue;
        for (const who of [item.ownerName, item.facilitatorName]) {
          const cur = people.get(who) ?? { hours: 0, count: 0 };
          cur.hours += h;
          cur.count += 1;
          people.set(who, cur);
        }
      }
    }
  }
  const peopleRows = [...people]
    .map(([name, v]) => ({ name, hours: v.hours * weeks, count: v.count }))
    .sort((a, b) => b.hours - a.hours);
  const maxPersonHours = peopleRows.length ? peopleRows[0].hours : 1;

  const teamPending = teamProjects.flatMap((project) =>
    project.epics.flatMap((epic) =>
      epic.scheduleItems
        .filter((item) => !item.isInvited && !item.isEnded)
        .map((item) => ({ item, epic, project }))
    )
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div>
        <button className="ma-link" onClick={onBack}>
          <BackArrowIcon />
          חזרה לצוותים
        </button>
      </div>

      {error && <p className="ma-error">{error}</p>}

      <header style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <span
          className="ma-avatar"
          style={{ width: 52, height: 52, fontSize: 21, background: "var(--color-neutral-900)", color: "var(--color-neutral-100)" }}
        >
          {initial(team.name)}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontSize: 36 }}>{team.name}</h1>
          <p style={{ margin: "2px 0 0", fontSize: 15, color: "var(--color-neutral-600)" }}>
            {teamProjects.length} פרויקטים משויכים
          </p>
          <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 14, color: "var(--color-neutral-700)" }}>
              ראש צוות: <strong>{team.leadName ?? "לא הוגדר"}</strong>
            </span>
            {canEdit && (
              <button
                className="ma-link"
                onClick={() => {
                  setEditingLead((v) => !v);
                  setLeadDraft(team.leadName ?? "");
                }}
                title="עריכת ראש צוות"
                aria-label="עריכת ראש צוות"
                style={{ padding: 4 }}
              >
                <PencilIcon />
              </button>
            )}
          </div>
          {canEdit && editingLead && (
            <form onSubmit={saveLead} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
              <input
                className="ma-input"
                style={{ flex: 1, minWidth: 160, maxWidth: 260 }}
                placeholder="שם ראש הצוות"
                value={leadDraft}
                onChange={(e) => setLeadDraft(e.target.value)}
              />
              <button type="submit" className="ma-btn">
                שמירה
              </button>
              <button type="button" className="ma-link" onClick={() => setEditingLead(false)}>
                ביטול
              </button>
            </form>
          )}
        </div>
        {canEdit && (
          <button className="ma-link danger" onClick={handleDeleteTeam}>
            מחיקת צוות
          </button>
        )}
      </header>

      {/* Purely informational — doesn't affect the KPIs/rollup below, which stay driven
          only by which projects link to this team via their entities list. */}
      <section className="ma-card" style={{ padding: "18px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <h3 style={{ fontSize: 15, margin: 0 }}>אחראי על המערכות</h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7, flex: 1 }}>
            {team.systems.map((s) => (
              <span
                key={s.id}
                className="ma-chip"
                style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--color-neutral-700)" }}
              >
                {s.name}
                {canEdit && (
                  <button
                    onClick={() => removeSystem(s.id)}
                    title="הסרה"
                    aria-label={`הסרת אחריות על ${s.name}`}
                    style={{ border: 0, background: "transparent", color: "var(--color-neutral-500)", cursor: "pointer", padding: 0, fontSize: 13, lineHeight: 1 }}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
            {team.systems.length === 0 && <span className="ma-muted">הצוות עדיין לא אחראי על אף מערכת.</span>}
          </div>
          {canEdit && (
            <button className="ma-link" onClick={() => setShowSystemPicker((v) => !v)}>
              {showSystemPicker ? "ביטול" : "הוספה"}
            </button>
          )}
        </div>
        {canEdit && showSystemPicker && (
          <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            {availableSystems.length === 0 ? (
              <p className="ma-muted">הצוות כבר אחראי על כל המערכות הקיימות.</p>
            ) : (
              <>
                <select className="ma-select" value={systemChoice} onChange={(e) => setSystemChoice(e.target.value)}>
                  <option value="" disabled>
                    בחירת מערכת
                  </option>
                  {availableSystems.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <button className="ma-btn" onClick={addSystem} disabled={!systemChoice}>
                  הוספה
                </button>
              </>
            )}
          </div>
        )}
      </section>

      <section className="ma-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16 }}>
        <div className="ma-card" style={{ padding: "22px 22px 20px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--color-neutral-600)" }}>זמן מוקצה</div>
          <div className="ma-num" style={{ fontSize: 30, fontWeight: 600, marginTop: 8 }}>
            {formatHours(weeklyTotal * weeks)}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>
            {weeks === 1 ? "בשבוע הקרוב" : "בטווח הנבחר"}
          </div>
        </div>
        <div className="ma-card" style={{ padding: "22px 22px 20px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--color-neutral-600)" }}>פרויקטים</div>
          <div className="ma-num" style={{ fontSize: 30, fontWeight: 600, marginTop: 8 }}>
            {teamProjects.length}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>פעילים כרגע</div>
        </div>
        <div className="ma-card" style={{ padding: "22px 22px 20px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--color-neutral-600)" }}>ממתין לזימון</div>
          <div className="ma-num" style={{ fontSize: 30, fontWeight: 600, marginTop: 8, color: pending ? ACCENT : "var(--color-text)" }}>
            {pending}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>לו״זים ללא הזמנה</div>
        </div>
        <div className="ma-card" style={{ padding: "22px 22px 20px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--color-neutral-600)" }}>דד-ליינים בסיכון</div>
          <div className="ma-num" style={{ fontSize: 30, fontWeight: 600, marginTop: 8, color: risky ? ACCENT : "var(--color-text)" }}>
            {risky}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>עברו או נדחו</div>
        </div>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h2 style={{ fontSize: 22, flex: 1 }}>הצירים של הצוות</h2>
          <span style={{ fontSize: 13, color: "var(--color-neutral-600)" }}>
            ציר יכול להופיע כאן דרך יותר מפרויקט אחד אם הם משויכים לאותו צוות
          </span>
        </div>
        {teamEpics.length === 0 && <p className="ma-muted">אין עדיין צירים בצוות זה.</p>}
        {teamEpics.map(({ project, epic }) => {
          const key = `${project.id}|${epic.name}`;
          const open = !collapsed[key];
          const epicPending = epic.scheduleItems.filter((i) => !i.isInvited && !i.isEnded).length;
          const epicHoursTotal = epic.scheduleItems.reduce((sum, i) => sum + weeklyHours(i), 0);
          return (
            <div key={epic.id} className="ma-card" style={{ padding: 0, overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", padding: "16px 20px" }}>
                <button
                  className="ma-link"
                  onClick={() => onToggleEpic(project.id, epic.name)}
                  style={{ background: "var(--color-neutral-200)", width: 30, height: 30, padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
                  title={open ? "צמצום" : "הרחבה"}
                >
                  <ChevronIcon direction={open ? "up" : "down"} />
                </button>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <h3 style={{ fontSize: 17 }}>ציר · {epic.name}</h3>
                  <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)", marginTop: 2 }}>
                    {project.name} · {epic.scheduleItems.length} לו״זים
                  </div>
                </div>
                {epicPending > 0 && (
                  <span className="ma-pill" style={{ background: "var(--color-accent-100)", color: "var(--color-accent-800)" }}>
                    {epicPending} לזימון
                  </span>
                )}
                <div className="ma-pill" style={{ background: "var(--color-neutral-200)", color: "var(--color-neutral-800)" }}>
                  <span className="ma-num">{formatHours(epicHoursTotal)}</span> שבועיות
                </div>
                <button className="ma-link" onClick={() => onOpenProject(project.id)}>
                  לפרויקט
                </button>
              </div>
              {open && (
                <div style={{ padding: "0 20px 8px" }}>
                  {epic.scheduleItems.map((item) => {
                    const kind =
                      item.scheduleType === "Recurring" ? RECURRENCE_LABELS[item.recurrenceRule ?? "WEEKLY"] : "חד-פעמי";
                    const tag = item.isEnded ? "הסתיים" : item.isInvited ? "זומן" : "טרם זומן";
                    const problem = !item.isEnded && !item.isInvited;
                    return (
                      <div
                        key={item.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          flexWrap: "wrap",
                          padding: "12px 0",
                          borderTop: "1px solid var(--color-neutral-200)",
                          opacity: item.isEnded ? 0.55 : 1,
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 180 }}>
                          <div style={{ fontWeight: 600, fontSize: 14.5 }}>{item.title}</div>
                          <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>{item.purpose}</div>
                        </div>
                        <span className="ma-chip" style={{ color: "var(--color-neutral-700)" }}>
                          בראשות {item.ownerName}
                        </span>
                        <span className="ma-chip" style={{ color: "var(--color-neutral-700)" }}>
                          {kind} · {item.durationMinutes} דק׳
                        </span>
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
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </section>

      <div className="ma-split" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 340px", gap: 16, alignItems: "start" }}>
        <div className="ma-card ma-tablewrap" style={{ padding: 0 }}>
          <table className="ma-t">
            <thead>
              <tr>
                <th>פרויקט</th>
                <th>מנהל</th>
                <th>שעות שבועיות</th>
                <th>לזימון</th>
                <th>דד-ליין</th>
              </tr>
            </thead>
            <tbody>
              {teamProjects.map((p) => {
                const s = deadlineState(p);
                const pend = projectPending(p);
                return (
                  <tr key={p.id} className="ma-row" onClick={() => onOpenProject(p.id)}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <span className="ma-avatar">{initial(p.name)}</span>
                        <span style={{ minWidth: 0 }}>
                          <span style={{ fontWeight: 600, display: "block" }}>{p.name}</span>
                          <span style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>
                            {p.epics.map((e) => e.name).join(" · ")}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td style={{ color: "var(--color-neutral-700)" }}>{p.managerName}</td>
                    <td className="ma-num" style={{ fontWeight: 600 }}>
                      {formatHours(projectHours(p))}
                    </td>
                    <td>
                      <span
                        className="ma-pill"
                        style={{
                          background: pend ? "var(--color-accent-100)" : "var(--color-neutral-200)",
                          color: pend ? "var(--color-accent-800)" : "var(--color-neutral-700)",
                        }}
                      >
                        {pend ? `${pend} ממתינים` : "הכול זומן"}
                      </span>
                    </td>
                    <td>
                      <span className="ma-num" style={{ fontWeight: 600, color: s.color }}>
                        {p.currentDeadline ? formatDate(p.currentDeadline) : "—"}
                      </span>
                      <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>{s.note}</div>
                    </td>
                  </tr>
                );
              })}
              {teamProjects.length === 0 && (
                <tr>
                  <td colSpan={5} className="ma-muted" style={{ padding: 20 }}>
                    אין עדיין פרויקטים משויכים לצוות זה.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="ma-card" style={{ padding: "24px 24px 22px" }}>
            <h3 style={{ fontSize: 17, margin: "0 0 16px" }}>מי עמוס בצוות</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {peopleRows.length === 0 && <p className="ma-muted">אין עדיין נתונים.</p>}
              {peopleRows.map((row, i) => {
                const colors = rankAvatarColors(i);
                const pct = Math.max(4, Math.round((row.hours / maxPersonHours) * 100));
                return (
                  <div key={row.name} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <span className="ma-avatar" style={{ width: 30, height: 30, fontSize: 13, background: colors.bg, color: colors.fg }}>
                      {initial(row.name)}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 6 }}>
                        <span style={{ fontWeight: 600, fontSize: 14, flex: 1, minWidth: 0 }}>{row.name}</span>
                        <span style={{ fontSize: 12, color: "var(--color-neutral-600)" }}>{row.count} לו״זים</span>
                        <span className="ma-num" style={{ fontSize: 14, fontWeight: 600 }}>
                          {formatHours(row.hours)}
                        </span>
                      </div>
                      <div className="ma-track" style={{ height: 8 }}>
                        <div className="ma-fill" style={{ height: 8, background: rankColor(i), width: `${pct}%` }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="ma-card" style={{ padding: "24px 24px 22px" }}>
            <h3 style={{ fontSize: 17, margin: "0 0 12px" }}>ממתין לזימון בצוות</h3>
            {teamPending.map(({ item, epic, project }) => (
              <label
                key={item.id}
                style={{ display: "flex", alignItems: "center", gap: 11, padding: "10px 0", borderTop: "1px solid var(--color-neutral-200)", cursor: "pointer" }}
              >
                {canEdit && (
                  <input type="checkbox" className="ma-check" checked={false} onChange={() => toggleInvited(item.id, item.isInvited)} />
                )}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ fontSize: 14, fontWeight: 600, display: "block" }}>{item.title}</span>
                  <span style={{ fontSize: 12.5, color: "var(--color-neutral-600)", display: "block" }}>{project.name}</span>
                  <span className="ma-chip" style={{ fontSize: 11.5, color: "var(--color-neutral-800)", fontWeight: 600, marginTop: 4, display: "inline-block" }}>
                    ציר · {epic.name}
                  </span>
                </span>
              </label>
            ))}
            {teamPending.length === 0 && <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--color-neutral-600)" }}>הכול זומן בצוות הזה.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
