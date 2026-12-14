import { execSync } from 'node:child_process';
import { TEST_DATABASE_URL, assertTestDatabase } from './testEnv';

/**
 * Once per run: drop and rebuild the test database by applying every file in
 * prisma/migrations, exactly as a production deploy does, so a broken or
 * missing migration fails the suite.
 */
export default function setup() {
  assertTestDatabase(TEST_DATABASE_URL);
  execSync('npx prisma migrate reset --force --skip-generate --skip-seed', {
    stdio: 'pipe',
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
}
