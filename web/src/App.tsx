import { useEffect, useLayoutEffect, useState } from "react";
import { api } from "./api";
import type { ProjectDetail, System, Team } from "./api";
import { pendingItems, RANGES, type RangeId } from "./lib/derived";
import { Sidebar } from "./components/Sidebar";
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
  | "detail";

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Used for the initial fetch and as the onChange callback every screen calls after a
  // mutation — never toggles `loading`, so a refresh after e.g. toggling a checkbox updates
  // data in place instead of unmounting the screen back to "טוען...".
  function refresh() {
    return Promise.all([api.listProjectsFull(), api.listSystems(), api.listTeams()])
      .then(([p, s, t]) => {
        setProjects(p);
        setSystems(s);
        setTeams(t);
        setError(null);
      })
      .catch((err) => setError((err as Error).message));
  }

  useEffect(() => {
    setLoading(true);
    refresh().finally(() => setLoading(false));
  }, []);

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

  if (loading) {
    return (
      <p className="ma-muted" style={{ padding: 40 }}>
        טוען...
      </p>
    );
  }

  // "פרויקטים" stays highlighted on project detail; "מערכות"/"צוותים" stay highlighted on
  // their respective detail screens.
  const navScreen: Screen =
    screen === "detail" ? "projects" : screen === "system" ? "systems" : screen === "team" ? "teams" : screen;

  return (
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
          <ProjectsScreen projects={projects} systems={systems} onOpenProject={openProject} onChange={refresh} />
        )}
        {screen === "invite" && <InviteScreen projects={projects} onChange={refresh} />}
        {screen === "systems" && (
          <SystemsScreen projects={projects} systems={systems} onOpenSystem={openSystem} onChange={refresh} />
        )}
        {screen === "system" && systemId !== null && (
          <SystemDetailScreen
            systemId={systemId}
            projects={projects}
            systems={systems}
            weeks={weeks}
            collapsed={collapsed}
            onToggleEpic={toggleEpicCollapsed}
            onOpenProject={openProject}
            onBack={() => setScreen("systems")}
            onChange={refresh}
          />
        )}
        {screen === "teams" && (
          <TeamsScreen projects={projects} teams={teams} onOpenTeam={openTeam} onChange={refresh} />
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
      </main>
    </div>
  );
}

export default App;
