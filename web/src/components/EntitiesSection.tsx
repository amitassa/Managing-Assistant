import { useState, type FormEvent } from "react";
import { api } from "../api";
import type { EntityType, ProjectEntity } from "../api";
import { TrashIcon } from "./icons";

const ENTITY_TYPE_LABELS: Record<EntityType, string> = {
  Team: "צוות",
  Dept: "מדור",
  Client: "לקוח",
};

interface Props {
  projectId: number;
  title: string;
  types: EntityType[];
  entities: ProjectEntity[];
  emptyLabel: string;
  onChange: () => void;
}

export function EntitiesSection({ projectId, title, types, entities, emptyLabel, onChange }: Props) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [roleInProject, setRoleInProject] = useState("");
  const [entityType, setEntityType] = useState<EntityType>(types[0]);
  const [error, setError] = useState<string | null>(null);

  const filtered = entities.filter((e) => types.includes(e.entityType));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.addEntity(projectId, { name, roleInProject, entityType });
      setName("");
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
    <section className="card">
      <div className="section-header">
        <h2>{title}</h2>
        <button onClick={() => setShowForm((s) => !s)}>{showForm ? "ביטול" : "הוספה"}</button>
      </div>

      {error && <p className="error">{error}</p>}

      {showForm && (
        <form onSubmit={handleSubmit} className="inline-form">
          <input placeholder="שם" required value={name} onChange={(e) => setName(e.target.value)} />
          <input
            placeholder="תפקיד בפרויקט"
            required
            value={roleInProject}
            onChange={(e) => setRoleInProject(e.target.value)}
          />
          {types.length > 1 && (
            <select value={entityType} onChange={(e) => setEntityType(e.target.value as EntityType)}>
              {types.map((t) => (
                <option key={t} value={t}>
                  {ENTITY_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          )}
          <button type="submit">שמירה</button>
        </form>
      )}

      {filtered.length === 0 ? (
        <p className="muted">{emptyLabel}</p>
      ) : (
        <ul className="list">
          {filtered.map((e) => (
            <li key={e.id}>
              <span>
                {e.name} — {e.roleInProject}
                {types.length > 1 ? ` (${ENTITY_TYPE_LABELS[e.entityType]})` : ""}
              </span>
              <button className="link-button danger" onClick={() => handleDelete(e.id)}>
                <TrashIcon />
                מחיקה
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
