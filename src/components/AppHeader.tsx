import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import generatorLogo from '../assets/icons/generator.png';
import { useAuth } from '../authStore';
import { useStore } from '../store';
import ChangelogModal from './ChangelogModal';
import { useKeepActiveInView } from './useKeepActiveInView';
import { CHANGELOG } from '../utils/changelog';
import { parseAsString, useQueryStates } from 'nuqs';
import {
  SHARED_FILTER_KEYS,
  isAnalyticsPath,
  sharedFiltersQuery,
  type SharedFilterKey,
} from '../utils/sharedFilters';

const CURRENT_VERSION = CHANGELOG[0].version;

// The shared filters from the last analytics page visited, so a detour
// through Series or Roster doesn't drop them. In memory only: a fresh tab
// starts clean.
let lastSharedFilters = '';

// Raw strings, so each value is carried exactly as the page wrote it.
const SHARED_PARSERS = Object.fromEntries(
  SHARED_FILTER_KEYS.map((k) => [k, parseAsString])
) as Record<SharedFilterKey, typeof parseAsString>;

const linkBase =
  'shrink-0 whitespace-nowrap px-3 py-1.5 rounded-md text-sm font-semibold transition-colors';

function nav({ isActive }: { isActive: boolean }) {
  return `${linkBase} ${
    isActive
      ? 'bg-valorant-red text-white'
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
  const syncError = useStore((s) => s.syncError);
  const adminViewing = useStore((s) => s.adminViewing);
  const exitAdminView = useStore((s) => s.exitAdminView);
  const navigate = useNavigate();
  const [showChangelog, setShowChangelog] = useState(false);
  const location = useLocation();
  // Read through nuqs, not the router: filter changes are shallow URL
  // updates that react-router's location never hears about.
  const [shared] = useQueryStates(SHARED_PARSERS);
  if (isAnalyticsPath(location.pathname)) {
    lastSharedFilters = sharedFiltersQuery(shared);
  }
  const carry = (pathname: string) => ({ pathname, search: lastSharedFilters });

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
      <div className="px-3 pt-2 lg:py-2 flex flex-wrap items-center gap-x-3 gap-y-1 lg:grid lg:grid-cols-[1fr_auto_1fr]">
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
        <nav
          ref={navRef}
          className="nav-scroll order-3 lg:order-2 -mx-3 px-3 pb-2 lg:m-0 lg:p-0 w-[calc(100%+1.5rem)] lg:w-auto min-w-0 flex items-center gap-1 overflow-x-auto justify-self-center"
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
        <div className="order-2 lg:order-3 ml-auto lg:ml-0 justify-self-end flex items-center gap-3 text-sm min-w-0">
          {pending > 0 && (
            <span className="text-valorant-muted text-xs whitespace-nowrap">Saving…</span>
          )}
          {isGuest ? (
            <button
              onClick={onLogout}
              className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-md text-sm font-semibold bg-valorant-red text-white hover:opacity-90"
            >
              Sign in
            </button>
          ) : (
            user && (
              <>
                <button
                  onClick={() => navigate('/settings')}
                  className="text-valorant-accent hover:bg-valorant-panel2 px-2 py-1 rounded truncate max-w-[140px] sm:max-w-[200px] font-medium"
                  title="Account settings"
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
      {syncError && (
        <div className="px-3 py-1 text-xs bg-red-900/40 text-red-200 text-center">
          Sync error: {syncError}
        </div>
      )}
      {showChangelog && <ChangelogModal onClose={() => setShowChangelog(false)} />}
    </header>
  );
}
