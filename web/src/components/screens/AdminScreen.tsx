import { useEffect, useState, type FormEvent } from "react";
import { api } from "../../api";
import type { ManagedUser, Section, SectionMember, SectionRole } from "../../api";
import { editableSections, initial } from "../../lib/derived";
import { useUser } from "../../user";

const MIN_PASSWORD_LENGTH = 8;
const RESET_CONFIRMATION = "אפס";

const ROLE_LABELS: Record<SectionRole, string> = {
  Manager: "מנהל מדור",
  Viewer: "צפייה",
};

interface Props {
  sections: Section[];
  onChange: () => void;
}

// One screen with conditional sections rather than two screens: what a section manager sees is
// a strict subset of what an admin sees — the permissions block for their own sections, and
// nothing else.
export function AdminScreen({ sections, onChange }: Props) {
  const user = useUser();
  const mySections = editableSections(user, sections);
  // UsersCard and SectionMembers each fetch their own data independently, but each shows a
  // summary derived from the other (a user's row lists their section roles; a section's member
  // picker lists which users are still unassigned). These two counters are the cross-refresh
  // signal so a change on one side reaches the other without a manual page refresh.
  const [usersVersion, setUsersVersion] = useState(0);
  const [membershipsVersion, setMembershipsVersion] = useState(0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 860 }}>
      <header>
        <h1 style={{ fontSize: 36, margin: "0 0 4px" }}>ניהול</h1>
        <p style={{ margin: 0, fontSize: 15, color: "var(--color-neutral-600)" }}>
          {user.isAdmin ? "מדורים, משתמשים והרשאות" : "הרשאות המדורים שבניהולך"}
        </p>
      </header>

      {user.isAdmin && <SectionsCard sections={sections} onChange={onChange} />}

      <PermissionsCard
        sections={mySections}
        usersVersion={usersVersion}
        onMembershipsChanged={() => setMembershipsVersion((v) => v + 1)}
      />

      {user.isAdmin && (
        <UsersCard onUsersChanged={() => setUsersVersion((v) => v + 1)} membershipsVersion={membershipsVersion} />
      )}

      {user.isAdmin && <DangerZoneCard onChange={onChange} />}
    </div>
  );
}

// --- sections ---------------------------------------------------------------

