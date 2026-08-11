import { useEffect, useLayoutEffect, useState } from "react";
import { api, UnauthorizedError } from "./api";
import type { CurrentUser, ProjectDetail, Section, System, Team } from "./api";
import { pendingItems, RANGES, type RangeId } from "./lib/derived";
import { UserProvider } from "./user";
import { Sidebar } from "./components/Sidebar";
import { LoginScreen } from "./components/screens/LoginScreen";
import { AccountScreen } from "./components/screens/AccountScreen";
import { AdminScreen } from "./components/screens/AdminScreen";
import { DashboardScreen } from "./components/screens/DashboardScreen";
import { ProjectsScreen } from "./components/screens/ProjectsScreen";
import { InviteScreen } from "./components/screens/InviteScreen";
import { SystemsScreen } from "./components/screens/SystemsScreen";
import { SystemDetailScreen } from "./components/screens/SystemDetailScreen";
import { TeamsScreen } from "./components/screens/TeamsScreen";
import { TeamDetailScreen } from "./components/screens/TeamDetailScreen";
import { ProjectDetailScreen } from "./components/screens/ProjectDetailScreen";

export type Screen =
  | "dashboard"
  | "projects"
  | "invite"
  | "systems"
  | "system"
  | "teams"
  | "team"
  | "detail"
  | "account"
  | "admin";

const THEME_KEY = "ma-theme";

function useTheme() {
  const [dark, setDark] = useState(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved) return saved === "dark";
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  });

  // Runs before paint, so switching themes (and the initial system-preference read) never
  // flashes the other theme first.
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  }, [dark]);

  function toggle() {
    setDark((current) => {
      const next = !current;
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
      return next;
    });
  }

  return { dark, toggle };
}

function App() {
  const { dark, toggle: toggleTheme } = useTheme();

  // null once we know nobody is logged in; `checkingSession` covers the moment before that is
  // known, so a valid cookie never flashes the login screen on reload.
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  const [screen, setScreen] = useState<Screen>("dashboard");
  const [projectId, setProjectId] = useState<number | null>(null);
  const [systemId, setSystemId] = useState<number | null>(null);
  const [teamId, setTeamId] = useState<number | null>(null);
  // Shared with System Detail (whose KPIs read the same range even though only the
  // Dashboard renders the range selector itself), so switching ranges on the dashboard and
  // then drilling into a system keeps showing figures for that same range.
  const [range, setRange] = useState<RangeId>("week");
  const weeks = RANGES.find((r) => r.id === range)?.weeks ?? 1;
  // Keyed by `${projectId}|${epicName}` — shared so an axis collapsed on the project-detail
  // screen stays collapsed when the same axis is later seen from system-detail, and vice versa.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const [projects, setProjects] = useState<ProjectDetail[]>([]);
  const [systems, setSystems] = useState<System[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Used for the initial fetch and as the onChange callback every screen calls after a
  // mutation — never toggles `loading`, so a refresh after e.g. toggling a checkbox updates
  // data in place instead of unmounting the screen back to "טוען...".
  function refresh() {
    return Promise.all([
      api.listProjectsFull(),
      api.listSystems(),
      api.listTeams(),
      api.listSections(),
    ])
      .then(([p, s, t, sec]) => {
        setProjects(p);
        setSystems(s);
        setTeams(t);
        setSections(sec);
        setError(null);
      })
      .catch((err) => {
        // A session that expired mid-use goes back to the login screen rather than showing
        // "נדרשת התחברות" as an inline error on a screen that can no longer load.
        if (err instanceof UnauthorizedError) setUser(null);
        else setError((err as Error).message);
      });
  }

  useEffect(() => {
    api
      .me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setCheckingSession(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    refresh().finally(() => setLoading(false));
  }, [user]);

  async function handleLogout() {
    await api.logout().catch(() => undefined);
    setUser(null);
    setScreen("dashboard");
  }

  function toggleEpicCollapsed(epicProjectId: number, epicName: string) {
    const key = `${epicProjectId}|${epicName}`;
    setCollapsed((c) => ({ ...c, [key]: !c[key] }));
  }

  function openProject(id: number) {
    setProjectId(id);
    setScreen("detail");
  }

  function openSystem(id: number) {
    setSystemId(id);
    setScreen("system");
  }

  function openTeam(id: number) {
    setTeamId(id);
    setScreen("team");
  }

  if (checkingSession || (user && loading)) {
    return (
      <p className="ma-muted" style={{ padding: 40 }}>
        טוען...
      </p>
    );
  }

  if (!user) {
    return <LoginScreen onLoggedIn={setUser} />;
  }

  // "פרויקטים" stays highlighted on project detail; "מערכות"/"צוותים" stay highlighted on
  // their respective detail screens.
  const navScreen: Screen =
    screen === "detail" ? "projects" : screen === "system" ? "systems" : screen === "team" ? "teams" : screen;

  return (
    <UserProvider user={user}>
      <div style={{ minHeight: "100vh", display: "flex" }}>
        <Sidebar
          screen={navScreen}
          onNavigate={setScreen}
          projectsCount={projects.length}
          pendingCount={pendingItems(projects).length}
          systemsCount={systems.length}
          teamsCount={teams.length}
          dark={dark}
          onToggleTheme={toggleTheme}
          onLogout={handleLogout}
        />
        <main style={{ flex: 1, minWidth: 0, padding: "40px 44px 64px" }}>
          {error && <p className="ma-error">{error}</p>}

          {screen === "dashboard" && (
            <DashboardScreen
              projects={projects}
              range={range}
              onRangeChange={setRange}
              onOpenProject={openProject}
              onGoInvite={() => setScreen("invite")}
              onChange={refresh}
            />
          )}
          {screen === "projects" && (
            <ProjectsScreen
              projects={projects}
              systems={systems}
              sections={sections}
              onOpenProject={openProject}
              onChange={refresh}
            />
          )}
          {screen === "invite" && <InviteScreen projects={projects} onChange={refresh} />}
          {screen === "systems" && (
            <SystemsScreen
              projects={projects}
              systems={systems}
              sections={sections}
              onOpenSystem={openSystem}
              onChange={refresh}
            />
          )}
          {screen === "system" && systemId !== null && (
            <SystemDetailScreen
              systemId={systemId}
              projects={projects}
              systems={systems}
              sections={sections}
              weeks={weeks}
              collapsed={collapsed}
              onToggleEpic={toggleEpicCollapsed}
              onOpenProject={openProject}
              onBack={() => setScreen("systems")}
              onChange={refresh}
            />
          )}
          {screen === "teams" && (
            <TeamsScreen
              projects={projects}
              teams={teams}
              sections={sections}
              onOpenTeam={openTeam}
              onChange={refresh}
            />
          )}
          {screen === "team" && teamId !== null && (
            <TeamDetailScreen
              teamId={teamId}
              projects={projects}
              teams={teams}
              systems={systems}
              weeks={weeks}
              collapsed={collapsed}
              onToggleEpic={toggleEpicCollapsed}
              onOpenProject={openProject}
              onBack={() => setScreen("teams")}
              onChange={refresh}
            />
          )}
          {screen === "detail" && projectId !== null && (
            <ProjectDetailScreen
              projectId={projectId}
              projects={projects}
              teams={teams}
              collapsed={collapsed}
              onToggleEpic={toggleEpicCollapsed}
              onBack={() => setScreen("projects")}
              onChange={refresh}
            />
          )}
          {screen === "account" && <AccountScreen />}
          {screen === "admin" && <AdminScreen sections={sections} onChange={refresh} />}
        </main>
      </div>
    </UserProvider>
  );
}

export default App;
