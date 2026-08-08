import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import type { Project, System } from "../api";

interface Props {
  onSelect: (id: number) => void;
}

const NEW_SYSTEM_VALUE = "__new__";

const emptyForm = {
  name: "",
  purpose: "",
  output: "",
  measurableKPIs: "",
  managerName: "",
  seniorSponsorName: "",
  leadTeamLeaderName: "",
  confluenceUrl: "",
};

export function ProjectList({ onSelect }: Props) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [systems, setSystems] = useState<System[]>([]);
  const [systemFilter, setSystemFilter] = useState<number | "all">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [systemChoice, setSystemChoice] = useState<string>("");
  const [newSystemName, setNewSystemName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function refresh() {
    return Promise.all([api.listProjects(), api.listSystems()])
      .then(([p, s]) => {
        setProjects(p);
        setSystems(s);
        setError(null);
      })
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    setLoading(true);
    refresh().finally(() => setLoading(false));
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      let systemId: number;
      if (systemChoice === NEW_SYSTEM_VALUE) {
        const created = await api.createSystem(newSystemName);
        systemId = created.id;
      } else {
        systemId = Number(systemChoice);
      }

      await api.createProject({
        ...form,
        systemId,
        confluenceUrl: form.confluenceUrl || undefined,
      } as never);
      setForm(emptyForm);
      setSystemChoice("");
      setNewSystemName("");
      setShowForm(false);
      refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  const visibleProjects =
    systemFilter === "all" ? projects : projects.filter((p) => p.systemId === systemFilter);

  return (
    <div>
      <div className="page-header">
        <h1>פרויקטים</h1>
        <button onClick={() => setShowForm((s) => !s)}>
          {showForm ? "ביטול" : "פרויקט חדש"}
        </button>
      </div>

      {error && <p className="error">{error}</p>}

      {showForm && (
        <form className="card" onSubmit={handleSubmit}>
          <label>
            שם הפרויקט
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label>
            מערכת
            <select required value={systemChoice} onChange={(e) => setSystemChoice(e.target.value)}>
              <option value="" disabled>
                בחירת מערכת
              </option>
              {systems.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value={NEW_SYSTEM_VALUE}>+ מערכת חדשה</option>
            </select>
          </label>
          {systemChoice === NEW_SYSTEM_VALUE && (
            <label>
              שם המערכת החדשה
              <input
                required
                value={newSystemName}
                onChange={(e) => setNewSystemName(e.target.value)}
              />
            </label>
          )}
          <label>
            מטרה
            <input
              required
              value={form.purpose}
              onChange={(e) => setForm({ ...form, purpose: e.target.value })}
            />
          </label>
          <label>
            תפוקה
            <input
              required
              value={form.output}
              onChange={(e) => setForm({ ...form, output: e.target.value })}
            />
          </label>
          <label>
            יעדים מדידים
            <input
              required
              value={form.measurableKPIs}
              onChange={(e) => setForm({ ...form, measurableKPIs: e.target.value })}
            />
          </label>
          <label>
            מנהל פרויקט
            <input
              required
              value={form.managerName}
              onChange={(e) => setForm({ ...form, managerName: e.target.value })}
            />
          </label>
          <label>
            בכיר אחראי
            <input
              required
              value={form.seniorSponsorName}
              onChange={(e) => setForm({ ...form, seniorSponsorName: e.target.value })}
            />
          </label>
          <label>
            ראש צוות מוביל
            <input
              required
              value={form.leadTeamLeaderName}
              onChange={(e) => setForm({ ...form, leadTeamLeaderName: e.target.value })}
            />
          </label>
          <label>
            קישור ל-Confluence (אופציונלי)
            <input
              value={form.confluenceUrl}
              onChange={(e) => setForm({ ...form, confluenceUrl: e.target.value })}
            />
          </label>
          <button type="submit" disabled={submitting}>
            {submitting ? "שומר..." : "שמירה"}
          </button>
        </form>
      )}

      {systems.length > 0 && (
        <div className="inline-form">
          <label>
            סינון לפי מערכת
            <select
              value={systemFilter}
              onChange={(e) => setSystemFilter(e.target.value === "all" ? "all" : Number(e.target.value))}
            >
              <option value="all">כל המערכות</option>
              {systems.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {loading ? (
        <p>טוען...</p>
      ) : visibleProjects.length === 0 ? (
        <p>אין פרויקטים להצגה.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>שם</th>
              <th>מערכת</th>
              <th>מנהל פרויקט</th>
              <th>דד-ליין נוכחי</th>
            </tr>
          </thead>
          <tbody>
            {visibleProjects.map((p) => (
              <tr key={p.id} className="clickable" onClick={() => onSelect(p.id)}>
                <td>{p.name}</td>
                <td>{p.system?.name ?? "-"}</td>
                <td>{p.managerName}</td>
                <td>{p.currentDeadline ? new Date(p.currentDeadline).toLocaleDateString("he-IL") : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
