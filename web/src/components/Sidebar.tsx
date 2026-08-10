import { roleLabel } from "../lib/derived";
import { useUser } from "../user";
import type { Screen } from "../App";

interface NavItem {
  id: Screen;
  label: string;
  badge?: number;
  warn?: boolean;
}

interface Props {
  screen: Screen;
  onNavigate: (screen: Screen) => void;
  projectsCount: number;
  pendingCount: number;
  systemsCount: number;
  teamsCount: number;
  dark: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
}

export function Sidebar({
  screen,
  onNavigate,
  projectsCount,
  pendingCount,
  systemsCount,
  teamsCount,
  dark,
  onToggleTheme,
  onLogout,
}: Props) {
  const user = useUser();

  // A section manager gets the same entry as an admin — the screen itself shows them only the
  // permissions block for their own sections. A viewer manages nothing and doesn't see it.
  const canManage = user.isAdmin || user.sections.some((s) => s.role === "Manager");

  const items: NavItem[] = [
    { id: "dashboard", label: "צריכת זמן" },
    { id: "projects", label: "פרויקטים", badge: projectsCount },
    { id: "invite", label: "לזימון", badge: pendingCount, warn: pendingCount > 0 },
    { id: "systems", label: "מערכות", badge: systemsCount },
    { id: "teams", label: "צוותים", badge: teamsCount },
    ...(canManage ? [{ id: "admin" as const, label: "ניהול" }] : []),
  ];

  return (
    <aside
      style={{
        width: 250,
        flex: "none",
        background: "var(--ma-side)",
        color: "var(--ma-side-fg)",
        display: "flex",
        flexDirection: "column",
        position: "sticky",
        top: 0,
        height: "100vh",
        padding: "22px 14px",
      }}
    >
      <div style={{ padding: "10px 12px 22px" }}>
        <div style={{ font: "600 20px/1.2 var(--font-heading)", color: "#fff", letterSpacing: "-0.03em" }}>
          עוזר הניהול
        </div>
        <div style={{ fontSize: 12.5, color: "var(--ma-side-muted)", marginTop: 2 }}>ניהול מדורים</div>
      </div>

      <nav style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {items.map((item) => {
          const active = item.id === screen;
          return (
            <button key={item.id} className="ma-nav" aria-current={active} onClick={() => onNavigate(item.id)}>
              <span style={{ flex: 1 }}>{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className="ma-num"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    padding: "2px 9px",
                    borderRadius: 999,
                    background: active
                      ? "var(--color-neutral-200)"
                      : item.warn
                        ? "var(--color-accent-700)"
                        : "rgba(255,255,255,.12)",
                    color: active ? "var(--color-neutral-800)" : "#fff",
                  }}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
        <button className="ma-toggle" aria-pressed={dark} onClick={onToggleTheme}>
          <span>{dark ? "מצב כהה" : "מצב בהיר"}</span>
          <span className="ma-switch">
            <span />
          </span>
        </button>
        <div
          style={{
            padding: "14px 12px",
            borderRadius: 16,
            background: "var(--ma-side-card)",
          }}
        >
          {/* The user card is the button into "החשבון שלי" — it is already the one place the
              signed-in identity is shown, so it needs no separate nav entry. */}
          <button
            onClick={() => onNavigate("account")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 11,
              width: "100%",
              background: "none",
              border: "none",
              padding: 0,
              cursor: "pointer",
              textAlign: "inherit",
              font: "inherit",
            }}
          >
            <span className="ma-avatar" style={{ background: "rgba(255,255,255,.16)", color: "#fff" }}>
              {user.username.trim().charAt(0)}
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, color: "#fff", fontSize: 14 }}>{user.username}</div>
              <div style={{ fontSize: 12, color: "var(--ma-side-muted)" }}>{roleLabel(user)}</div>
            </div>
          </button>
          <button
            className="ma-link"
            onClick={onLogout}
            style={{
              marginBlockStart: 10,
              color: "var(--ma-side-muted)",
              fontSize: 12.5,
              padding: 0,
            }}
          >
            התנתקות
          </button>
        </div>
      </div>
    </aside>
  );
}
