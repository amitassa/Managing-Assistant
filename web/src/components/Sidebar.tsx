import { CURRENT_USER } from "../config";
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
}: Props) {
  const items: NavItem[] = [
    { id: "dashboard", label: "צריכת זמן" },
    { id: "projects", label: "פרויקטים", badge: projectsCount },
    { id: "invite", label: "לזימון", badge: pendingCount, warn: pendingCount > 0 },
    { id: "systems", label: "מערכות", badge: systemsCount },
    { id: "teams", label: "צוותים", badge: teamsCount },
  ];

  const today = new Date().toLocaleDateString("he-IL");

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
        <div style={{ fontSize: 12.5, color: "var(--ma-side-muted)", marginTop: 2 }}>ניהול קבוצה</div>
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
            display: "flex",
            alignItems: "center",
            gap: 11,
            padding: "14px 12px",
            borderRadius: 16,
            background: "var(--ma-side-card)",
          }}
        >
          <span className="ma-avatar" style={{ background: "rgba(255,255,255,.16)", color: "#fff" }}>
            {CURRENT_USER.name.trim().charAt(0)}
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, color: "#fff", fontSize: 14 }}>{CURRENT_USER.name}</div>
            <div style={{ fontSize: 12, color: "var(--ma-side-muted)" }}>
              {CURRENT_USER.role} · {today}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
