import { beforeEach, describe, expect, it } from 'vitest';
import { getToken, setToken } from '../../src/api/client';
import { useAuth } from '../../src/authStore';
import { useSettingsStore } from '../../src/settingsStore';
import { DEFAULT_SETTINGS } from '../../src/utils/settings';
import { requestBody, requests } from '../fixtures';
import { mockApi, resetApp, signIn } from '../helpers';

const auth = () => useAuth.getState();
const settings = () => useSettingsStore.getState();

const account = {
  id: 'u1',
  email: 'coach@example.com',
  username: 'Coach',
  accountType: 'user' as const,
};

beforeEach(() => {
  resetApp();
});

describe('init', () => {
  it('without a stored token: signed out, no request', async () => {
    useAuth.setState({ status: 'loading' });
    await auth().init();
    expect(auth().status).toBe('unauthenticated');
    expect(auth().user).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('with a valid token: signed in, with the account’s settings applied', async () => {
    setToken('tok');
    const api = mockApi({
      'GET /me': () => ({ ...account, createdAt: '2026-01-01', settings: { flair: 'sky' } }),
    });
    await auth().init();
    expect(requests(api)).toEqual(['GET /me']);
    expect((api.mock.calls[0][1] as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer tok',
    });
    expect(auth().status).toBe('authenticated');
    // Only the identity fields are kept on the user.
    expect(auth().user).toEqual(account);
    expect(settings().settings.flair).toBe('sky');
    expect(settings().canSync).toBe(true);
  });

  it('with a rejected token: forgets it and signs out', async () => {
    setToken('stale');
    mockApi({ 'GET /me': { status: 401, body: { error: 'Invalid token' } } });
    await auth().init();
    expect(auth().status).toBe('unauthenticated');
    expect(getToken()).toBeNull();
    expect(settings().canSync).toBe(false);
  });
});

describe('loginWithGoogle', () => {
  it('stores the session token and hydrates settings', async () => {
    const api = mockApi({
      'POST /auth/google': () => ({
        token: 'session',
        user: { ...account, settings: { best: 'ruby', compactTables: true } },
      }),
    });
    await auth().loginWithGoogle('google-credential');
    expect(requestBody(api)).toEqual({ credential: 'google-credential' });
    expect(getToken()).toBe('session');
    expect(auth().status).toBe('authenticated');
    expect(auth().error).toBeNull();
    expect(settings().settings).toMatchObject({ best: 'ruby', compactTables: true });
    expect(settings().canSync).toBe(true);
  });

  it('records the error and rethrows on failure', async () => {
    mockApi({ 'POST /auth/google': { status: 403, body: { error: 'Not invited' } } });
    await expect(auth().loginWithGoogle('x')).rejects.toThrow('Not invited');
    expect(auth().error).toBe('Not invited');
    expect(auth().status).toBe('unauthenticated');
    expect(getToken()).toBeNull();
  });
});

describe('logout', () => {
  it('drops the token and puts settings back to local defaults', () => {
    setToken('session');
    signIn(account, { flair: 'mint', hiddenStats: ['acs'] });
    auth().logout();
    expect(getToken()).toBeNull();
    expect(auth().status).toBe('unauthenticated');
    expect(auth().user).toBeNull();
    expect(settings().settings).toEqual(DEFAULT_SETTINGS);
    expect(settings().canSync).toBe(false);
  });
});

describe('guest mode', () => {
  it('enterGuestMode switches status without signing in', () => {
    auth().enterGuestMode();
    expect(auth().status).toBe('guest');
    expect(auth().user).toBeNull();
  });
});
