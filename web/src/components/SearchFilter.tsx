import { useEffect, useRef, useState } from "react";

export interface FilterableItem {
  id: number;
  name: string;
}

// Generic over anything with an id and a name — sections in ProjectsScreen/SystemsScreen/
// TeamsScreen, and systems as a second filter within ProjectsScreen. The search box only
// exists once the user asks for it via the toggle button, so a screen nobody wants to filter
// stays uncluttered.
export function useSearchFilter<T extends FilterableItem>(items: T[]) {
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

  function matches(id: number): boolean {
    if (!open || !query.trim()) return true;
    const name = items.find((i) => i.id === id)?.name ?? "";
    return name.includes(query.trim());
  }

  return { open, query, setQuery, toggle, matches };
}

interface Props<T extends FilterableItem> {
  items: T[];
  label: string;
  placeholder: string;
  open: boolean;
  query: string;
  onToggle: () => void;
  onQueryChange: (value: string) => void;
}

export function SearchFilter<T extends FilterableItem>({
  items,
  label,
  placeholder,
  open,
  query,
  onToggle,
  onQueryChange,
}: Props<T>) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);

  // A plain positioned div rather than a native <input list>/<datalist> — the browser renders
  // that dropdown as its own native UI, detached from the input's actual position inside this
  // app's layout. Positioning it ourselves guarantees it stays pinned directly under the field.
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

  // A filter over one item (or zero) has nothing to narrow.
  if (items.length <= 1) return null;

  const trimmed = query.trim();
  const suggestions = trimmed ? items.filter((i) => i.name.includes(trimmed)) : items;

  return (
    <>
      <button className="ma-seg" aria-pressed={open} onClick={onToggle}>
        {label}
      </button>
      {open && (
        <div ref={wrapRef} style={{ position: "relative" }}>
          <input
            className="ma-input"
            style={{ width: 200, paddingInlineEnd: query ? 28 : undefined }}
            placeholder={placeholder}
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
              useSearchFilter.matches) — this list is suggestions to speed that up, not a gate
              that requires an exact pick. */}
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
              {suggestions.map((item) => (
                <button
                  key={item.id}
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
                    onQueryChange(item.name);
                    setSuggestionsOpen(false);
                  }}
                >
                  {item.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