function SectionsCard({ sections, onChange }: { sections: Section[]; onChange: () => void }) {
  const [name, setName] = useState("");
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="ma-card" style={{ padding: "22px 24px" }}>
      <h3 style={{ fontSize: 15, margin: "0 0 14px" }}>מדורים</h3>
      {error && <p className="ma-error">{error}</p>}

      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          run(async () => {
            await api.createSection(name);
            setName("");
          });
        }}
        style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBlockEnd: 14 }}
      >
        <input
          className="ma-input"
          style={{ flex: 1, minWidth: 200 }}
          placeholder="שם המדור החדש"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="ma-btn">
          הוספה
        </button>
      </form>

      {sections.length === 0 && <p className="ma-muted">אין עדיין מדורים.</p>}
      {sections.map((section) => (
        <div
          key={section.id}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 0",
            borderBlockStart: "1px solid var(--color-neutral-200)",
            flexWrap: "wrap",
          }}
        >
          {renamingId === section.id ? (
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                run(async () => {
                  await api.renameSection(section.id, nameDraft);
                  setRenamingId(null);
                });
              }}
              style={{ display: "flex", gap: 8, flex: 1, flexWrap: "wrap" }}
            >
              <input
                className="ma-input"
                style={{ flex: 1, minWidth: 180 }}
                required
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
              />
              <button type="submit" className="ma-btn">
                שמירה
              </button>
              <button type="button" className="ma-link" onClick={() => setRenamingId(null)}>
                ביטול
              </button>
            </form>
          ) : (
            <>
              <span style={{ flex: 1, minWidth: 0, fontWeight: 600, fontSize: 14 }}>{section.name}</span>
              <button
                className="ma-link"
                onClick={() => {
                  setRenamingId(section.id);
                  setNameDraft(section.name);
                }}
              >
                שינוי שם
              </button>
              {/* The server refuses to delete a populated section — deleting one would cascade
                  away every project, epic and schedule item under it. */}
              <button className="ma-link danger" onClick={() => run(() => api.deleteSection(section.id))}>
                מחיקה
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

// --- permissions ------------------------------------------------------------

function PermissionsCard({
  sections,
  usersVersion,
  onMembershipsChanged,
}: {
  sections: Section[];
  usersVersion: number;
  onMembershipsChanged: () => void;
}) {
  const user = useUser();
  const [sectionId, setSectionId] = useState<number | null>(sections[0]?.id ?? null);

  if (sections.length === 0) {
    return (
      <div className="ma-card" style={{ padding: "22px 24px" }}>
        <h3 style={{ fontSize: 15, margin: "0 0 10px" }}>הרשאות</h3>
        <p className="ma-muted" style={{ margin: 0 }}>
          אין מדורים לניהול.
        </p>
      </div>
    );
  }

  const active = sectionId ?? sections[0].id;

  return (
    <div className="ma-card" style={{ padding: "22px 24px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBlockEnd: 14, flexWrap: "wrap" }}>
        <h3 style={{ fontSize: 15, margin: 0, flex: 1 }}>הרשאות</h3>
        {sections.length > 1 && (
          <select className="ma-select" value={active} onChange={(e) => setSectionId(Number(e.target.value))}>
            {sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Keyed by section so switching re-mounts and refetches, instead of briefly showing the
          previous section's members. */}
      <SectionMembers
        key={active}
        sectionId={active}
        canAppointManager={user.isAdmin}
        usersVersion={usersVersion}
        onMembershipsChanged={onMembershipsChanged}
      />
    </div>
  );
}

function SectionMembers({
  sectionId,
  canAppointManager,
  usersVersion,
  onMembershipsChanged,
}: {
  sectionId: number;
  canAppointManager: boolean;
  usersVersion: number;
  onMembershipsChanged: () => void;
}) {
  const [members, setMembers] = useState<SectionMember[] | null>(null);
  const [candidates, setCandidates] = useState<{ id: number; username: string }[]>([]);
  const [pickedUserId, setPickedUserId] = useState("");
  const [role, setRole] = useState<SectionRole>("Viewer");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      const [m, c] = await Promise.all([
        api.listSectionMembers(sectionId),
        api.listSectionCandidates(sectionId),
      ]);
      setMembers(m);
      setCandidates(c);
      setPickedUserId("");
    } catch (err) {
      setError((err as Error).message);
      setMembers([]);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionId, usersVersion]);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await load();
      onMembershipsChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (members === null) return <p className="ma-muted">טוען...</p>;

  return (
    <>
      {error && <p className="ma-error">{error}</p>}

      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          run(() => api.addSectionMember(sectionId, Number(pickedUserId), role));
        }}
        style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBlockEnd: 14 }}
      >
        <select
          className="ma-select"
          style={{ flex: 1, minWidth: 180 }}
          required
          value={pickedUserId}
          onChange={(e) => setPickedUserId(e.target.value)}
          disabled={candidates.length === 0}
        >
          <option value="" disabled>
            {candidates.length === 0 ? "אין משתמשים להוספה" : "בחירת משתמש"}
          </option>
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.username}
            </option>
          ))}
        </select>
        <select className="ma-select" value={role} onChange={(e) => setRole(e.target.value as SectionRole)}>
          <option value="Viewer">{ROLE_LABELS.Viewer}</option>
          {/* Only an admin may deputise someone with their own level of access. */}
          {canAppointManager && <option value="Manager">{ROLE_LABELS.Manager}</option>}
        </select>
        <button type="submit" className="ma-btn" disabled={!pickedUserId}>
          הוספה
        </button>
      </form>

      {members.length === 0 && <p className="ma-muted">אין עדיין משתמשים עם הרשאה למדור זה.</p>}
      {members.map((member) => (
        <div
          key={member.userId}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 0",
            borderBlockStart: "1px solid var(--color-neutral-200)",
            flexWrap: "wrap",
          }}
        >
          <span className="ma-avatar" style={{ width: 30, height: 30, fontSize: 13 }}>
            {initial(member.username)}
          </span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600 }}>{member.username}</span>
          {canAppointManager ? (
            <select
              className="ma-select"
              value={member.role}
              onChange={(e) =>
                run(() => api.setSectionMemberRole(sectionId, member.userId, e.target.value as SectionRole))
              }
            >
              <option value="Viewer">{ROLE_LABELS.Viewer}</option>
              <option value="Manager">{ROLE_LABELS.Manager}</option>
            </select>
          ) : (
            <span className="ma-pill" style={{ background: "var(--color-neutral-200)", color: "var(--color-neutral-800)" }}>
              {ROLE_LABELS[member.role]}
            </span>
          )}
          <button
            className="ma-link danger"
            onClick={() => run(() => api.removeSectionMember(sectionId, member.userId))}
          >
            הסרה
          </button>
        </div>
      ))}
    </>
  );
}

// --- users ------------------------------------------------------------------

