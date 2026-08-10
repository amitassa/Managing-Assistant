import { useState, type FormEvent } from "react";
import { api } from "../../api";
import type { ProjectDetail, Section, Team } from "../../api";
import {
  editableSections,
  formatHours,
  initial,
  projectHours,
  projectPending,
  projectsForTeam,
} from "../../lib/derived";
import { SearchFilter, useSearchFilter } from "../SearchFilter";
import { SectionPicker } from "../SectionPicker";
import { useUser } from "../../user";

interface Props {
  projects: ProjectDetail[];
  teams: Team[];
  sections: Section[];
  onOpenTeam: (id: number) => void;
  onChange: () => void;
}

const ACCENT = "var(--color-accent-700)";

export function TeamsScreen({ projects, teams, sections, onOpenTeam, onChange }: Props) {
  const user = useUser();
  const mySections = editableSections(user, sections);

  const sectionFilter = useSearchFilter(sections);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [sectionId, setSectionId] = useState<number | null>(mySections[0]?.id ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleTeams = teams.filter((t) => sectionFilter.matches(t.sectionId));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (sectionId === null) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.createTeam(name, sectionId);
      setName("");
      setShowForm(false);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <header style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 20, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: 36, margin: "0 0 4px" }}>צוותים</h1>
          <p style={{ margin: 0, fontSize: 15, color: "var(--color-neutral-600)" }}>
            קיבוץ פרויקטים ולו״זים לפי צוות בתוך הקבוצה
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <SearchFilter
            items={sections}
            label="סינון לפי מדור"
            placeholder="הקלדת שם מדור..."
            open={sectionFilter.open}
            query={sectionFilter.query}
            onToggle={sectionFilter.toggle}
            onQueryChange={sectionFilter.setQuery}
          />
          {mySections.length > 0 && (
            <button className="ma-btn" onClick={() => setShowForm((v) => !v)}>
              {showForm ? "ביטול" : "צוות חדש"}
            </button>
          )}
        </div>
      </header>

      {error && <p className="ma-error">{error}</p>}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="ma-card"
          style={{ padding: "18px 20px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}
        >
          <input
            className="ma-input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder="שם הצוות"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <SectionPicker sections={mySections} value={sectionId} onChange={setSectionId} />
          <button type="submit" className="ma-btn" disabled={submitting || sectionId === null}>
            {submitting ? "שומר..." : "שמירה"}
          </button>
          {sectionId === null && <span className="ma-muted">אין לך מדור שבו ניתן ליצור צוות.</span>}
        </form>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16 }}>
        {visibleTeams.map((team) => {
          const teamProjects = projectsForTeam(projects, team.id);
          const hours = teamProjects.reduce((sum, p) => sum + projectHours(p), 0);
          const pending = teamProjects.reduce((sum, p) => sum + projectPending(p), 0);
          const epicNames = teamProjects.flatMap((p) => p.epics.map((e) => e.name));
          return (
            <div
              key={team.id}
              className="ma-card ma-lift ma-row"
              onClick={() => onOpenTeam(team.id)}
              style={{ padding: "26px 26px 22px" }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
                <span className="ma-avatar" style={{ background: "var(--color-neutral-900)", color: "#fff" }}>
                  {initial(team.name)}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h2 style={{ fontSize: 21 }}>{team.name}</h2>
                  {team.leadName && (
                    <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)", marginTop: 2 }}>
                      ראש צוות · {team.leadName}
                    </div>
                  )}
                </div>
              </div>
              {team.systems.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
                  {team.systems.map((s) => (
                    <span
                      key={s.id}
                      className="ma-chip"
                      style={{ fontSize: 11.5, color: "var(--color-neutral-600)" }}
                    >
                      אחראי · {s.name}
                    </span>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", gap: 10, marginBottom: 18 }}>
                <div style={{ flex: 1, background: "var(--color-bg)", borderRadius: 14, padding: "12px 14px" }}>
                  <div className="ma-num" style={{ fontSize: 24, fontWeight: 600 }}>
                    {teamProjects.length}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--color-neutral-600)" }}>פרויקטים</div>
                </div>
                <div style={{ flex: 1, background: "var(--color-bg)", borderRadius: 14, padding: "12px 14px" }}>
                  <div className="ma-num" style={{ fontSize: 24, fontWeight: 600 }}>
                    {formatHours(hours)}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--color-neutral-600)" }}>שבועיות</div>
                </div>
                <div style={{ flex: 1, background: "var(--color-bg)", borderRadius: 14, padding: "12px 14px" }}>
                  <div className="ma-num" style={{ fontSize: 24, fontWeight: 600, color: pending ? ACCENT : "var(--color-text)" }}>
                    {pending}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--color-neutral-600)" }}>לזימון</div>
                </div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                {teamProjects.map((p) => (
                  <span key={p.id} className="ma-chip" style={{ color: "var(--color-neutral-700)" }}>
                    {p.name}
                  </span>
                ))}
                {teamProjects.length === 0 && (
                  <span className="ma-muted">עדיין לא משויך לאף פרויקט.</span>
                )}
              </div>
              {epicNames.length > 0 && (
                <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--color-neutral-200)" }}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--color-neutral-600)", marginBottom: 8 }}>
                    {epicNames.length} צירים
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                    {epicNames.map((name, i) => (
                      <span
                        key={i}
                        className="ma-chip"
                        style={{
                          color: "var(--color-neutral-800)",
                          fontWeight: 600,
                          background: "var(--color-neutral-200)",
                          borderColor: "var(--color-neutral-200)",
                        }}
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {visibleTeams.length === 0 && <p className="ma-muted">אין עדיין צוותים.</p>}
      </div>
    </div>
  );
}
