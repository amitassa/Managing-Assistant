import { useEffect, useState } from "react";
import { api } from "../api";
import type { CapacityReport, ProjectDetail as ProjectDetailData } from "../api";
import { DeadlineSection } from "./DeadlineSection";
import { EntitiesSection } from "./EntitiesSection";
import { EpicsSection } from "./EpicsSection";

interface Props {
  projectId: number;
  onBack: () => void;
}

export function ProjectDetail({ projectId, onBack }: Props) {
  const [project, setProject] = useState<ProjectDetailData | null>(null);
  const [capacity, setCapacity] = useState<CapacityReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Used both for the initial fetch and as the onChange callback children call after a
  // mutation. It never toggles `loading` itself, so a refresh after e.g. toggling a
  // checkbox updates the data in place instead of unmounting the page back to "טוען...".
  function refresh() {
    return Promise.all([api.getProject(projectId), api.getCapacity(projectId)])
      .then(([p, c]) => {
        setProject(p);
        setCapacity(c);
        setError(null);
      })
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    setLoading(true);
    refresh().finally(() => setLoading(false));
  }, [projectId]);

  if (loading) return <p>טוען...</p>;
  if (!project) return <p className="error">{error}</p>;

  const weeklyHoursByEpic = Object.fromEntries(
    (capacity?.epics ?? []).map((e) => [e.epicId, e.weeklyHours])
  );

  return (
    <div>
      <button className="link-button" onClick={onBack}>
        → חזרה לרשימת הפרויקטים
      </button>

      {error && <p className="error">{error}</p>}

      <div className="card">
        <h1>{project.name}</h1>
        <p>
          <strong>מערכת:</strong> {project.system.name}
        </p>
        <p>
          <strong>מטרה:</strong> {project.purpose}
        </p>
        <p>
          <strong>תפוקה:</strong> {project.output}
        </p>
        <p>
          <strong>יעדים מדידים:</strong> {project.measurableKPIs}
        </p>
        <p>
          <strong>מנהל פרויקט:</strong> {project.managerName} | <strong>בכיר אחראי:</strong>{" "}
          {project.seniorSponsorName} | <strong>ראש צוות מוביל:</strong> {project.leadTeamLeaderName}
        </p>
        {project.confluenceUrl && (
          <p>
            <a href={project.confluenceUrl} target="_blank" rel="noreferrer">
              עמוד Confluence
            </a>
          </p>
        )}
      </div>

      <DeadlineSection
        projectId={project.id}
        currentDeadline={project.currentDeadline}
        history={project.deadlineHistory}
        onChange={refresh}
      />

      <EntitiesSection
        projectId={project.id}
        title="מדורים / צוותים מעורבים"
        types={["Team", "Dept"]}
        entities={project.entities}
        emptyLabel="אין עדיין מדורים או צוותים מקושרים לפרויקט זה."
        onChange={refresh}
      />

      <EntitiesSection
        projectId={project.id}
        title="לקוחות"
        types={["Client"]}
        entities={project.entities}
        emptyLabel="אין עדיין לקוחות מקושרים לפרויקט זה."
        onChange={refresh}
      />

      <EpicsSection
        projectId={project.id}
        epics={project.epics}
        weeklyHoursByEpic={weeklyHoursByEpic}
        totalWeeklyHours={capacity?.totalWeeklyHours ?? 0}
        onChange={refresh}
      />
    </div>
  );
}