function UsersCard({
  onUsersChanged,
  membershipsVersion,
}: {
  onUsersChanged: () => void;
  membershipsVersion: number;
}) {
  const me = useUser();
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    try {
      setUsers(await api.listUsers());
    } catch (err) {
      setError((err as Error).message);
      setUsers([]);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [membershipsVersion]);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    setNotice(null);
    try {
      await action();
      await load();
      onUsersChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function resetPassword(target: ManagedUser) {
    // window.prompt rather than a modal: this is a rare admin action, and the app has no modal
    // vocabulary to borrow from — inventing one here would be the only place it exists.
    const next = window.prompt(`סיסמה חדשה עבור ${target.username} (לפחות ${MIN_PASSWORD_LENGTH} תווים)`);
    if (next === null) return;
    await run(async () => {
      await api.resetUserPassword(target.id, next);
      setNotice(`הסיסמה של ${target.username} אופסה.`);
    });
  }

  if (users === null) return <p className="ma-muted">טוען...</p>;

  return (
    <div className="ma-card" style={{ padding: "22px 24px" }}>
      <h3 style={{ fontSize: 15, margin: "0 0 14px" }}>משתמשים</h3>
      {error && <p className="ma-error">{error}</p>}
      {notice && <p className="ma-muted">{notice}</p>}

      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          run(async () => {
            await api.createUser(username, password, isAdmin);
            setUsername("");
            setPassword("");
            setIsAdmin(false);
          });
        }}
        style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBlockEnd: 14 }}
      >
        <input
          className="ma-input"
          style={{ flex: 1, minWidth: 150 }}
          placeholder="שם משתמש"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <input
          className="ma-input"
          style={{ flex: 1, minWidth: 150 }}
          type="password"
          autoComplete="new-password"
          placeholder={`סיסמה (${MIN_PASSWORD_LENGTH}+ תווים)`}
          required
          minLength={MIN_PASSWORD_LENGTH}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
          <input
            type="checkbox"
            className="ma-check"
            checked={isAdmin}
            onChange={(e) => setIsAdmin(e.target.checked)}
          />
          מנהל מערכת
        </label>
        <button type="submit" className="ma-btn">
          הוספה
        </button>
      </form>

      {users.map((u) => (
        <div
          key={u.id}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 0",
            borderBlockStart: "1px solid var(--color-neutral-200)",
            flexWrap: "wrap",
          }}
        >
          <span className="ma-avatar" style={{ width: 30, height: 30, fontSize: 13 }}>
            {initial(u.username)}
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ fontSize: 14 }}>{u.username}</strong>
            <span style={{ display: "block", fontSize: 12, color: "var(--color-neutral-600)" }}>
              {u.memberships.length === 0
                ? u.isAdmin
                  ? "גישה לכל המדורים"
                  : "ללא הרשאות"
                : u.memberships.map((m) => `${m.section.name} · ${ROLE_LABELS[m.role]}`).join(" | ")}
            </span>
          </span>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              className="ma-check"
              checked={u.isAdmin}
              onChange={() => run(() => api.setUserAdmin(u.id, !u.isAdmin))}
            />
            מנהל מערכת
          </label>
          <button className="ma-link" onClick={() => resetPassword(u)}>
            איפוס סיסמה
          </button>
          {/* Deleting the account you are signed in as would end your own session with no way
              back in, so the server refuses it — don't offer it either. */}
          {u.id !== me.id && (
            <button className="ma-link danger" onClick={() => run(() => api.deleteUser(u.id))}>
              מחיקה
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// --- danger zone ------------------------------------------------------------

function DangerZoneCard({ onChange }: { onChange: () => void }) {
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(false);
    try {
      await api.resetData(confirm);
      setConfirm("");
      setDone(true);
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="ma-card"
      style={{ padding: "22px 24px", borderColor: "var(--color-accent-700)" }}
    >
      <h3 style={{ fontSize: 15, margin: "0 0 6px", color: "var(--color-accent-800)" }}>אזור מסוכן</h3>
      <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--color-neutral-600)" }}>
        איפוס נתוני העבודה מוחק את כל הפרויקטים, הצירים, הלו״זים, המערכות והצוותים. משתמשים,
        מדורים והרשאות נשמרים. הפעולה אינה הפיכה.
      </p>

      {error && <p className="ma-error">{error}</p>}
      {done && <p className="ma-muted">נתוני העבודה אופסו.</p>}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input
          className="ma-input"
          style={{ flex: 1, minWidth: 200 }}
          placeholder={`הקלד "${RESET_CONFIRMATION}" לאישור`}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <button type="submit" className="ma-btn" disabled={confirm !== RESET_CONFIRMATION}>
          איפוס נתוני העבודה
        </button>
      </div>
    </form>
  );
}
