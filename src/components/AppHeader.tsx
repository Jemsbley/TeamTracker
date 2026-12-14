import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import generatorLogo from '../assets/icons/generator.png';
import { useAuth } from '../authStore';
import { useStore } from '../store';
import ChangelogModal from './ChangelogModal';
import CommandPalette, { SearchGlyph } from './CommandPalette';
import SavedViewsMenu from './SavedViewsMenu';
import { useDialogStore, promptDialog } from '../dialogStore';
import { toast } from '../toastStore';
import { useKeepActiveInView } from './useKeepActiveInView';
import { CHANGELOG } from '../utils/changelog';
import { useSettings } from '../settingsStore';
import { defaultRangeStart } from '../utils/settings';
import { parseAsString, useQueryStates } from 'nuqs';
import {
  SHARED_FILTER_KEYS,
  isAnalyticsPath,
  sharedFiltersQuery,
  type SharedFilterKey,
} from '../utils/sharedFilters';

const CURRENT_VERSION = CHANGELOG[0].version;

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

// The shared filters from the last analytics page visited, so a detour
// through Series or Roster doesn't drop them. In memory only: a fresh tab
// starts clean.
let lastSharedFilters = '';

// The default-date-range setting fills in the date filter on the first
// analytics page of a session that has none. Keyed by the setting's value,
// so changing it in settings applies the new range once more.
let defaultRangeAppliedFor: string | null = null;

// Raw strings, so each value is carried exactly as the page wrote it.
const SHARED_PARSERS = Object.fromEntries(
  SHARED_FILTER_KEYS.map((k) => [k, parseAsString])
) as Record<SharedFilterKey, typeof parseAsString>;

/** The header's icon buttons (search, saved views, copy link). */
const toolButton =
  'shrink-0 inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-md px-1.5 text-sm font-semibold text-valorant-accent hover:bg-valorant-panel2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-valorant-red/50';

/** Copy the page's URL, which holds every filter, tab and toggle. */
async function copyLink() {
  const href = window.location.href;
  try {
    if (!navigator.clipboard?.writeText) throw new Error('No clipboard');
    await navigator.clipboard.writeText(href);
    toast({ kind: 'success', message: 'Link copied' });
  } catch {
    // No clipboard access (old browser, insecure origin, denied): show the
    // link selected, ready for Ctrl+C.
    await promptDialog({
      title: 'Copy link',
      message: "Your browser didn't allow copying. The link is selected below: copy it with Ctrl+C (⌘C on Mac).",
      label: 'Link to this view',
      defaultValue: href,
      confirmLabel: 'Done',
    });
  }
}

const linkBase =
  'shrink-0 whitespace-nowrap px-3 py-1.5 rounded-md text-sm font-semibold transition-colors';

function nav({ isActive }: { isActive: boolean }) {
  return `${linkBase} ${
    isActive
      ? 'bg-valorant-red text-valorant-onflair'
      : 'text-valorant-accent hover:bg-valorant-panel2'
  }`;
}

/**
 * The app's top nav bar, shared by Layout and by AuthGuard's loading skeleton
 * so the header appears instantly instead of popping in once data hydrates.
 */
