import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { promptDialog } from '../dialogStore';
import { updateSettings, useSettings, useSettingsStore } from '../settingsStore';
import { toast } from '../toastStore';
import type { SavedView } from '../types';
import { pageLabel } from '../utils/search';
import { MAX_SAVED_VIEWS, MAX_VIEW_SEARCH_LENGTH } from '../utils/settings';
import { uid } from '../utils/uid';
import { useDismiss } from './useDismiss';

/** Longest name a saved view can have. */
export const MAX_VIEW_NAME = 40;

export function validateViewName(value: string): string | null {
  const name = value.trim();
  if (!name) return 'Give the view a name.';
  if (name.length > MAX_VIEW_NAME) return `Keep it to ${MAX_VIEW_NAME} characters or fewer.`;
  return null;
}

const savedViews = () => useSettingsStore.getState().settings.savedViews;

/**
 * The header's "Views" menu on analytics pages: save the current page and
 * its filters under a name, reopen a saved one, or delete one (with Undo).
 * Views are per account and listed on every analytics page.
 */
export default function SavedViewsMenu({ buttonClassName = '' }: { buttonClassName?: string }) {
  const views = useSettings().savedViews;
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useDismiss(rootRef, open, setOpen);

  // Filters are shallow URL updates the router doesn't hear about, so read
  // the live query string when the browser is on the same page.
  const currentSearch = () =>
    window.location.pathname === location.pathname ? window.location.search : location.search;
  const here = location.pathname + currentSearch();

  // Opening moves focus into the menu, onto its first item.
  useEffect(() => {
    if (open) saveRef.current?.focus();
  }, [open]);

  const toggle = () => setOpen(!open);

  const save = async () => {
    setOpen(false);
    if (savedViews().length >= MAX_SAVED_VIEWS) {
      toast({
        message: `You can keep up to ${MAX_SAVED_VIEWS} saved views. Delete one to save this.`,
      });
      return;
    }
    const path = location.pathname;
    const search = currentSearch();
    if (search.length > MAX_VIEW_SEARCH_LENGTH) {
      toast({
        message: 'This view has too many filters to save. Clear a few, or share it with Copy link instead.',
      });
      return;
    }
    const name = await promptDialog({
      title: 'Save current view',
      message: `Saves this ${pageLabel(path)} page with its filters. Reopen it from Views on any stats page.`,
      label: 'Name',
      placeholder: 'e.g. Varsity, last 30 days',
      confirmLabel: 'Save',
      validate: validateViewName,
    });
    triggerRef.current?.focus();
    if (name === null) return;
    const current = savedViews();
    if (current.length >= MAX_SAVED_VIEWS) return;
    const view: SavedView = { id: uid(), name: name.trim(), path, search };
    updateSettings({ savedViews: [...current, view] });
    toast({ kind: 'success', message: `Saved view “${view.name}”` });
  };

  const openView = (v: SavedView) => {
    setOpen(false);
    navigate({ pathname: v.path, search: v.search });
  };

  const remove = (v: SavedView) => {
    const before = savedViews();
    const index = before.findIndex((x) => x.id === v.id);
    if (index < 0) return;
    updateSettings({ savedViews: before.filter((x) => x.id !== v.id) });
    saveRef.current?.focus();
    toast({
      message: `Deleted view “${v.name}”`,
      action: {
        label: 'Undo',
        onClick: () => {
          const now = savedViews();
          if (now.some((x) => x.id === v.id)) return;
          const next = [...now];
          next.splice(Math.min(index, next.length), 0, v);
          updateSettings({ savedViews: next });
        },
      },
    });
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) triggerRef.current?.focus();
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label="Saved views"
        title="Saved views"
        className={buttonClassName}
      >
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path d="M5.5 3h9a1 1 0 0 1 1 1v13l-5.5-3.5L4.5 17V4a1 1 0 0 1 1-1z" strokeLinejoin="round" />
        </svg>
        <span className="hidden lg:inline">Views</span>
      </button>
      {open && (
        <div
          id={menuId}
          className="absolute right-0 top-full mt-2 z-30 w-64 max-w-[calc(100vw-1.5rem)] rounded-lg border border-white/10 bg-valorant-panel p-1 shadow-xl text-sm"
        >
          <button
            ref={saveRef}
            type="button"
            onClick={save}
            className="w-full rounded px-2 py-1.5 text-left font-semibold text-valorant-accent hover:bg-valorant-panel2 focus:bg-valorant-panel2 focus:outline-none"
          >
            Save current view…
          </button>
          <div className="my-1 border-t border-white/10" />
          {views.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-valorant-muted">
              No saved views yet. Set up filters, then save them here.
            </p>
          ) : (
            <ul aria-label="Saved views" className="max-h-72 overflow-y-auto">
              {views.map((v) => {
                const current = v.path + v.search === here;
                return (
                  <li key={v.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openView(v)}
                      aria-current={current ? 'true' : undefined}
                      className="flex-1 min-w-0 rounded px-2 py-1.5 text-left hover:bg-valorant-panel2 focus:bg-valorant-panel2 focus:outline-none"
                    >
                      <span className={`block truncate ${current ? 'text-valorant-red font-semibold' : 'text-valorant-accent'}`}>
                        {v.name}
                      </span>
                      <span className="block text-[11px] text-valorant-muted">{pageLabel(v.path)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(v)}
                      aria-label={`Delete view ${v.name}`}
                      title="Delete view"
                      className="shrink-0 rounded px-2 py-1.5 text-valorant-muted hover:bg-white/5 hover:text-white focus:bg-white/5 focus:outline-none"
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
