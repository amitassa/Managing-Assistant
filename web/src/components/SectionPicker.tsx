import type { Section } from "../api";

interface Props {
  sections: Section[];
  value: number | null;
  onChange: (sectionId: number) => void;
}

// Renders nothing when there is only one section to choose from — which is the common case for
// a section manager, and asking someone to pick the only option they have is not a choice.
// The caller defaults its state to sections[0] for exactly that reason.
export function SectionPicker({ sections, value, onChange }: Props) {
  if (sections.length <= 1) return null;

  return (
    <select
      className="ma-select"
      required
      value={value ?? ""}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      <option value="" disabled>
        בחירת מדור
      </option>
      {sections.map((section) => (
        <option key={section.id} value={section.id}>
          {section.name}
        </option>
      ))}
    </select>
  );
}
