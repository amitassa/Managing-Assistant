import { useState, type FormEvent } from "react";
import { api } from "../../api";
import type { ProjectDetail, Section, System } from "../../api";
import {
  RECURRENCE_LABELS,
  canEditSection,
  deadlineState,
  formatDate,
  formatHours,
  initial,
  projectHours,
  projectPending,
  rankAvatarColors,
  rankColor,
  weeklyHours,
} from "../../lib/derived";
import { useUser } from "../../user";
import { NewProjectForm } from "../NewProjectForm";
import { BackArrowIcon, ChevronIcon } from "../icons";

const ACCENT = "var(--color-accent-700)";

interface Props {
  systemId: number;
  projects: ProjectDetail[];
  systems: System[];
  sections: Section[];
  weeks: number;
  collapsed: Record<string, boolean>;
  onToggleEpic: (projectId: number, epicName: string) => void;
  onOpenProject: (id: number) => void;
  onBack: () => void;
  onChange: () => void;
}

export function SystemDetailScreen({
  systemId,
  projects,
  systems,
  sections,
  weeks,
  collapsed,
  onToggleEpic,
  onOpenProject,
  onBack,
  onChange,
}: Props) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [showNewProject, setShowNewProject] = useState(false);

  const system = systems.find((s) => s.id === systemId);
  const sysProjects = projects.filter((p) => p.systemId === systemId);

  const canEdit = system !== undefined && canEditSection(user, system.sectionId);

  if (!system) {
    return <p className="ma-muted">המערכת לא נמצאה.</p>;
  }

  const weeklyTotal = sysProjects.reduce((sum, p) => sum + projectHours(p), 0);
  const pending = sysProjects.reduce((sum, p) => sum + projectPending(p), 0);
  const risky = sysProjects.filter((p) => {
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

  async function saveRename(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.renameSystem(systemId, nameDraft);
      setRenaming(false);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  // Every axis across every project in this system, flattened for one shared section.
  const sysEpics = sysProjects.flatMap((project) =>
    project.epics.map((epic) => ({ project, epic }))
  );

  const people = new Map<string, { hours: number; count: number }>();
  for (const project of sysProjects) {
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

  const sysPending = sysProjects.flatMap((project) =>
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
          חזרה למערכות
        </button>
      </div>

      {error && <p className="ma-error">{error}</p>}

      <header style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <span
          className="ma-avatar"
          style={{ width: 52, height: 52, fontSize: 21, background: "var(--color-neutral-900)", color: "var(--color-neutral-100)" }}
        >
          {initial(system.name)}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontSize: 36 }}>{system.name}</h1>
          <p style={{ margin: "2px 0 0", fontSize: 15, color: "var(--color-neutral-600)" }}>
            {sysProjects.length} פרויקטים במערכת
          </p>
        </div>
        {canEdit && (
          <>
            <button className="ma-link" onClick={() => { setRenaming((v) => !v); setNameDraft(system.name); }}>
              עריכת שם
            </button>
            <button className="ma-btn" onClick={() => setShowNewProject((v) => !v)}>
              {showNewProject ? "ביטול" : "פרויקט חדש במערכת"}
            </button>
          </>
        )}
      </header>

      {canEdit && renaming && (
        <form
          onSubmit={saveRename}
          className="ma-card"
          style={{ padding: "18px 20px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}
        >
          <input
            className="ma-input"
            style={{ flex: 1, minWidth: 200 }}
            required
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
          />
          <button type="submit" className="ma-btn">
            שמירה
          </button>
          <button type="button" className="ma-link" onClick={() => setRenaming(false)}>
            ביטול
          </button>
        </form>
      )}

      {canEdit && showNewProject && (
        <NewProjectForm
          systems={systems}
          sections={sections}
          defaultSystemId={systemId}
          onCancel={() => setShowNewProject(false)}
          onCreated={(id) => {
            setShowNewProject(false);
            onChange();
            onOpenProject(id);
          }}
        />
      )}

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
            {sysProjects.length}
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
          <h2 style={{ fontSize: 22, flex: 1 }}>הצירים של המערכת</h2>
          <span style={{ fontSize: 13, color: "var(--color-neutral-600)" }}>כל ציר שייך לפרויקט אחד במערכת</span>
        </div>
        {sysEpics.length === 0 && <p className="ma-muted">אין עדיין צירים במערכת זו.</p>}
        {sysEpics.map(({ project, epic }) => {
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
              {sysProjects.map((p) => {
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
            </tbody>
          </table>
        </div>

        <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="ma-card" style={{ padding: "24px 24px 22px" }}>
            <h3 style={{ fontSize: 17, margin: "0 0 16px" }}>מי עמוס במערכת</h3>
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
            <h3 style={{ fontSize: 17, margin: "0 0 12px" }}>ממתין לזימון במערכת</h3>
            {sysPending.map(({ item, epic, project }) => (
              <label
                key={item.id}
                style={{ display: "flex", alignItems: "center", gap: 11, padding: "10px 0", borderTop: "1px solid var(--color-neutral-200)", cursor: canEdit ? "pointer" : "default" }}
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
            {sysPending.length === 0 && <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--color-neutral-600)" }}>הכול זומן במערכת הזו.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