export default function AppHeader() {
  const user = useAuth((s) => s.user);
  const isGuest = useAuth((s) => s.status === 'guest');
  const logout = useAuth((s) => s.logout);
  const clearLocal = useStore((s) => s.clearLocal);
  const pending = useStore((s) => s.pending);
  const adminViewing = useStore((s) => s.adminViewing);
  const exitAdminView = useStore((s) => s.exitAdminView);
  const navigate = useNavigate();
  const [showChangelog, setShowChangelog] = useState(false);
  const [showSearch, setShowSearch] = useState(false);

  // Ctrl+K / Cmd+K toggles the quick switcher from anywhere (unless an
  // in-app dialog is up).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== 'k') return;
      if (useDialogStore.getState().queue.length > 0) return;
      e.preventDefault();
      setShowSearch((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const location = useLocation();
  // Read through nuqs, not the router: filter changes are shallow URL
  // updates that react-router's location never hears about.
  const [shared, setShared] = useQueryStates(SHARED_PARSERS);
  if (isAnalyticsPath(location.pathname)) {
    lastSharedFilters = sharedFiltersQuery(shared);
  }
  const carry = (pathname: string) => ({ pathname, search: lastSharedFilters });

  const settings = useSettings();
  const signedIn = useAuth((s) => s.status === 'authenticated');
  useEffect(() => {
    if (!signedIn || !isAnalyticsPath(location.pathname)) return;
    const key = `${settings.defaultDateRange}:${settings.defaultSince ?? ''}`;
    if (defaultRangeAppliedFor === key) return;
    defaultRangeAppliedFor = key;
    if (shared.start || shared.end) return;
    const start = defaultRangeStart(settings);
    if (start) void setShared({ start }, { history: 'replace' });
  }, [signedIn, location.pathname, settings, shared.start, shared.end, setShared]);

  // On narrow screens the nav is a horizontally scrolling strip: keep the
  // active page's link in view after every navigation. Scrolls the strip
  // only, never the page.
  const navRef = useRef<HTMLElement>(null);
  useKeepActiveInView(navRef, '[aria-current="page"]', location.pathname);

  // Fade whichever edge of the strip has more links past it, so it reads as
  // scrollable. Recomputed on scroll and resize.
  useEffect(() => {
    const strip = navRef.current;
    if (!strip) return;
    const update = () => {
      const max = strip.scrollWidth - strip.clientWidth;
      strip.dataset.fadeStart = String(strip.scrollLeft > 4);
      strip.dataset.fadeEnd = String(max - strip.scrollLeft > 4);
    };
    update();
    strip.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(strip);
    return () => {
      strip.removeEventListener('scroll', update);
      ro.disconnect();
    };
  }, []);

  const onLogout = () => {
    logout();
    clearLocal();
    navigate('/login', { replace: true });
  };

  return (
    <header className="border-b border-white/5 bg-valorant-panel/60 backdrop-blur sticky top-0 z-10">
      {/* Phones and tablets: brand + account on one row, the nav as a
          full-width scrolling strip beneath. lg+: the original single row
          with the nav centered. */}
      <div className="px-3 pt-2 lg:py-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <div className="order-1 flex items-center gap-2 justify-self-start min-w-0">
          <img
            src={generatorLogo}
            alt="Generator's University Team Tracking System"
            className="h-8 w-8 object-contain shrink-0"
          />
          <div className="relative group">
            <h1 className="font-semibold tracking-wide truncate cursor-default">
              G.U.T.T.S.
            </h1>
            <div className="pointer-events-none absolute left-0 top-full mt-2 z-20 whitespace-nowrap rounded-md border border-white/10 bg-valorant-panel px-2.5 py-1.5 text-xs text-white shadow-lg opacity-0 scale-95 transition-all duration-100 group-hover:opacity-100 group-hover:scale-100">
              Generator's University Team Tracking System
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowChangelog(true)}
            className="shrink-0 rounded-full border border-purple-500/30 bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-purple-300 hover:text-white hover:border-purple-400/50"
            title="View version history"
          >
            v{CURRENT_VERSION}
          </button>
        </div>
        {/* Phones: forces the nav (and the tool buttons after it) onto
            their own line. */}
        <div aria-hidden="true" className="order-3 basis-full h-0 lg:hidden" />
        <nav
          ref={navRef}
          className="nav-scroll order-4 lg:order-2 -ml-3 pl-3 pb-2 lg:m-0 lg:p-0 flex-1 basis-0 lg:flex-none lg:w-auto min-w-0 flex items-center gap-1 overflow-x-auto justify-self-center"
        >
          <NavLink to={carry('/')} end className={nav}>
            Stats
          </NavLink>
          <NavLink to={carry('/maps')} className={nav}>
            Maps
          </NavLink>
          <NavLink to={carry('/heatmap')} className={nav}>
            Heatmap
          </NavLink>
          <NavLink to={carry('/agents')} className={nav}>
            Agents
          </NavLink>
          <NavLink to={carry('/players')} className={nav}>
            Players
          </NavLink>
          <span
            aria-hidden="true"
            className="shrink-0 self-stretch w-px bg-white/15 mx-1.5 my-1"
          />
          <NavLink to="/series" className={nav}>
            Series
          </NavLink>
          <NavLink to="/scouting" className={nav}>
            Scouting
          </NavLink>
          <NavLink to="/roster" className={nav}>
            Roster
          </NavLink>
          {user?.accountType === 'admin' && (
            <NavLink to="/admin" className={nav}>
              Admin
            </NavLink>
          )}
        </nav>
        {/* lg+: tools then account, right-aligned in the last column.
            Phones: `contents`, so the tools sit at the end of the nav
            strip's line and the account stays beside the brand. */}
        <div className="contents lg:order-3 lg:flex lg:justify-self-end lg:items-center lg:gap-3 lg:min-w-0">
        <div className="order-5 lg:order-none shrink-0 pb-2 lg:pb-0 -mr-1.5 lg:mr-0 flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            aria-label="Search"
            aria-keyshortcuts="Control+K Meta+K"
            title={`Search (${IS_MAC ? '⌘K' : 'Ctrl+K'})`}
            className={toolButton}
          >
            <SearchGlyph className="h-4 w-4" />
            <kbd className="hidden xl:inline rounded border border-white/15 px-1 text-[10px] font-normal text-valorant-muted">
              {IS_MAC ? '⌘K' : 'Ctrl K'}
            </kbd>
          </button>
          {isAnalyticsPath(location.pathname) && <SavedViewsMenu buttonClassName={toolButton} />}
          <button
            type="button"
            onClick={() => void copyLink()}
            aria-label="Copy link"
            title="Copy a link to this view"
            className={toolButton}
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-4 w-4" aria-hidden="true">
              <path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5l-1 1" strokeLinecap="round" />
              <path d="M11.5 8.5a3.5 3.5 0 0 0-5 0L4 11a3.5 3.5 0 0 0 5 5l1-1" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="order-2 lg:order-none ml-auto lg:ml-0 flex items-center gap-3 text-sm min-w-0">
          {pending > 0 && (
            <span className="text-valorant-muted text-xs whitespace-nowrap">Saving…</span>
          )}
          {isGuest ? (
            <button
              onClick={onLogout}
              className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-md text-sm font-semibold bg-valorant-red text-valorant-onflair hover:opacity-90"
            >
              Sign in
            </button>
          ) : (
            user && (
              <>
                <button
                  onClick={() => navigate('/settings')}
                  className="text-valorant-accent hover:bg-valorant-panel2 px-2 py-1 rounded truncate max-w-[140px] sm:max-w-[200px] font-medium"
                  title="Settings"
                >
                  {user.username ?? user.email}
                </button>
                <button
                  onClick={onLogout}
                  className="shrink-0 whitespace-nowrap px-2 py-1 rounded text-xs text-valorant-accent hover:bg-valorant-panel2"
                >
                  Log out
                </button>
              </>
            )
          )}
        </div>
        </div>
      </div>
      {isGuest && (
        <div className="px-3 py-1.5 text-xs bg-sky-900/40 text-sky-200 text-center flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5">
          <span>You're viewing sample data as a guest (read-only).</span>
          <button
            onClick={onLogout}
            className="underline hover:text-white"
          >
            Sign in
          </button>
        </div>
      )}
      {adminViewing && (
        <div className="px-3 py-1.5 text-xs bg-amber-900/40 text-amber-200 text-center flex items-center justify-center gap-3">
          <span>
            Viewing <strong>{adminViewing.label}</strong>'s data (read-only)
          </span>
          <button
            onClick={() => exitAdminView()}
            className="underline hover:text-white"
          >
            Exit
          </button>
        </div>
      )}
      {showChangelog && <ChangelogModal onClose={() => setShowChangelog(false)} />}
      {showSearch && (
        <CommandPalette onClose={() => setShowSearch(false)} analyticsSearch={lastSharedFilters} />
      )}
    </header>
  );
}
