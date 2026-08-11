import { useState, type FormEvent } from "react";
import { api } from "../api";
import type { Section, System } from "../api";
import { editableSections } from "../lib/derived";
import { SectionPicker } from "./SectionPicker";
import { useUser } from "../user";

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

interface Props {
  systems: System[];
  sections: Section[];
  defaultSystemId?: number;
  onCreated: (projectId: number) => void;
  onCancel: () => void;
}

// Reused by the Projects screen's "פרויקט חדש" and System Detail's "פרויקט חדש במערכת"
// (via defaultSystemId) — the handoff's static markup doesn't specify an expanded-form
// layout, so this mirrors the fields the app already collected before this redesign.
export function NewProjectForm({ systems, sections, defaultSystemId, onCreated, onCancel }: Props) {
  const user = useUser();
  const mySections = editableSections(user, sections);

  const [form, setForm] = useState(emptyForm);
  const [systemChoice, setSystemChoice] = useState<string>(defaultSystemId ? String(defaultSystemId) : "");
  const [newSystemName, setNewSystemName] = useState("");
  // Only consulted when creating a system inline; picking an existing system takes its section
  // with it.
  const [newSystemSectionId, setNewSystemSectionId] = useState<number | null>(mySections[0]?.id ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      let systemId: number;
      if (systemChoice === NEW_SYSTEM_VALUE) {
        if (newSystemSectionId === null) throw new Error("אין לך מדור שבו ניתן ליצור מערכת.");
        const created = await api.createSystem(newSystemName, newSystemSectionId);
        systemId = created.id;
      } else {
        systemId = Number(systemChoice);
      }

      const project = await api.createProject({
        ...form,
        systemId,
        confluenceUrl: form.confluenceUrl || undefined,
      } as never);
      onCreated(project.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="ma-card"
      style={{ padding: "22px 24px", display: "flex", flexDirection: "column", gap: 12 }}
    >
      {error && <p className="ma-error">{error}</p>}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <input
          className="ma-input"
          style={{ flex: 1, minWidth: 200 }}
          placeholder="שם הפרויקט"
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
        <select className="ma-select" required value={systemChoice} onChange={(e) => setSystemChoice(e.target.value)}>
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
        {systemChoice === NEW_SYSTEM_VALUE && (
          <>
            <input
              className="ma-input"
              placeholder="שם המערכת החדשה"
              required
              value={newSystemName}
              onChange={(e) => setNewSystemName(e.target.value)}
            />
            <SectionPicker
              sections={mySections}
              value={newSystemSectionId}
              onChange={setNewSystemSectionId}
            />
          </>
        )}
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <input
          className="ma-input"
          style={{ flex: 1, minWidth: 160 }}
          placeholder="מטרה"
          required
          value={form.purpose}
          onChange={(e) => setForm({ ...form, purpose: e.target.value })}
        />
        <input
          className="ma-input"
          style={{ flex: 1, minWidth: 160 }}
          placeholder="תפוקה"
          required
          value={form.output}
          onChange={(e) => setForm({ ...form, output: e.target.value })}
        />
        <input
          className="ma-input"
          style={{ flex: 1, minWidth: 160 }}
          placeholder="יעדים מדידים"
          required
          value={form.measurableKPIs}
          onChange={(e) => setForm({ ...form, measurableKPIs: e.target.value })}
        />
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <input
          className="ma-input"
          style={{ flex: 1, minWidth: 160 }}
          placeholder="מנהל פרויקט"
          required
          value={form.managerName}
          onChange={(e) => setForm({ ...form, managerName: e.target.value })}
        />
        <input
          className="ma-input"
          style={{ flex: 1, minWidth: 160 }}
          placeholder="בכיר אחראי"
          required
          value={form.seniorSponsorName}
          onChange={(e) => setForm({ ...form, seniorSponsorName: e.target.value })}
        />
        <input
          className="ma-input"
          style={{ flex: 1, minWidth: 160 }}
          placeholder="ראש צוות מוביל"
          required
          value={form.leadTeamLeaderName}
          onChange={(e) => setForm({ ...form, leadTeamLeaderName: e.target.value })}
        />
      </div>
      <input
        className="ma-input"
        dir="ltr"
        placeholder="קישור ל-Confluence (אופציונלי)"
        value={form.confluenceUrl}
        onChange={(e) => setForm({ ...form, confluenceUrl: e.target.value })}
      />
      <div style={{ display: "flex", gap: 8 }}>
        <button type="submit" className="ma-btn" disabled={submitting}>
          {submitting ? "שומר..." : "שמירה"}
        </button>
        <button type="button" className="ma-link" onClick={onCancel}>
          ביטול
        </button>
      </div>
    </form>
  );
}
