import express from 'express';
import cors from 'cors';
import compression from 'compression';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { env } from './env.js';
import { HttpError } from './util.js';
import { authRouter } from './routes/auth.js';
import { rostersRouter } from './routes/rosters.js';
import { playersRouter } from './routes/players.js';
import { seriesRouter } from './routes/series.js';
import { gamesRouter } from './routes/games.js';
import { scoutingReportsRouter } from './routes/scoutingReports.js';
import { meRouter } from './routes/me.js';
import { membersRouter } from './routes/members.js';
import { rosterInvitesRouter, invitesRouter } from './routes/invites.js';
import { accountInvitesRouter } from './routes/accountInvites.js';
import { adminRouter } from './routes/admin.js';
import { requireAuth } from './auth.js';
import { requireAdmin } from './access.js';

/** The API, without a listening socket: index.ts serves it, tests drive it
 * in-process. */
export const app = express();
app.disable('x-powered-by');

const allowedOrigins = env.CORS_ORIGIN.split(',').map((s) => s.trim());
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        cb(null, true);
      } else {
        cb(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
  })
);
// gzip/brotli every compressible response over 1 KB. /me/state carries each
// game's stored tracker.gg JSON and runs to megabytes; compressed it's roughly
// a fifteenth of that, which is most of the sign-in wait on a phone.
app.use(compression());
app.use(express.json({ limit: '5mb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/auth', authRouter);
app.use('/me', requireAuth, meRouter);
// Nested roster sub-resources are mounted before the rosters router so their
// paths resolve (mergeParams gives them :rosterId).
app.use('/rosters/:rosterId/members', requireAuth, membersRouter);
app.use('/rosters/:rosterId/invites', requireAuth, rosterInvitesRouter);
app.use('/rosters', requireAuth, rostersRouter);
app.use('/players', requireAuth, playersRouter);
app.use('/series', requireAuth, seriesRouter);
app.use('/games', requireAuth, gamesRouter);
app.use('/scouting-reports', requireAuth, scoutingReportsRouter);
app.use('/invites', requireAuth, invitesRouter);
app.use('/account-invites', requireAuth, accountInvitesRouter);
app.use('/admin', requireAuth, requireAdmin, adminRouter);

app.use((req, res) => {
  res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
});

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    if (err instanceof ZodError) {
      res.status(400).json({ error: 'Validation failed', issues: err.issues });
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    // A unique constraint, e.g. a client-chosen id that's already taken.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      res.status(409).json({ error: 'That record already exists' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
);
