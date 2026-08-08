import { useState, type FormEvent } from "react";
import { api } from "../api";
import type { Epic, RecurrenceRule, ScheduleType } from "../api";

const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
  DAILY: "יומי",
  WEEKLY: "שבועי",
  BIWEEKLY: "דו-שבועי",
  MONTHLY: "חודשי",
};
import { RecurringScheduleTable } from "./RecurringScheduleTable";
import { OneTimeScheduleTable } from "./OneTimeScheduleTable";
import { TrashIcon } from "./icons";

interface EpicsSectionProps {
  projectId: number;
  epics: Epic[];
  weeklyHoursByEpic: Record<number, number>;
  totalWeeklyHours: number;
  onChange: () => void;
}

export function EpicsSection({
  projectId,
  epics,
  weeklyHoursByEpic,
  totalWeeklyHours,
  onChange,
}: EpicsSectionProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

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
    <section className="card">
      <div className="section-header">
        <h2>צירים (Epics) — סה"כ {totalWeeklyHours} שעות שבועיות</h2>
        <button onClick={() => setShowForm((s) => !s)}>{showForm ? "ביטול" : "ציר חדש"}</button>
      </div>

      {error && <p className="error">{error}</p>}

      {showForm && (
        <form onSubmit={handleSubmit} className="inline-form">
          <input placeholder="שם הציר" required value={name} onChange={(e) => setName(e.target.value)} />
          <input
            placeholder="תיאור (אופציונלי)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <button type="submit">שמירה</button>
        </form>
      )}

      {epics.length === 0 ? (
        <p className="muted">אין עדיין צירים לפרויקט זה.</p>
      ) : (
        epics.map((epic) => (
          <EpicCard
            key={epic.id}
            epic={epic}
            weeklyHours={weeklyHoursByEpic[epic.id] ?? 0}
            onDelete={() => handleDeleteEpic(epic.id)}
            onChange={onChange}
          />
        ))
      )}
    </section>
  );
}

function EpicCard({
  epic,
  weeklyHours,
  onDelete,
  onChange,
}: {
  epic: Epic;
  weeklyHours: number;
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
    <div className="epic-card">
      <div className="section-header">
        <h3>
          {epic.name} — {weeklyHours} שעות שבועיות
        </h3>
        <div className="actions">
          <button onClick={() => setShowForm((s) => !s)}>{showForm ? "ביטול" : "הוספת לו\"ז"}</button>
          <button className="link-button danger" onClick={onDelete}>
            <TrashIcon />
            מחיקת ציר
          </button>
        </div>
      </div>
      {epic.description && <p className="muted">{epic.description}</p>}
      {error && <p className="error">{error}</p>}

      {showForm && (
        <form onSubmit={handleSubmit} className="inline-form">
          <input placeholder="כותרת" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <input placeholder="מטרה" required value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          <input
            placeholder="בראשות"
            required
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
          />
          <input
            placeholder="מוביל דיון"
            required
            value={facilitatorName}
            onChange={(e) => setFacilitatorName(e.target.value)}
          />
          <select value={scheduleType} onChange={(e) => setScheduleType(e.target.value as ScheduleType)}>
            <option value="Recurring">מחזורי</option>
            <option value="OneTime">חד-פעמי</option>
          </select>
          <input
            type="number"
            min={1}
            placeholder="משך בדקות"
            required
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
          />
          {scheduleType === "Recurring" && (
            <select value={recurrenceRule} onChange={(e) => setRecurrenceRule(e.target.value as RecurrenceRule)}>
              {(Object.keys(RECURRENCE_LABELS) as RecurrenceRule[]).map((rule) => (
                <option key={rule} value={rule}>
                  {RECURRENCE_LABELS[rule]}
                </option>
              ))}
            </select>
          )}
          <button type="submit">שמירה</button>
        </form>
      )}

      <h4>לו"זים מחזוריים</h4>
      <RecurringScheduleTable items={recurringItems} onChange={onChange} />

      <h4>לו"זים חד-פעמיים</h4>
      <OneTimeScheduleTable items={oneTimeItems} onChange={onChange} />
    </div>
  );
}
