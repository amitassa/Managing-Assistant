// The system›project›axis breadcrumb the handoff requires on every meeting row anywhere in
// the UI (an explicit client requirement — see design_handoff_group_management/README.md).
// Reused by the invite table and system-detail's pending list.
interface Props {
  systemName: string;
  projectName: string;
  epicName: string;
}

export function ContextChip({ systemName, projectName, epicName }: Props) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
      <span style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: "0.02em", color: "var(--color-neutral-600)" }}>
        {systemName}
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ fontSize: 13.5, color: "var(--color-neutral-700)" }}>{projectName}</span>
        <span style={{ color: "var(--color-neutral-400)" }}>›</span>
        <span className="ma-chip" style={{ color: "var(--color-neutral-800)", fontWeight: 600 }}>
          ציר · {epicName}
        </span>
      </div>
    </div>
  );
}
