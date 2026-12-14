# CLAUDE.md

Notes for Claude on how this repo gets built. The README covers *what* the app
is; this file covers *how I work on it*, so you can match the rhythm instead of
re-learning it every session.

## The project in one line

A Valorant match-tracking and analytics app for a
team: React + Vite SPA in `src/`, Express + Prisma + Postgres API in `server/`.
I'm the only developer, I'm the primary user, and my team uses it live during a
season — so shipped behavior matters more than architectural purity.

## How I prompt

**I write product specs, not code instructions.** A typical prompt is a
paragraph or two describing behavior in terms of the UI I'm looking at: "on the
examine closer tab, when the user selects by map, allow them to type a
scoreline…", "add staff profiles to rosters so I can add people who aren't
players". I name the page, tab, or button label and describe what it should do.
Pick the files and the implementation yourself — that's your job, not mine.

**Take it and run.** If the spec is clear enough to build, build it. Don't come
back with a plan for approval, a list of options, or clarifying questions about
things you can reasonably decide (naming, layout details, where a helper lives).
Ask only when two readings would produce genuinely different features.

**Expect tight visual iteration.** A lot of my prompts are one-liners tuning
something you just built: exact hex colors ("make the green `5EA444`"), sizing
("shrink the map win filter substantially; grow the player filter to fill the
space"), layout invariants ("keep all text on the same row and never wrap",
"the map labels should ALWAYS be above the percentages when scrolling"). These
are surgical — change the smallest thing that satisfies them, don't refactor the
surrounding component, and don't explain at length. A one-line confirmation is
plenty.

