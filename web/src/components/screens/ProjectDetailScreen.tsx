import { useState } from "react";
import { api } from "../../api";
import type { ProjectDetail, Team } from "../../api";
import { canEditSection, deadlineState, formatDate, formatHours, projectHours, projectPending } from "../../lib/derived";
import { useUser } from "../../user";
import { BackArrowIcon } from "../icons";
import { DeadlineSection } from "../DeadlineSection";
import { EntitiesSection } from "../EntitiesSection";
import { EpicsSection } from "../EpicsSection";

interface Props {
  projectId: number;
  projects: ProjectDetail[];
  teams: Team[];
  collapsed: Record<string, boolean>;
  onToggleEpic: (projectId: number, epicName: string) => void;
  onBack: () => void;
  onChange: () => void;
}

export function ProjectDetailScreen({ projectId, projects, teams, collapsed, onToggleEpic, onBack, onChange }: Props) {
  const user = useUser();
  const [editingLink, setEditingLink] = useState(false);
  const [linkDraft, setLinkDraft] = useState("");
  const [editingSummary, setEditingSummary] = useState(false);
  const [purposeDraft, setPurposeDraft] = useState("");
  const [outputDraft, setOutputDraft] = useState("");
  const [kpisDraft, setKpisDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const found = projects.find((p) => p.id === projectId);

  if (!found) {
    return <p className="ma-muted">הפרויקט לא נמצא.</p>;
  }

  // Nested function declarations below don't retain TS's narrowing of `project` from the
  // guard above (a closure-hoisting limitation, not a real runtime possibility) — this alias
  // is definitely-typed so they don't each need their own non-null assertions.
  const project = found;

  // A project inherits its section from its system — Project has no sectionId of its own,
  // deliberately, since PUT /api/projects/:id can move it between systems.
  const canEdit = canEditSection(user, project.system.sectionId);

  const state = deadlineState(project);
  const hours = projectHours(project);
  const pending = projectPending(project);
  const itemsCount = project.epics.reduce((sum, e) => sum + e.scheduleItems.length, 0);

  function startEdit() {
    setLinkDraft(project.confluenceUrl ?? "");
    setEditingLink(true);
  }

  async function saveLink() {
    setError(null);
    try {
      await api.updateProject(project.id, {
        systemId: project.systemId,
        name: project.name,
        purpose: project.purpose,
        output: project.output,
        measurableKPIs: project.measurableKPIs,
        managerName: project.managerName,
        seniorSponsorName: project.seniorSponsorName,
        leadTeamLeaderName: project.leadTeamLeaderName,
        confluenceUrl: linkDraft.trim() || null,
      });
      setEditingLink(false);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function startEditSummary() {
    setPurposeDraft(project.purpose);
    setOutputDraft(project.output);
    setKpisDraft(project.measurableKPIs);
    setEditingSummary(true);
  }

  async function saveSummary() {
    setError(null);
    try {
      await api.updateProject(project.id, {
        systemId: project.systemId,
        name: project.name,
        purpose: purposeDraft,
        output: outputDraft,
        measurableKPIs: kpisDraft,
        managerName: project.managerName,
        seniorSponsorName: project.seniorSponsorName,
        leadTeamLeaderName: project.leadTeamLeaderName,
        confluenceUrl: project.confluenceUrl,
      });
      setEditingSummary(false);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div>
        <button className="ma-link" onClick={onBack}>
          <BackArrowIcon />
          חזרה לפרויקטים
        </button>
      </div>

      {error && <p className="ma-error">{error}</p>}

      <header style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 24, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <span className="ma-chip" style={{ color: "var(--color-neutral-700)" }}>
            {project.system.name}
          </span>
          <h1 style={{ fontSize: 38, margin: "10px 0 0", maxWidth: 680 }}>{project.name}</h1>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {project.confluenceUrl && (
            <a className="ma-btn" href={project.confluenceUrl} target="_blank" rel="noreferrer">
              עמוד Confluence
            </a>
          )}
          {canEdit && (
            <button className="ma-link" onClick={startEdit}>
              {project.confluenceUrl ? "עריכת הקישור" : "הוספת קישור Confluence"}
            </button>
          )}
        </div>
      </header>

      {canEdit && editingLink && (
        <div className="ma-card" style={{ padding: "18px 20px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: "var(--color-neutral-600)" }}>קישור Confluence</label>
          <input
            type="url"
            dir="ltr"
            className="ma-input"
            style={{ flex: 1, minWidth: 260 }}
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            placeholder="https://confluence.example.com/display/..."
          />
          <button className="ma-btn" onClick={saveLink}>
            שמירה
          </button>
          <button className="ma-link" onClick={() => setEditingLink(false)}>
            ביטול
          </button>
        </div>
      )}

      <section className="ma-kpis" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16 }}>
        <div className="ma-card" style={{ padding: "22px 22px 20px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--color-neutral-600)" }}>דד-ליין</div>
          <div className="ma-num" style={{ fontSize: 27, fontWeight: 600, marginTop: 8, color: state.color }}>
            {project.currentDeadline ? formatDate(project.currentDeadline) : "—"}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>{state.note}</div>
        </div>
        <div className="ma-card" style={{ padding: "22px 22px 20px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--color-neutral-600)" }}>שעות שבועיות</div>
          <div className="ma-num" style={{ fontSize: 27, fontWeight: 600, marginTop: 8 }}>
            {formatHours(hours)}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>{project.epics.length} צירים פעילים</div>
        </div>
        <div className="ma-card" style={{ padding: "22px 22px 20px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--color-neutral-600)" }}>ממתין לזימון</div>
          <div
            className="ma-num"
            style={{ fontSize: 27, fontWeight: 600, marginTop: 8, color: pending ? "var(--color-accent-700)" : "var(--color-text)" }}
          >
            {pending}
          </div>
          <div style={{ fontSize: 12.5, color: "var(--color-neutral-600)" }}>מתוך {itemsCount} לו״זים</div>
        </div>
        <div className="ma-card" style={{ padding: "22px 22px 20px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--color-neutral-600)" }}>אחריות</div>
          <div style={{ fontSize: 13.5, marginTop: 8, lineHeight: 1.7 }}>
            <div>
              <span style={{ color: "var(--color-neutral-600)" }}>מנהל</span> {project.managerName}
            </div>
            <div>
              <span style={{ color: "var(--color-neutral-600)" }}>בכיר</span> {project.seniorSponsorName}
            </div>
            <div>
              <span style={{ color: "var(--color-neutral-600)" }}>ראש צוות</span> {project.leadTeamLeaderName}
            </div>
          </div>
        </div>
      </section>

      <div className="ma-split" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 340px", gap: 16, alignItems: "start" }}>
        <div style={{ minWidth: 0 }}>
          <EpicsSection
            projectId={project.id}
            systemName={project.system.name}
            projectName={project.name}
            epics={project.epics}
            collapsed={collapsed}
            canEdit={canEdit}
            onToggleEpic={(epicName) => onToggleEpic(project.id, epicName)}
            onChange={onChange}
          />
        </div>

        <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="ma-card" style={{ padding: "22px 22px 20px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <h3 style={{ fontSize: 16, margin: 0 }}>מטרה ותפוקה</h3>
              {canEdit && !editingSummary && (
                <button className="ma-link" onClick={startEditSummary}>
                  עריכה
                </button>
              )}
            </div>

            {editingSummary ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: "var(--color-neutral-600)" }}>
                  מטרה
                  <textarea
                    className="ma-input"
                    style={{ width: "100%", marginTop: 4, resize: "vertical", borderRadius: 14 }}
                    rows={2}
                    value={purposeDraft}
                    onChange={(e) => setPurposeDraft(e.target.value)}
                  />
                </label>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: "var(--color-neutral-600)" }}>
                  תפוקה
                  <textarea
                    className="ma-input"
                    style={{ width: "100%", marginTop: 4, resize: "vertical", borderRadius: 14 }}
                    rows={2}
                    value={outputDraft}
                    onChange={(e) => setOutputDraft(e.target.value)}
                  />
                </label>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: "var(--color-neutral-600)" }}>
                  יעדים מדידים
                  <textarea
                    className="ma-input"
                    style={{ width: "100%", marginTop: 4, resize: "vertical", borderRadius: 14 }}
                    rows={2}
                    value={kpisDraft}
                    onChange={(e) => setKpisDraft(e.target.value)}
                  />
                </label>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="ma-btn" onClick={saveSummary}>
                    שמירה
                  </button>
                  <button className="ma-link" onClick={() => setEditingSummary(false)}>
                    ביטול
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <p style={{ fontSize: 13.5, lineHeight: 1.5, margin: 0, whiteSpace: "pre-wrap" }}>
                  <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--color-neutral-600)", marginBottom: 2 }}>
                    מטרה
                  </span>
                  {project.purpose || "—"}
                </p>
                <p style={{ fontSize: 13.5, lineHeight: 1.5, margin: 0, whiteSpace: "pre-wrap" }}>
                  <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--color-neutral-600)", marginBottom: 2 }}>
                    תפוקה
                  </span>
                  {project.output || "—"}
                </p>
                <p style={{ fontSize: 13.5, lineHeight: 1.5, margin: 0, whiteSpace: "pre-wrap" }}>
                  <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--color-neutral-600)", marginBottom: 2 }}>
                    יעדים מדידים
                  </span>
                  {project.measurableKPIs || "—"}
                </p>
              </div>
            )}
          </div>

          <DeadlineSection
            projectId={project.id}
            history={project.deadlineHistory}
            canEdit={canEdit}
            onChange={onChange}
          />

          <EntitiesSection
            projectId={project.id}
            title="מחלקות וצוותים"
            types={["Team", "Dept"]}
            entities={project.entities}
            teams={teams}
            emptyLabel="אין עדיין מחלקות או צוותים מקושרים לפרויקט זה."
            canEdit={canEdit}
            onChange={onChange}
          />

          <EntitiesSection
            projectId={project.id}
            title="לקוחות"
            types={["Client"]}
            entities={project.entities}
            teams={teams}
            emptyLabel="אין עדיין לקוחות מקושרים לפרויקט זה."
            canEdit={canEdit}
            onChange={onChange}
          />
        </aside>
      </div>
    </div>
  );
}
