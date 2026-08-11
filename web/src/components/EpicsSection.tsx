import { useState, type FormEvent } from "react";
import { api } from "../api";
import type { Epic, RecurrenceRule, ScheduleType } from "../api";
import { RECURRENCE_LABELS, epicHours, formatHours } from "../lib/derived";
import { RecurringScheduleTable } from "./RecurringScheduleTable";
import { OneTimeScheduleTable } from "./OneTimeScheduleTable";
import { ChevronIcon } from "./icons";

interface EpicsSectionProps {
  projectId: number;
  systemName: string;
  projectName: string;
  epics: Epic[];
  collapsed: Record<string, boolean>;
  canEdit: boolean;
  onToggleEpic: (epicName: string) => void;
  onChange: () => void;
}

export function EpicsSection({
  projectId,
  systemName,
  projectName,
  epics,
  collapsed,
  canEdit,
  onToggleEpic,
  onChange,
}: EpicsSectionProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  const totalHours = epics.reduce((sum, e) => sum + epicHours(e), 0);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.addEpic(projectId, { name, description: description || undefined });
      setName("");
      setDescription("");
      setShowForm(false);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleDeleteEpic(id: number) {
    try {
      await api.deleteEpic(id);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <h2 style={{ fontSize: 22, flex: 1 }}>
          צירים · {formatHours(totalHours)} שבועיות
        </h2>
        {canEdit && (
          <button className="ma-btn" onClick={() => setShowForm((s) => !s)}>
            {showForm ? "ביטול" : "ציר חדש"}
          </button>
        )}
      </div>

      {error && <p className="ma-error">{error}</p>}

      {canEdit && showForm && (
        <form onSubmit={handleSubmit} className="ma-card" style={{ padding: "18px 20px", display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input className="ma-input" style={{ flex: 1, minWidth: 160 }} placeholder="שם הציר" required value={name} onChange={(e) => setName(e.target.value)} />
          <input
            className="ma-input"
            style={{ flex: 1, minWidth: 160 }}
            placeholder="תיאור (אופציונלי)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <button type="submit" className="ma-btn">
            שמירה
          </button>
        </form>
      )}

      {epics.length === 0 ? (
        <p className="ma-muted">אין עדיין צירים לפרויקט זה.</p>
      ) : (
        epics.map((epic) => (
          <EpicCard
            key={epic.id}
            systemName={systemName}
            projectName={projectName}
            epic={epic}
            open={!collapsed[`${projectId}|${epic.name}`]}
            canEdit={canEdit}
            onToggle={() => onToggleEpic(epic.name)}
            onDelete={() => handleDeleteEpic(epic.id)}
            onChange={onChange}
          />
        ))
      )}
    </div>
  );
}

function EpicCard({
  systemName,
  projectName,
  epic,
  open,
  canEdit,
  onToggle,
  onDelete,
  onChange,
}: {
  systemName: string;
  projectName: string;
  epic: Epic;
  open: boolean;
  canEdit: boolean;
  onToggle: () => void;
  onDelete: () => void;
  onChange: () => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [facilitatorName, setFacilitatorName] = useState("");
  const [scheduleType, setScheduleType] = useState<ScheduleType>("Recurring");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [recurrenceRule, setRecurrenceRule] = useState<RecurrenceRule>("WEEKLY");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.addScheduleItem(epic.id, {
        title,
        purpose,
        ownerName,
        facilitatorName,
        scheduleType,
        durationMinutes,
        recurrenceRule: scheduleType === "Recurring" ? recurrenceRule : undefined,
        isInvited: false,
      } as never);
      setTitle("");
      setPurpose("");
      setOwnerName("");
      setFacilitatorName("");
      setShowForm(false);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const recurringItems = epic.scheduleItems.filter((i) => i.scheduleType === "Recurring");
  const oneTimeItems = epic.scheduleItems.filter((i) => i.scheduleType === "OneTime");

  return (
    <section className="ma-card" style={{ padding: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", padding: "22px 24px", background: "var(--color-neutral-200)" }}>
        <button
          className="ma-link"
          onClick={onToggle}
          style={{ background: "var(--color-neutral-100)", width: 32, height: 32, padding: 0, display: "flex", alignItems: "center", justifyContent: "center" }}
          title={open ? "צמצום" : "הרחבה"}
        >
          <ChevronIcon direction={open ? "up" : "down"} />
        </button>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--color-neutral-600)" }}>
            {systemName} › {projectName}
          </div>
          <h3 style={{ fontSize: 19, margin: "2px 0 0" }}>ציר · {epic.name}</h3>
          <div style={{ fontSize: 13, marginTop: 2, color: "var(--color-neutral-600)" }}>
            {epic.description ? `${epic.description} · ` : ""}
            {epic.scheduleItems.length} לו״זים
          </div>
        </div>
        <div className="ma-pill" style={{ background: "var(--color-neutral-100)", color: "var(--color-neutral-800)" }}>
          <span className="ma-num">{formatHours(epicHours(epic))}</span> שבועיות
        </div>
        {canEdit && (
          <>
            <button className="ma-link" style={{ background: "var(--color-neutral-100)" }} onClick={() => setShowForm((s) => !s)}>
              {showForm ? "ביטול" : "הוספת לו״ז"}
            </button>
            <button className="ma-link danger" onClick={onDelete}>
              מחיקה
            </button>
          </>
        )}
      </div>

      {open && (
        <div style={{ padding: "6px 24px 20px" }}>
          {error && <p className="ma-error">{error}</p>}

          {canEdit && showForm && (
            <form onSubmit={handleSubmit} className="ma-card" style={{ padding: "16px 18px", margin: "16px 0", display: "flex", gap: 10, flexWrap: "wrap" }}>
              <input className="ma-input" style={{ flex: 1, minWidth: 140 }} placeholder="כותרת" required value={title} onChange={(e) => setTitle(e.target.value)} />
              <input className="ma-input" style={{ flex: 1, minWidth: 140 }} placeholder="מטרה" required value={purpose} onChange={(e) => setPurpose(e.target.value)} />
              <input className="ma-input" style={{ flex: 1, minWidth: 140 }} placeholder="בראשות" required value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
              <input
                className="ma-input"
                style={{ flex: 1, minWidth: 140 }}
                placeholder="מוביל דיון"
                required
                value={facilitatorName}
                onChange={(e) => setFacilitatorName(e.target.value)}
              />
              <select className="ma-select" value={scheduleType} onChange={(e) => setScheduleType(e.target.value as ScheduleType)}>
                <option value="Recurring">מחזורי</option>
                <option value="OneTime">חד-פעמי</option>
              </select>
              <input
                type="number"
                className="ma-input"
                style={{ width: 120 }}
                min={1}
                placeholder="משך בדקות"
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
              />
              {scheduleType === "Recurring" && (
                <select className="ma-select" value={recurrenceRule} onChange={(e) => setRecurrenceRule(e.target.value as RecurrenceRule)}>
                  {(Object.keys(RECURRENCE_LABELS) as RecurrenceRule[]).map((rule) => (
                    <option key={rule} value={rule}>
                      {RECURRENCE_LABELS[rule]}
                    </option>
                  ))}
                </select>
              )}
              <button type="submit" className="ma-btn">
                שמירה
              </button>
            </form>
          )}

          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--color-neutral-600)", padding: "16px 0 2px" }}>מחזורי</div>
          <RecurringScheduleTable items={recurringItems} canEdit={canEdit} onChange={onChange} />

          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--color-neutral-600)", padding: "18px 0 2px" }}>חד-פעמי</div>
          <OneTimeScheduleTable items={oneTimeItems} canEdit={canEdit} onChange={onChange} />
        </div>
      )}
    </section>
  );
}