**Big features start as prototypes.** For anything substantial (the kill/death
heatmap is the canonical example) the pattern is: build a throwaway page wired
to one hardcoded dataset so I can play with the design → I iterate on knobs →
I tell you the values to freeze ("make these the official hardcoded values:
radius 50, falloff 3.0, gamma 0.65") → then I say "make it an official route
and put it in the top bar". Don't try to generalize on step one. When I say to
hardcode a tuned constant, hardcode it; don't leave the sliders in.

**Debugging looks like a paste.** I'll drop raw deploy logs, an HTTP status, a
wall of response headers, or a giant tracker.gg JSON blob with little or no
framing. Read it, tell me what it means, fix it. Don't ask me for reproduction
steps I clearly don't have.

**Ops questions are real questions.** Hosting, domains, DNS, Vercel/Railway
config, Google OAuth origins — I ask these in plain English and expect a direct
answer, not a code change. When the answer is long, I'll ask for it as a
markdown file (that's where `DEPLOYMENT.md` came from).

**I ask for cleanup and I mean it.** "Read through the entire repository and
decide if anything should be removed", "I just deleted `public/samples/havens`,
make sure every reference is gone and report back if you find one". Do the full
sweep and report findings plainly, including the ones you didn't act on.

## Conventions worth knowing

- **Types are the contract.** Domain types live once in [types.ts](src/types.ts)
  and are mirrored by [schema.prisma](server/prisma/schema.prisma). Any change to
  Roster / Player / Series / Game / ScoutingReport touches both, plus a migration
  in `server/prisma/migrations/`. Nested arrays (rounds, stats, pickBan, videos,
  vodReviews) stay JSON columns on purpose.
- **Store mutations are optimistic.** [store.ts](src/store.ts) updates local
  state synchronously, then fires the API call through `runSync` and rolls back
  on failure. New mutations follow that shape; don't make store actions async.
- **View state goes in the URL.** Every filter, sort key, active tab, and toggle
  uses nuqs `useQueryState` so views are shareable. Plain `useState` is only for
  ephemeral things (dropdown open/closed, in-progress form inputs).
- **Pure logic lives in `src/utils/`.** Stats, round economy, pick/ban,
  scouting, heatmap math, tracker import — components stay presentational and
  call into these.
- **Maps and agents come from [constants.ts](src/constants.ts)**, with art in
  `src/assets/`. New agent or map = add it there, add the image, then run
  `node scripts/optimize-images.mjs` (it resizes portraits and converts art
  to WebP; a raw PNG works but ships megabytes).
- **Every user-visible change ships with a changelog entry — always, without
  being asked.** The version chip in the header shows `CHANGELOG[0].version`
  from [changelog.ts](src/utils/changelog.ts) and opens a modal listing every
  entry. So in the same change that adds anything a user would notice:
  - If this branch hasn't bumped the version yet, bump `package.json` (patch
    for fixes/small tweaks, minor for new features) and add a new entry at the
    top of `CHANGELOG` with the same version. If it already has, add lines to
    that top entry instead of making a second one — one entry per branch.
  - Keep `package.json` and the top entry's version identical; that's what the
    chip displays.
  - Set the top entry's `date` to today's date whenever you add to it.
  - Write each line for a teammate, not a developer: what changed and where to
    find it, no file names or implementation detail.
  Before finishing, check `package.json`, the top `CHANGELOG` entry, and the
  chip all agree.
- **Branches are `<issue-number>-<slug>`** (`1-heatmaps`, `2-scrims`). At the end
  of a branch I'll often ask you to write up what it did; that goes in
  `changelogs/<issue-number>-changelog.md` (see the existing ones for shape).
  Commit messages are short and lowercase; don't commit or push unless I ask.

## Testing and verifying work

There are two test suites, and CI (`.github/workflows/ci.yml`) runs both on
every pull request and every push to `main`:

- **Frontend** — Vitest + Testing Library in jsdom, in `tests/`:
  `tests/utils/` (pure logic in `src/utils/`), `tests/store/` (stores),
  `tests/components/`, `tests/pages/` (rendered with real routing and URL
  state via `tests/helpers.tsx`). Run `npm test` from the repo root;
  `npm run typecheck:tests` type-checks them.
- **Backend** — Vitest + supertest against a real Postgres, in `server/tests/`,
  one file per route area. Run `npm test` in `server/` (needs the Docker
  Postgres from `npm start`); `npm run typecheck` type-checks them. The suite
  builds a separate `teamtracker_test` database from `prisma/migrations` and
  wipes it before every test. It refuses any database whose name doesn't end
  in `_test`, so never point it at the dev database.

CI also runs both builds and fails if `prisma/migrations` doesn't reproduce
`schema.prisma` exactly, so a schema change without its migration can't merge.

**Every meaningful change updates the tests in the same change, without being
asked.** Treat a change as incomplete until:
- New behavior has tests: a new util gets unit tests, a new route gets tests
  for success, validation errors, and the full role matrix (owner, editor,
  viewer, non-member, signed-out), and a new page or setting gets a render
  test plus tests for what it does.
- Changed behavior has its tests updated to match, and the reply says which
  expectations changed and why.
- Every bug fix comes with a regression test that fails without the fix.
- Both suites pass locally (`npm test` at the root and in `server/`), along
  with `npm run build`.

**Run the entire test suite before every handoff, and try to get it passing.**
After any change to the repo, run all of it (both type checks and both suites),
not only the tests near the change. If something fails, fix it before handing
back. If it still won't pass, say exactly what fails and why. A Stop hook
(`scripts/claude-verify.sh`, wired up in `.claude/settings.json`) enforces this:
when the working tree has changed since the last green run, it runs everything
and blocks the handoff with the failures. It lets the second attempt through,
so report anything you couldn't fix rather than claiming success. The backend
suite needs the Docker Postgres running; if it's down, start it (`npm start`)
instead of skipping the suite.

Never delete, skip or loosen a test just to get it passing. If a test fails
because the app is wrong, fix the app. If it fails because the intended
behavior changed, update the test and say so. A known bug that isn't being
fixed yet gets an `it.fails(...)` test with a `// BUG:` comment, so the suite
flags it when it's fixed. Pure style tweaks (a hex color, spacing) don't need
new tests unless they change behavior that's already tested.

Frontend tests run with the timezone pinned to `America/New_York`, so date
code that slips back to UTC fails in tests instead of only for users in the
evening. Use `localISODate()` from `src/utils/dates.ts` for "today", never
`toISOString().slice(0, 10)`.

For anything visual or interactive, also run the app: `npm start` from the
repo root brings up Postgres in Docker, the API on :4000, and the frontend on
:5173. If you changed something I can see, say what I should click to see it.
