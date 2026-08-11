import { useState, type FormEvent } from "react";
import { api } from "../api";
import type { EntityType, ProjectEntity, Team } from "../api";
import { initial } from "../lib/derived";
import { TrashIcon } from "./icons";

// "Dept" is an outside department involved in a project — deliberately not "מדור", which is
// now the org unit that owns systems and teams and scopes permissions (see the Section model).
const ENTITY_TYPE_LABELS: Record<EntityType, string> = {
  Team: "צוות",
  Dept: "מחלקה",
  Client: "לקוח",
};

interface Props {
  projectId: number;
  title: string;
  types: EntityType[];
  entities: ProjectEntity[];
  teams: Team[];
  emptyLabel: string;
  canEdit: boolean;
  onChange: () => void;
}

export function EntitiesSection({ projectId, title, types, entities, teams, emptyLabel, canEdit, onChange }: Props) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [teamId, setTeamId] = useState<string>("");
  const [roleInProject, setRoleInProject] = useState("");
  const [entityType, setEntityType] = useState<EntityType>(types[0]);
  const [error, setError] = useState<string | null>(null);

  const filtered = entities.filter((e) => types.includes(e.entityType));
  const isTeam = entityType === "Team";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.addEntity(
        projectId,
        isTeam
          ? { teamId: Number(teamId), roleInProject, entityType }
          : { name, roleInProject, entityType }
      );
      setName("");
      setTeamId("");
      setRoleInProject("");
      setEntityType(types[0]);
      setShowForm(false);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleDelete(id: number) {
    try {
      await api.deleteEntity(id);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="ma-card" style={{ padding: "22px 22px 18px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <h3 style={{ fontSize: 16, flex: 1 }}>{title}</h3>
        {canEdit && (
          <button className="ma-link" onClick={() => setShowForm((s) => !s)}>
            {showForm ? "ביטול" : "הוספה"}
          </button>
        )}
      </div>

      {error && <p className="ma-error">{error}</p>}

      {canEdit && showForm && (
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
          {types.length > 1 && (
            <select className="ma-select" value={entityType} onChange={(e) => setEntityType(e.target.value as EntityType)}>
              {types.map((t) => (
                <option key={t} value={t}>
                  {ENTITY_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          )}
          {isTeam ? (
            teams.length === 0 ? (
              <p className="ma-muted">אין עדיין צוותים — צרו צוות במסך "צוותים" קודם.</p>
            ) : (
              <select className="ma-select" required value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                <option value="" disabled>
                  בחירת צוות
                </option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )
          ) : (
            <input className="ma-input" placeholder="שם" required value={name} onChange={(e) => setName(e.target.value)} />
          )}
          <input
            className="ma-input"
            placeholder="תפקיד בפרויקט"
            required
            value={roleInProject}
            onChange={(e) => setRoleInProject(e.target.value)}
          />
          <button type="submit" className="ma-btn" disabled={isTeam && teams.length === 0}>
            שמירה
          </button>
        </form>
      )}

      {filtered.length === 0 ? (
        <p className="ma-muted">{emptyLabel}</p>
      ) : (
        filtered.map((e) => {
          const displayName = e.entityType === "Team" ? e.team?.name ?? "צוות לא ידוע" : e.name;
          return (
            <div
              key={e.id}
              style={{ padding: "10px 0", borderTop: "1px solid var(--color-neutral-200)", fontSize: 13, display: "flex", gap: 10, alignItems: "center" }}
            >
              <span className="ma-avatar" style={{ width: 30, height: 30, fontSize: 13 }}>
                {initial(displayName ?? "")}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <strong>{displayName}</strong>
                <span style={{ display: "block", color: "var(--color-neutral-600)" }}>{e.roleInProject}</span>
              </span>
              {types.length > 1 && (
                <span className="ma-pill" style={{ background: "var(--color-neutral-200)", color: "var(--color-neutral-700)" }}>
                  {ENTITY_TYPE_LABELS[e.entityType]}
                </span>
              )}
              {/* Not shown in the handoff's static markup (only a header-level "הוספה" is
                  specified) — kept as an icon-only button so existing per-row delete isn't
                  silently lost while staying visually minimal. */}
              {canEdit && (
                <button className="ma-link danger" style={{ padding: 6 }} onClick={() => handleDelete(e.id)} title="מחיקה" aria-label="מחיקה">
                  <TrashIcon />
                </button>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
