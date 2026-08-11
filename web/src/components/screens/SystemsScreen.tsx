import { useState, type FormEvent } from "react";
import { api } from "../../api";
import type { ProjectDetail, Section, System } from "../../api";
import { editableSections, formatHours, initial, projectHours, projectPending } from "../../lib/derived";
import { SearchFilter, useSearchFilter } from "../SearchFilter";
import { SectionPicker } from "../SectionPicker";
import { useUser } from "../../user";

interface Props {
  projects: ProjectDetail[];
  systems: System[];
  sections: Section[];
  onOpenSystem: (id: number) => void;
  onChange: () => void;
}

const ACCENT = "var(--color-accent-700)";

export function SystemsScreen({ projects, systems, sections, onOpenSystem, onChange }: Props) {
  const user = useUser();
  const mySections = editableSections(user, sections);

  const sectionFilter = useSearchFilter(sections);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [sectionId, setSectionId] = useState<number | null>(mySections[0]?.id ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleSystems = systems.filter((s) => sectionFilter.matches(s.sectionId));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (sectionId === null) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.createSystem(name, sectionId);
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
          <h1 style={{ fontSize: 36, margin: "0 0 4px" }}>מערכות</h1>
          <p style={{ margin: 0, fontSize: 15, color: "var(--color-neutral-600)" }}>כל מערכת והעומס שהיא מייצרת</p>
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
              {showForm ? "ביטול" : "מערכת חדשה"}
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
            placeholder="שם המערכת"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <SectionPicker sections={mySections} value={sectionId} onChange={setSectionId} />
          <button type="submit" className="ma-btn" disabled={submitting || sectionId === null}>
            {submitting ? "שומר..." : "שמירה"}
          </button>
          {sectionId === null && <span className="ma-muted">אין לך מדור שבו ניתן ליצור מערכת.</span>}
        </form>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16 }}>
        {visibleSystems.map((s) => {
          const sysProjects = projects.filter((p) => p.systemId === s.id);
          const hours = sysProjects.reduce((sum, p) => sum + projectHours(p), 0);
          const pending = sysProjects.reduce((sum, p) => sum + projectPending(p), 0);
          const epicNames = sysProjects.flatMap((p) => p.epics.map((e) => e.name));
          return (
            <div
              key={s.id}
              className="ma-card ma-lift ma-row"
              onClick={() => onOpenSystem(s.id)}
              style={{ padding: "26px 26px 22px" }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
                <span className="ma-avatar" style={{ background: "var(--color-neutral-900)", color: "#fff" }}>
                  {initial(s.name)}
                </span>
                <h2 style={{ fontSize: 21, flex: 1, minWidth: 0 }}>{s.name}</h2>
              </div>
              <div style={{ display: "flex", gap: 10, marginBottom: 18 }}>
                <div style={{ flex: 1, background: "var(--color-bg)", borderRadius: 14, padding: "12px 14px" }}>
                  <div className="ma-num" style={{ fontSize: 24, fontWeight: 600 }}>
                    {sysProjects.length}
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
                {sysProjects.map((p) => (
                  <span key={p.id} className="ma-chip" style={{ color: "var(--color-neutral-700)" }}>
                    {p.name}
                  </span>
                ))}
              </div>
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
            </div>
          );
        })}
        {visibleSystems.length === 0 && <p className="ma-muted">אין עדיין מערכות.</p>}
      </div>
    </div>
  );
}
