/**
 * Connection string for the test database. Defaults to a `_test` database on
 * the local Docker Postgres (`npm start` / docker compose); CI sets
 * TEST_DATABASE_URL to its service container.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/teamtracker_test';

/** Refuse to touch anything but a database whose name ends in `_test`: the
 * suite wipes every table before each test. */
export function assertTestDatabase(url: string): void {
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) {
    throw new Error(
      `Refusing to run tests against database "${name}": its name must end in "_test". Set TEST_DATABASE_URL.`
    );
  }
}

/** Environment the API reads at import time (see src/env.ts). Set before any
 * app module loads; dotenv never overrides variables that are already set. */
export const TEST_ENV = {
  DATABASE_URL: TEST_DATABASE_URL,
  JWT_SECRET: 'test-jwt-secret',
  JWT_EXPIRES_IN: '1h',
  GOOGLE_CLIENT_ID: 'test-google-client-id',
  CORS_ORIGIN: 'http://localhost:5173',
  SEED_ADMIN_EMAIL: 'seed-admin@example.com',
  NODE_ENV: 'test',
};
