import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminUser } from '../../src/api/endpoints';
import AdminPage from '../../src/pages/AdminPage';
import { useStore } from '../../src/store';
import { fixtureState, requests } from '../fixtures';
import { TEST_USER, mockApi, renderAt, resetApp, signIn } from '../helpers';

const ADMIN = { ...TEST_USER, accountType: 'admin' as const };

const user = (id: string, username: string, accountType: AdminUser['accountType'] = 'user'): AdminUser => ({
  id,
  email: `${id}@example.com`,
  username,
  accountType,
  createdAt: '2026-01-01',
  rosterCount: 1,
  membershipCount: 0,
});

const USERS = [user(ADMIN.id, 'Admin', 'admin'), user('u2', 'Coach'), user('u3', 'Analyst')];

function Where() {
  const loc = useLocation();
  return <output aria-label="location">{loc.pathname}</output>;
}

const rowOf = (name: string) => screen.getByRole('row', { name: new RegExp(name) });

beforeEach(() => {
  resetApp();
  signIn(ADMIN);
});

describe('Admin page', () => {
  it('lists users once loaded', async () => {
    mockApi({ 'GET /admin/users': () => USERS });
    renderAt(<AdminPage />, '/admin');
    expect(await screen.findByText('u2@example.com')).toBeInTheDocument();
    expect(screen.getByText('3 users on the platform')).toBeInTheDocument();
    // No delete button for yourself.
    expect(within(rowOf('Admin')).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(within(rowOf('Coach')).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('shows the error when users fail to load', async () => {
    mockApi({ 'GET /admin/users': { status: 403, body: { error: 'Admins only' } } });
    renderAt(<AdminPage />, '/admin');
    expect(await screen.findByText('Admins only')).toBeInTheDocument();
  });

  it('sends non-admins back to Stats', () => {
    signIn(TEST_USER);
    mockApi({ 'GET /admin/users': () => [] });
    renderAt(
      <>
        <AdminPage />
        <Where />
      </>,
      '/admin'
    );
    expect(screen.getByRole('status', { name: 'location' })).toHaveTextContent(/^\/$/);
  });

  it('"View data" shows Loading… and locks the other View buttons until it lands', async () => {
    let finish!: () => void;
    const api = mockApi({
      'GET /admin/users': () => USERS,
      'GET /me/state': () => fixtureState(),
      'GET /admin/users/u2/state': () =>
        new Promise((resolve) => {
          finish = () => resolve({ user: USERS[1], state: fixtureState() });
        }),
    });
    renderAt(
      <>
        <AdminPage />
        <Where />
      </>,
      '/admin'
    );
    await screen.findByText('u2@example.com');
    await userEvent.click(within(rowOf('Coach')).getByRole('button', { name: 'View data' }));

    const loading = within(rowOf('Coach')).getByRole('button', { name: 'Loading…' });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    for (const name of ['Admin', 'Analyst']) {
      expect(within(rowOf(name)).getByRole('button', { name: 'View data' })).toBeDisabled();
    }

    // A second click elsewhere is ignored.
    await userEvent.click(within(rowOf('Analyst')).getByRole('button', { name: 'View data' }));
    expect(requests(api)).not.toContain('GET /admin/users/u3/state');

    finish();
    expect(await screen.findByText('/', { selector: 'output' })).toBeInTheDocument();
    expect(useStore.getState().adminViewing).toEqual({ userId: 'u2', label: 'Coach' });
  });

  it('a failed "View data" unlocks the buttons and shows why', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockApi({
      'GET /admin/users': () => USERS,
      'GET /admin/users/u2/state': { status: 500, body: { error: 'Too big' } },
    });
    renderAt(<AdminPage />, '/admin');
    await screen.findByText('u2@example.com');
    await userEvent.click(within(rowOf('Coach')).getByRole('button', { name: 'View data' }));
    expect(await screen.findByText('Too big')).toBeInTheDocument();
    for (const name of ['Admin', 'Coach', 'Analyst']) {
      expect(within(rowOf(name)).getByRole('button', { name: 'View data' })).toBeEnabled();
    }
    expect(useStore.getState().adminViewing).toBeNull();
  });

  it('changing a role saves it, and reverts if the server refuses', async () => {
    mockApi({
      'GET /admin/users': () => USERS,
      'PATCH /admin/users/u2': { status: 400, body: { error: 'Cannot change' } },
    });
    renderAt(<AdminPage />, '/admin');
    await screen.findByText('u2@example.com');
    const select = within(rowOf('Coach')).getByRole('combobox');
    await userEvent.selectOptions(select, 'test');
    expect(await screen.findByText('Cannot change')).toBeInTheDocument();
    expect(select).toHaveValue('user');
  });
});
