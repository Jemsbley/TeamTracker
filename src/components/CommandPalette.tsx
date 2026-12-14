import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../authStore';
import { useSettings } from '../settingsStore';
import { useStore } from '../store';
import { buildSearchItems, flattenGroups, searchItems, type SearchItem } from '../utils/search';

type Props = {
  onClose: () => void;
  /** Shared filters to carry onto analytics pages, as the top bar does. */
  analyticsSearch?: string;
};

/**
 * The quick switcher (Ctrl/Cmd+K, or the header's search button): one box
 * that jumps to a page, player, series, opponent, scouting report or saved
 * view. Mount it only while open.
 */
export default function CommandPalette({ onClose, analyticsSearch = '' }: Props) {
  const navigate = useNavigate();
  const rosters = useStore((s) => s.rosters);
  const players = useStore((s) => s.players);
  const series = useStore((s) => s.series);
  const scoutingReports = useStore((s) => s.scoutingReports);
  const savedViews = useSettings().savedViews;
  const isAdmin = useAuth((s) => s.user?.accountType === 'admin');

  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (i: number) => `${baseId}-opt-${i}`;

  const items = useMemo(
    () =>
      buildSearchItems(
        { rosters, players, series, scoutingReports, savedViews },
        { isAdmin, analyticsSearch }
      ),
    [rosters, players, series, scoutingReports, savedViews, isAdmin, analyticsSearch]
  );
  const groups = useMemo(() => searchItems(items, query), [items, query]);
  const flat = useMemo(() => flattenGroups(groups), [groups]);
  const activeIndex = flat.length === 0 ? -1 : Math.min(active, flat.length - 1);

  // Focus the box on open; give focus back to whatever had it on close.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  useEffect(() => {
    if (activeIndex < 0) return;
    listRef.current
      ?.querySelector(`[id="${optionId(activeIndex)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  const go = (item: SearchItem) => {
    onClose();
    navigate(item.to);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault();
        if (flat.length === 0) return;
        const step = e.key === 'ArrowDown' ? 1 : -1;
        setActive((activeIndex + step + flat.length) % flat.length);
        return;
      }
      case 'Home':
      case 'End':
        if (flat.length === 0 || !e.ctrlKey) return;
        e.preventDefault();
        setActive(e.key === 'Home' ? 0 : flat.length - 1);
        return;
      case 'Enter':
        e.preventDefault();
        if (activeIndex >= 0) go(flat[activeIndex]);
        return;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      case 'Tab':
        // The box is the only stop: keep focus inside the dialog.
        e.preventDefault();
        inputRef.current?.focus();
        return;
    }
  };

  let index = -1;
  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-start justify-center bg-black/60 p-3 pt-[10vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick search"
        onKeyDown={onKeyDown}
        className="w-full max-w-lg overflow-hidden rounded-lg border border-white/10 bg-valorant-panel shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-white/10 px-3">
          <SearchGlyph className="h-4 w-4 shrink-0 text-valorant-muted" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
            aria-label="Search pages, players, series, opponents and reports"
            placeholder="Search pages, players, series, opponents…"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            className="min-w-0 flex-1 bg-transparent py-3 text-sm text-valorant-accent placeholder-valorant-muted outline-none"
          />
          <kbd className="hidden sm:inline rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-valorant-muted">
            Esc
          </kbd>
        </div>
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label="Results"
          className="max-h-[60vh] overflow-y-auto p-1"
        >
          {groups.map((g) => (
            <div key={g.kind} role="group" aria-labelledby={`${baseId}-${g.kind}`}>
              <div
                id={`${baseId}-${g.kind}`}
                className="px-2 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-valorant-muted"
              >
                {g.label}
              </div>
              {g.items.map((item) => {
                index++;
                const i = index;
                const selected = i === activeIndex;
                return (
                  <div
                    key={item.id}
                    id={optionId(i)}
                    role="option"
                    aria-selected={selected}
                    // Keep focus in the box when clicking a result.
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseMove={() => !selected && setActive(i)}
                    onClick={() => go(item)}
                    className={`flex cursor-pointer items-center gap-3 rounded px-2 py-1.5 text-sm ${
                      selected ? 'bg-valorant-panel2 text-white' : 'text-valorant-accent'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.detail && (
                      <span className="shrink-0 truncate max-w-[45%] text-xs text-valorant-muted">
                        {item.detail}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        {flat.length === 0 && (
          <p className="px-3 pb-5 pt-3 text-center text-sm text-valorant-muted">
            Nothing matches “{query.trim()}”.
          </p>
        )}
      </div>
    </div>,
    document.body
  );
}

export function SearchGlyph({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="M13 13l4 4" strokeLinecap="round" />
    </svg>
  );
}
