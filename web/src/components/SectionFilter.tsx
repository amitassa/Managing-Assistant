import { useEffect, useRef, useState } from "react";
import type { Section } from "../api";

// Shared behind the toggle button in ProjectsScreen/SystemsScreen/TeamsScreen: the search box
// only exists once the user asks for it, so a screen nobody wants to filter stays uncluttered.
export function useSectionFilter(sections: Section[]) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  function toggle() {
    if (open) {
      // Closing clears the query too — reopening the filter should start fresh, not silently
      // keep narrowing the list with search text nobody can see anymore.
      setOpen(false);
      setQuery("");
    } else {
      setOpen(true);
    }
  }

  function matches(sectionId: number): boolean {
    if (!open || !query.trim()) return true;
    const name = sections.find((s) => s.id === sectionId)?.name ?? "";
    return name.includes(query.trim());
  }

  return { open, query, setQuery, toggle, matches };
}

interface Props {
  sections: Section[];
  open: boolean;
  query: string;
  onToggle: () => void;
  onQueryChange: (value: string) => void;
}

export function SectionFilter({ sections, open, query, onToggle, onQueryChange }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);

  // A plain positioned div rather than a native <input list>/<datalist> — the browser renders
  // that dropdown as its own native UI, detached from the input's actual position inside this
  // app's layout, which is the bug this replaces. Positioning it ourselves guarantees it stays
  // pinned directly under the field.
  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setSuggestionsOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  // A filter over one section (or zero) has nothing to narrow.
  if (sections.length <= 1) return null;

  const trimmed = query.trim();
  const suggestions = trimmed ? sections.filter((s) => s.name.includes(trimmed)) : sections;

  return (
    <>
      <button className="ma-seg" aria-pressed={open} onClick={onToggle}>
        סינון לפי מדור
      </button>
      {open && (
        <div ref={wrapRef} style={{ position: "relative" }}>
          <input
            className="ma-input"
            style={{ width: 200, paddingInlineEnd: query ? 28 : undefined }}
            placeholder="הקלדת שם מדור..."
            autoFocus
            value={query}
            onFocus={() => setSuggestionsOpen(true)}
            onChange={(e) => {
              onQueryChange(e.target.value);
              setSuggestionsOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setSuggestionsOpen(false);
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              title="ניקוי סינון"
              aria-label="ניקוי סינון"
              style={{
                position: "absolute",
                insetInlineEnd: 8,
                insetBlockStart: "50%",
                transform: "translateY(-50%)",
                border: 0,
                background: "transparent",
                color: "var(--color-neutral-500)",
                cursor: "pointer",
                padding: 0,
                fontSize: 20,
                lineHeight: 1,
              }}
            >
              ×
            </button>
          )}
          {/* The filtering itself is a live substring match on every keystroke (see
              useSectionFilter.matches) — this list is suggestions to speed that up, not a
              gate that requires an exact pick. */}
          {suggestionsOpen && suggestions.length > 0 && (
            <div
              className="ma-card"
              style={{
                position: "absolute",
                insetInlineStart: 0,
                insetBlockStart: "calc(100% + 4px)",
                zIndex: 20,
                width: 200,
                padding: 6,
                maxHeight: 220,
                overflowY: "auto",
              }}
            >
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="ma-row"
                  style={{
                    display: "block",
                    width: "100%",
                    textAlign: "start",
                    padding: "8px 10px",
                    background: "transparent",
                    border: 0,
                    borderRadius: 10,
                    font: "500 13px/1.3 var(--font-body)",
                    color: "var(--color-text)",
                  }}
                  onClick={() => {
                    onQueryChange(s.name);
                    setSuggestionsOpen(false);
                  }}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
