import { lazy, Suspense, type ReactNode } from 'react';
import { matchPath, Route, Routes, useLocation } from 'react-router-dom';
import { getToken } from './api/client';
import AuthGuard from './components/AuthGuard';
import Layout from './components/Layout';
import { RouteSkeleton } from './components/skeletons';
import { useStore } from './store';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import OnboardingPage from './pages/OnboardingPage';
import InvitePage from './pages/InvitePage';
import AccountInvitePage from './pages/AccountInvitePage';
import DialogHost from './components/feedback/DialogHost';
import ToastHost from './components/feedback/ToastHost';

/*
 * The signed-out shell (landing, login, onboarding, invites) ships in the main
 * bundle so it paints immediately. Every page behind sign-in is its own chunk,
 * fetched the first time its route renders.
 */
const load = {
  stats: () => import('./pages/StatsPage'),
  maps: () => import('./pages/MapsPage'),
  heatmap: () => import('./pages/HeatmapPage'),
  agents: () => import('./pages/AgentsPage'),
  players: () => import('./pages/PlayersPage'),
  roster: () => import('./pages/RosterPage'),
  settings: () => import('./pages/SettingsPage'),
  admin: () => import('./pages/AdminPage'),
  scouting: () => import('./pages/ScoutingPage'),
  scoutingReport: () => import('./pages/ScoutingReportPage'),
  seriesList: () => import('./pages/SeriesListPage'),
  seriesDetail: () => import('./pages/SeriesDetailPage'),
  gameForm: () => import('./pages/GameFormPage'),
};

const StatsPage = lazy(load.stats);
const MapsPage = lazy(load.maps);
const HeatmapPage = lazy(load.heatmap);
const AgentsPage = lazy(load.agents);
const PlayersPage = lazy(load.players);
const RosterPage = lazy(load.roster);
const SettingsPage = lazy(load.settings);
const AdminPage = lazy(load.admin);
const ScoutingPage = lazy(load.scouting);
const ScoutingReportPage = lazy(load.scoutingReport);
const SeriesListPage = lazy(load.seriesList);
const SeriesDetailPage = lazy(load.seriesDetail);
const GameFormPage = lazy(load.gameForm);

/** URL patterns of the lazy pages above, for preloading. Mirrors <Routes>. */
const PAGE_PATHS: Array<[string, () => Promise<unknown>]> = [
  ['/', load.stats],
  ['/maps', load.maps],
  ['/heatmap', load.heatmap],
  ['/agents', load.agents],
  ['/players', load.players],
  ['/roster', load.roster],
  ['/settings', load.settings],
  ['/admin', load.admin],
  ['/scouting', load.scouting],
  ['/scouting/:reportId', load.scoutingReport],
  ['/series', load.seriesList],
  ['/series/:seriesId', load.seriesDetail],
  ['/series/:seriesId/games/:gameId', load.gameForm],
];

// A returning user is about to sit through /me/state anyway: fetch the page
// they opened alongside it instead of after it.
if (getToken()) {
  const pathname = window.location.pathname;
  PAGE_PATHS.find(([pattern]) => matchPath(pattern, pathname))?.[1]();
}

// Once the data is in and the first page is up, quietly fetch the rest so
// moving between tabs never waits on the network.
let preloaded = false;
const unsubscribe = useStore.subscribe((s) => {
  if (!s.hydrated || preloaded) return;
  preloaded = true;
  unsubscribe();
  const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
  idle(() => {
    for (const [, preload] of PAGE_PATHS) preload().catch(() => {});
  });
});

/** While a page's chunk downloads, show the same skeleton AuthGuard shows
 * while the data loads, so the hand-off is seamless. */
function Page({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Suspense fallback={<RouteSkeleton pathname={pathname} />}>{children}</Suspense>;
}

export default function App() {
  return (
    <>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route path="/invite/:token" element={<InvitePage />} />
      <Route path="/invite/account/:token" element={<AccountInvitePage />} />
      <Route element={<AuthGuard />}>
        <Route path="/" element={<Layout />}>
          <Route index element={<Page><StatsPage /></Page>} />
          <Route path="maps" element={<Page><MapsPage /></Page>} />
          <Route path="heatmap" element={<Page><HeatmapPage /></Page>} />
          <Route path="agents" element={<Page><AgentsPage /></Page>} />
          <Route path="players" element={<Page><PlayersPage /></Page>} />
          <Route path="roster" element={<Page><RosterPage /></Page>} />
          <Route path="settings" element={<Page><SettingsPage /></Page>} />
          <Route path="admin" element={<Page><AdminPage /></Page>} />
          <Route path="scouting" element={<Page><ScoutingPage /></Page>} />
          <Route path="scouting/:reportId" element={<Page><ScoutingReportPage /></Page>} />
          <Route path="series" element={<Page><SeriesListPage /></Page>} />
          <Route path="series/:seriesId" element={<Page><SeriesDetailPage /></Page>} />
          <Route
            path="series/:seriesId/games/new"
            element={<Page><GameFormPage /></Page>}
          />
          <Route
            path="series/:seriesId/games/:gameId"
            element={<Page><GameFormPage /></Page>}
          />
          <Route
            path="*"
            element={
              <div className="text-valorant-muted">Page not found.</div>
            }
          />
        </Route>
      </Route>
    </Routes>
    <DialogHost />
    <ToastHost />
    </>
  );
}
