import { useState } from "react";
import type { ProjectDetail, Section, System } from "../../api";
import {
  deadlineState,
  editableSections,
  formatDate,
  formatHours,
  initial,
  projectHours,
  projectPending,
} from "../../lib/derived";
import { useUser } from "../../user";
import { NewProjectForm } from "../NewProjectForm";
import { SectionFilter, useSectionFilter } from "../SectionFilter";

interface Props {
  projects: ProjectDetail[];
  systems: System[];
  sections: Section[];
  onOpenProject: (id: number) => void;
  onChange: () => void;
}

export function ProjectsScreen({ projects, systems, sections, onOpenProject, onChange }: Props) {
  const user = useUser();
  const sectionFilter = useSectionFilter(sections);
  const [sysFilter, setSysFilter] = useState<number | "all">("all");
  const [showForm, setShowForm] = useState(false);

  // The system filter is scoped to the section search — narrowing by section also narrows
  // which systems are offered as a sub-filter, since every system belongs to exactly one.
  const systemsInSection = systems.filter((s) => sectionFilter.matches(s.sectionId));

  const visible = projects.filter(
    (p) => sectionFilter.matches(p.system.sectionId) && (sysFilter === "all" || p.systemId === sysFilter)
  );
  const totalHours = visible.reduce((sum, p) => sum + projectHours(p), 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <header style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 24, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 36, margin: "0 0 4px" }}>פרויקטים</h1>
          <p style={{ margin: 0, fontSize: 15, color: "var(--color-neutral-600)" }}>
            {visible.length} פרויקטים · {formatHours(totalHours)} שבועיות
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <SectionFilter
            sections={sections}
            open={sectionFilter.open}
            query={sectionFilter.query}
            onToggle={sectionFilter.toggle}
            onQueryChange={sectionFilter.setQuery}
          />
          <button className="ma-seg" aria-pressed={sysFilter === "all"} onClick={() => setSysFilter("all")}>
            כל המערכות
          </button>
          {systemsInSection.map((s) => (
            <button key={s.id} className="ma-seg" aria-pressed={sysFilter === s.id} onClick={() => setSysFilter(s.id)}>
              {s.name}
            </button>
          ))}
          {editableSections(user, sections).length > 0 && (
            <button className="ma-btn" onClick={() => setShowForm((v) => !v)}>
              {showForm ? "ביטול" : "פרויקט חדש"}
            </button>
          )}
        </div>
      </header>

      {showForm && (
        <NewProjectForm
          systems={systems}
          sections={sections}
          onCancel={() => setShowForm(false)}
          onCreated={(id) => {
            setShowForm(false);
            onChange();
            onOpenProject(id);
          }}
        />
      )}

      <div className="ma-card ma-tablewrap" style={{ padding: 0 }}>
        <table className="ma-t">
          <thead>
            <tr>
              <th>פרויקט</th>
              <th>מערכת</th>
              <th>מנהל</th>
              <th>שעות שבועיות</th>
              <th>לזימון</th>
              <th>דד-ליין</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => {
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
                  <td style={{ color: "var(--color-neutral-700)" }}>{p.system.name}</td>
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
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="ma-muted" style={{ padding: 20 }}>
                  אין פרויקטים להצגה.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
