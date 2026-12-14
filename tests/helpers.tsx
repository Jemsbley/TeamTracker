import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v6';
import { vi } from 'vitest';
import type { AuthUser } from '../src/api/endpoints';
import { useAuth } from '../src/authStore';
import { hydrateSettings } from '../src/settingsStore';
import { useStore } from '../src/store';
import { useToastStore } from '../src/toastStore';
import { useDialogStore } from '../src/dialogStore';
import type { AppState, UserSettings } from '../src/types';
import { buildGuestSampleState } from '../src/utils/guestSample';
import DialogHost from '../src/components/feedback/DialogHost';
import ToastHost from '../src/components/feedback/ToastHost';

/**
 * Render `element` as the app would at `url`: inside a router (so links,
 * params and navigation work) and the nuqs adapter (so URL-synced filters
 * work). `path` is the route pattern, for pages that read params.
 */
export function renderAt(element: ReactElement, url = '/', path = '*') {
  // nuqs's react-router adapter reads (and shallow-writes) the query string
  // through window.location, not the router's location, so the URL has to
  // be there too for ?tab=…-style filters to take effect.
  window.history.replaceState(null, '', url);
  return render(
    <MemoryRouter initialEntries={[url]}>
      <NuqsAdapter>
        <Routes>
          <Route path={path} element={element} />
        </Routes>
      </NuqsAdapter>
    </MemoryRouter>
  );
}

/** `element` plus the dialog and toast hosts App mounts, for pages that ask
 * via confirmDialog/promptDialog or report via toast. */
export function withHosts(element: ReactElement) {
  return (
    <>
      {element}
      <DialogHost />
      <ToastHost />
    </>
  );
}

export const TEST_USER: AuthUser = {
  id: 'user-1',
  email: 'player@example.com',
  username: 'Player One',
  accountType: 'user',
};

/** Signed in as `user`, with `settings` (defaults when omitted) applied. */
export function signIn(user: AuthUser = TEST_USER, settings?: Partial<UserSettings>) {
  useAuth.setState({ status: 'authenticated', user, error: null });
  hydrateSettings(settings ?? null, true);
}

/** Back to a signed-out app with empty data and default settings. */
export function resetApp() {
  useStore.getState().clearLocal();
  useToastStore.setState({ toasts: [] });
  useDialogStore.setState({ queue: [] });
  useAuth.setState({ status: 'unauthenticated', user: null, error: null });
  hydrateSettings(null, false);
}

/**
 * Fill the store as if /me/state had returned `state`. Not guest mode, so
 * mutations run (and call fetch: stub it with mockApi first).
 */
export function loadState(state: AppState) {
  useStore.setState({ ...state, hydrated: true, syncError: null, adminViewing: null, guestMode: false });
}

/** The read-only guest sample: a full, realistic season of data. Its content
 * is random, so pair it with seedRandom() when assertions depend on it. */
export function loadGuestSample() {
  useStore.getState().loadGuestSample();
}

/** Sample data as plain state (no guest mode), for tests that also mutate. */
export function sampleState(): AppState {
  return buildGuestSampleState();
}

type Handler = (body: unknown, url: URL) => unknown | Promise<unknown>;
type Routes_ = Record<string, Handler | { status: number; body?: unknown }>;

/**
 * Stub fetch with an API keyed by "METHOD /path" (exact path, no query), e.g.
 * { 'PATCH /me': (body) => ({ ...user, ...body }) }. A handler's return value
 * is sent as JSON with status 200 (undefined → 204); `{ status, body }` sends
 * that status. Unlisted requests get a 500, so a missing stub fails visibly.
 * Returns the mock, so tests can assert on calls.
 */
export function mockApi(routes: Routes_) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? 'GET'} ${url.pathname}`;
    const route = routes[key];
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (!route) {
      return new Response(JSON.stringify({ error: `No stub for ${key}` }), { status: 500 });
    }
    if (typeof route === 'function') {
      const out = await route(body, url);
      return out === undefined
        ? new Response(null, { status: 204 })
        : new Response(JSON.stringify(out), { status: 200 });
    }
    return new Response(route.body === undefined ? null : JSON.stringify(route.body), {
      status: route.status,
    });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

/** Wait for every queued promise (optimistic syncs, rollbacks) to settle. */
export async function flushPromises() {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
}

/** Make Math.random deterministic (mulberry32) for the rest of the test. */
export function seedRandom(seed = 42) {
  let a = seed >>> 0;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
}
