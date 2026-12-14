import { afterAll, beforeEach, vi } from 'vitest';
import { TEST_ENV, assertTestDatabase } from './testEnv';

Object.assign(process.env, TEST_ENV);
assertTestDatabase(process.env.DATABASE_URL!);

/**
 * Google sign-in is faked: the "credential" the frontend would post is a JSON
 * string of the ID-token payload we want verifyIdToken to report, e.g.
 * JSON.stringify({ email: 'a@b.c', sub: 'g-1', email_verified: true }).
 * Anything that isn't JSON is rejected like a forged token.
 */
vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    async verifyIdToken({ idToken }: { idToken: string }) {
      let payload: unknown;
      try {
        payload = JSON.parse(idToken);
      } catch {
        throw new Error('Invalid token signature');
      }
      return { getPayload: () => payload };
    }
  },
}));

const { prisma } = await import('../src/prisma');

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length > 0) {
    const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});
