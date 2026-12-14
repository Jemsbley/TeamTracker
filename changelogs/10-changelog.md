# Make it yours

A settings page you can tune the site with, a full cleanup and security pass,
a test suite with CI, and a round of quality-of-life features. The branch
grew in rounds, each driven by a request; they're written up in that order
below. In short:

- **Settings:** your name in the top bar opens a tabbed Settings page with
  Account and a new Appearance and Layout tab, saved to your account.
- **Cleanup and security:** duplicate and dead code removed, dangerous user
  links blocked, server dependencies patched, wasteful queries trimmed.
- **Bug fixes:** local dates instead of UTC, no blank names, scouting uploads
  that survive a bad match, and seven bugs the new tests found.
- **Tests and CI:** a Vitest suite for the frontend and a supertest suite for
  the API against real Postgres, run by GitHub Actions on every PR, plus a
  Claude Code Stop hook that runs both before every handoff.
- **Overtime sides:** read from the imported match, round by round.
- **Quality of life:** faster loads, Undo on deletes, in-app dialogs, Retry
  on failed saves, tap-friendly help tips, copy link and copy as image, saved
  views, colorblind mode, a Ctrl/Cmd+K quick switcher, and player comparison.

Version `1.6.0` → `1.6.1`. It's a patch bump at the owner's request, despite
the size. The top entry of `src/utils/changelog.ts` has six bullets.

---

## Branch base

Branched off `681e96b`, the PR #9 merge on `main`. Everything is in one
commit, `a2ebdb4` ("ci and qol overhaul"): 500 files, about 22,500 lines
added. Around 14,000 of those lines are tests, and 150 files are images
swapped from PNG to WebP.

Two new migrations, both applied automatically on deploy (Railway's start
command runs `prisma migrate deploy`):

- `20261211000000_add_user_settings`: `User.settings JSONB`.
- `20261214000000_delete_orphaned_scouting_reports`: data-only, deletes
  existing reports that have neither a roster nor a creator.

---

# Part 1: Settings

## Behaviour

Clicking your name opens `/settings`, now split into two tabs (`?tab=`):
**Account** (unchanged) and **Appearance and Layout**. Every change applies
at once and saves to your account, so it follows you between devices.

- **Style**
  - **Flair color:** "Default Red" plus ten pastels. This is the accent on
    buttons, tabs, the top bar and selected filters. On pastels, button text
    switches to dark so it stays readable.
  - **Best stat color:** gold plus ten shiny colors. Used for best values in
    a column, MVPs, the selected player and the better side in comparisons.
  - Both pickers are a single row of 11 swatches. On phones the row scrolls
    sideways.
- **Accessibility:** colorblind-friendly colors (Part 7).
- **Layout:** compact tables, the table hover crosshair, and hiding the `?`
  help tips.
- **Stats**
  - **Stats shown:** checkboxes for all 18 per-player stats. Hidden stats
    disappear from every table, Win/Loss metric, Examine closer slider,
    Progression option, comparison row, and the ACS/VLR text on Maps, Agents
    and Players. Tables widen into the space. Game entry still records
    everything.
  - **Only show maps in the pool:** either the most recent series' 7-map
    pool or seven maps you pick. Games on other maps are dropped from Stats,
    Maps, Heatmap, Agents and Players, and those maps leave the pickers.
    Series and Scouting lists are unaffected.
  - **Exclude substitutes by default:** the Stats page then starts with
    "Include substitutes" unchecked.
  - **Default series format:** preselected when adding a series.
  - **Default date range:** all time, the last 30/60/90/180/365 days, or
    "since a date". It's applied once per session, to the first analytics
    page opened without a date filter, and you can still clear it.
- **Reset to defaults**, with Undo.

## How it works

- **Types:** `UserSettings` lives in `src/types.ts`.
  `normalizeSettings` (`src/utils/settings.ts`) fills in defaults and drops
  anything malformed, so stored settings can be partial or stale.
- **Storage:** a nullable `User.settings` JSON column. `PATCH /me` accepts
  `settings` (any JSON object up to 64,000 characters) alongside `username`.
  `GET /me` and sign-in return it.
- **Store:** `src/settingsStore.ts` is a small zustand store.
  `updateSettings` is optimistic like every other mutation: it applies
  locally, sends `PATCH /me`, and rolls back on failure unless a newer change
  has replaced it. The last settings are cached in localStorage (`tt-settings`)
  so colors apply before `/me` answers. Logout resets to defaults.
- **Colors** are CSS variables (`--flair`, `--flair-fg`, `--best`) set on
  `<html>`. In Tailwind, `valorant.red` became `rgb(var(--flair) / <alpha>)`,
  so all ~70 existing `*-valorant-red` classes follow the setting with no
  component changes. The new `valorant.best` replaced the hardcoded
  `text-yellow-300`/`200` highlights.
- **Pool filtering** goes through `usePoolGames()` and `useMapPool()`, used by
  every analytics page and passed to the map pickers through a new `maps`
  prop.

## Smaller asks in the same round

- Scouting reports list newest first. Reports from the same day keep the
  newest-added first, and reports with no date go last.
- Placeholders now read "Note" and "Name" instead of "e.g. NECC Week 4",
  "e.g. Lesley University" and "e.g. Phantom".
- Admin **View data** shows a spinner and "Loading…", and disables the other
  View buttons until it finishes. It wasn't broken, just silent while it
  fetched a whole user's dataset.

---

# Part 2: Cleanup and security pass

A full read of the repo: the server by hand, the frontend split across four
reviewers. Every finding was verified before it was changed.

## Security

- **User links:** video and VOD links typed by roster editors went straight
  into `href`, so a saved `javascript:` link would run when a teammate
  clicked it, with their token in localStorage. `safeHref`
  (`src/utils/url.ts`) parses the link the way the browser will and drops
  `javascript:`, `data:` and `vbscript:`. Ordinary links are unchanged.
- **Scouting console script:** the team name was substituted with
  `String.replace`, so `$'` patterns and U+2028 line separators could break
  out of the script pasted into tracker.gg. Substitution is now a single
  pass with a function replacer, and the comment label strips every line
  terminator. Real team names produce byte-identical scripts (tested).
- **Invite tokens** read from the page URL are `encodeURIComponent`'d before
  they're used in API paths.
- **Dependencies:**
  - express 4.22.3 (fixes body-parser, qs and proxy-addr advisories).
  - zod 4.6.7, a major upgrade: v3 could exhaust memory validating a large
    oversized array, which any signed-in user could send.
  - react-router 6.30.6.
  - `npm audit` on the server reports 0 vulnerabilities. The remaining
    frontend advisories are dev-server-only (Vite) or unreachable here
    (react-router redirects: nothing navigates to user-controlled paths).
- **Headers:** `X-Powered-By` is turned off.

## Efficiency

- **Server queries:** deleting a player and adding a game loaded every
  game's full tracker.gg JSON (~1 MB each). They now select only the fields
  they need.
- **Re-renders:** Series detail, the video and VOD sections, and old-style
  scouting reports picked games out of the store with `.filter` inside the
  selector. That returned a new array on every store change, re-rendering
  the page and re-running every scoreboard aggregation. They now filter in a
  `useMemo`.

## Duplication and dead code

- **Server:** `/me/state` and the admin snapshot share `loadUserState`, and
  account deletion shares `deleteUserAccount` (`server/src/users.ts`).
- **Frontend duplicates now shared:** `pct`, `effectiveScore` (inlined six
  times), `gameWinForUs`, the tracker raw-segment helpers, the pastel rate
  color, the click-outside/Escape effect in six dropdowns (`useDismiss`),
  and the mock data's side helpers.
- **Removed:** unused store actions, an unused endpoint and request option,
  dead props, unused fields, and stale comments.

---

# Part 3: Bug fixes

## Asked for

- **Local dates:** "today" used `toISOString().slice(0, 10)`, which is the
  UTC date and already tomorrow on any American evening. `localISODate()`
  (`src/utils/dates.ts`) now covers new series, the game form, scouting
  reports, mock data and the date picker's starting month. Tracker imports
  also date matches by local time, so older imported games keep their UTC
  dates.
- **Blank roster names** are refused in the dialog and by the API
  (`z.string().trim().min(1)`).
- **One unreadable scouting match** no longer fails the whole upload. It's
  counted and noted ("1 couldn't be read and was skipped"). The tests then
  caught that the first upload into an empty report never showed that
  summary: the page switched to its results view straight away. The summary
  now lives on the report view, above the results, until dismissed.

## Found by the new tests

Each was first written as an `it.fails` test, then fixed and turned into a
regression test:

1. A forged Google credential returned 500 instead of 401.
2. A Google account whose email changed tried to create a second user (500).
   Sign-in now matches on the Google account ID first and follows the new
   email, unless another account already has it.
3. Whitespace-only usernames were accepted.
4. Accepting an invite whose player slot had been deleted returned 500. The
   membership is now still granted.
5. Reusing a client-chosen ID returned 500. Prisma's unique-constraint error
   (`P2002`) now maps to 409.
6. A map with rounds but no results read as 0–0 and hid the typed score.
   `deriveScore` now returns undefined until a round has a result, and
   `scorelineOccurred` follows the same rule.
7. On the Win/Loss tab, ties ranked by list order. `rankItemsByStats` now
   gives tied values the average of the places they span.

## Decisions

- **Invites promote:** accepting an invite with a higher role upgrades an
  existing member. It never demotes anyone and never makes anyone an owner.
- **Orphaned scouting reports are deleted:** a report with no roster and no
  creator is removed whenever a roster or an account is deleted, or data is
  cleared. The data migration above clears existing ones.

---

# Part 4: Overtime sides

The app assumed a fixed overtime rule: round 25 played opposite your
starting side, then alternating. Tracker.gg actually records each player's
side every round (`teamSide` on `player-round` segments).
`detectRoundSides` (`src/utils/roundSides.ts`) reads a side for every round,
using the strongest evidence available:

1. tracker's recorded side;
2. the planter's team, since attackers always plant;
3. how the round ended: a win on `Time` or by `Defuse` means the winner
   defended, and `Detonate` means the winner attacked;
4. spawn position: when the first kill came within 10 seconds, our players'
   positions at that kill are compared with the same moment in rounds of the
   match whose side is already known.

The side is stored on `Round.side` at import, and filled in at load time for
games imported earlier (in `withTrackerDerived`). The API schema accepts it.
Every side-dependent statistic goes through `sideInRound()`, which prefers
the recorded side and falls back to the old rule: round economy, map
attack/defense splits, Round%, the scouting side tallies and the round
editor's labels.

Hand-entered games still use the rule: they only record whether the spike
was planted, not who planted it. The local data has no overtime matches with
raw tracker data, so the rule itself couldn't be checked against reality.

---

# Part 5: Tests, CI and the Stop hook

- **Frontend** (`tests/`, `npm test`): Vitest + Testing Library in jsdom.
  - Folders: `utils/` (pure logic), `store/`, `components/`, `pages/` (real
    routing and URL state via `tests/helpers.tsx`).
  - The timezone is pinned to America/New_York, and any unstubbed network
    request fails the test.
  - 60 files, 967 tests.
- **Backend** (`server/tests/`, `npm test` in `server/`): supertest against
  real Postgres.
  - It builds a separate `teamtracker_test` database from the migrations and
    truncates it before every test.
  - It refuses any database whose name doesn't end in `_test`.
  - Google sign-in is mocked.
  - 16 files, 282 tests, including the full role matrix on every route.
  - The Express app now lives in `server/src/app.ts` (no `listen`) so tests
    can drive it in-process; `index.ts` just serves it.
- **CI** (`.github/workflows/ci.yml`): on every PR and push to `main`.
  - Frontend job: type check, build and tests.
  - Backend job: against a Postgres service; type check, build, tests, and a
    `prisma migrate diff --exit-code` check that the migrations reproduce
    `schema.prisma`.
  - Node 20, matching the server's Dockerfile.
- **Stop hook** (`.claude/settings.json` → `scripts/claude-verify.sh`): when
  the working tree has changed since the last green run, it runs both type
  checks and both suites, and blocks the handoff with the failures. It lets
  a second attempt through, so it can't loop.
- **CLAUDE.md** now requires tests in the same change as any meaningful
  change, a regression test for every bug fix, and the full suite before
  handoff. It forbids skipping or loosening tests to get them passing.

---

# Part 6: Faster first load

| What | Before | After |
|---|---|---|
| `/me/state` on the local data (152 games) | 6.6 MB | 425 KB gzip / 376 KB brotli |
| Agent portraits | 25.6 MB | 416 KB |
| Ability icons | 988 KB | ~340 KB |
| Logo / favicon | 253 KB each | 38 KB each |
| Main JS chunk (gzip) | 260 KB | 112 KB |
| All of `dist/assets` | 28 MB | 2.3 MB |

- **Compression:** the API has `compression()` middleware. What it returns
  is unchanged.
- **Images** go through `scripts/optimize-images.mjs`, using `sharp`.
  - Portraits are 128 px near-lossless WebP. They're shown at most 36 CSS px,
    and 128 covers 3x phone screens. Side by side they're identical at
    displayed size.
  - The original PNGs are deleted (still in git history).
  - `vite.config.ts` keeps agent and ability art out of the JS bundle; the
    small WebPs would otherwise be inlined.
  - CLAUDE.md now says to run the script after adding agent art.
- **Code splitting:** the 13 signed-in pages are `React.lazy`, with the
  existing skeleton as the fallback.
  - With a sign-in token, the current page's chunk starts downloading
    alongside `/me/state`.
  - The rest are prefetched when the browser is idle.
  - Signed-out visitors download no page chunks.

---

# Part 7: Quality of life

## Undo, in-app dialogs, Retry

- **No browser pop-ups:** `window.confirm`, `prompt` and `alert` are gone.
  `confirmDialog`, `promptDialog` and `alertDialog` (`src/dialogStore.ts`)
  are promise-based. `DialogHost` and `ToastHost` are mounted once in
  `App.tsx`.
- **Deletes are deferred:** maps, series, players, rosters and scouting
  reports are removed locally at once, but the server delete waits 6 seconds
  behind an **Undo** toast.
  - Undo puts items back in their original places and keeps any changes made
    in the meantime.
  - Pending deletes are sent with `keepalive` when the page closes, and
    before logout. `clearLocal` and account deletion cancel them.
- **Confirmations:**
  - Single items (a map, a scouting report, a video link, a VOD review,
    uploaded matches, the map veto, an appearance reset) get Undo with no
    confirm.
  - A series, a roster or a player gets an in-app confirm and Undo.
  - Clearing data keeps its two-step typed-DELETE confirmation.
- **Retry:** a failed save rolls back as before, then shows a toast with
  **Retry**, which redoes the whole change. This replaces the red sync-error
  bar in the header.

## Help tips on touch

`HelpTip` is now a button. It toggles on tap and closes on a tap elsewhere or
Escape; hover still works with a mouse.

## Sharing and saved views

- **Copy link** (header icon): copies the current URL. Every view's state is
  already in it.
- **Copy as image** (`CopyImageButton`, using `html-to-image`, which loads on
  first use):
  - It's on every `PlayerStatsTable` (series scoreboards, the Stats tabs,
    scouting players) and on the scouting summary tiles.
  - It copies a PNG to the clipboard, or downloads it where image copying
    isn't supported.
- **Saved views** (a header menu on the analytics pages):
  - Name and save the current page and filters; open or delete one (with
    Undo).
  - Stored in `settings.savedViews`, up to 20 views with query strings of up
    to 2,000 characters. The server's settings limit was raised to 64,000
    characters to fit them.

## Colorblind mode

- A Settings checkbox swaps red/green for orange/blue.
- **Computed colors** (rate ramps, heatmap kill/death densities and dots)
  read `src/utils/palette.ts`.
- **Class-based colors:** every red or green utility class the app uses gets
  an `html.colorblind` override in `index.css`.
- **Guard:** `tests/utils/colorblindCss.test.ts` fails if a new red or green
  class appears without an override.

## Quick switcher

- Ctrl/Cmd+K, or the search icon, opens a command palette.
- It searches pages, players, series, opponents, scouting reports and saved
  views. Ranking lives in `src/utils/search.ts`: exact, then prefix, then
  word start, then substring, then subsequence, then one typo.
- It's fully keyboard-driven and is an accessible dialog with a listbox.

## Player comparison (Players page)

- **Turning it on:** a Compare switch (Off / vs Player / vs Period) in the
  filter bar. Its state lives in the URL (`cmp`, `cmpPlayer`, `cmpStart`,
  `cmpEnd`), so comparisons can be shared.
- **Layout:** the comparison card shows the two sides with large names, maps
  and series played, and top agents, then one row per visible stat with the
  better value highlighted. Lower-is-better stats are handled.
- **Choosing the right side:**
  - vs Player: the right-hand name *is* the dropdown (outlined in your flair
    color), so you swap players by clicking it.
  - vs Period: the right-hand date line is the date picker.
- **Code:** the logic is in `src/utils/playerCompare.ts`, the card in
  `src/components/compare/PlayerComparePanel.tsx`.
- **Column menu removed:** the gear on the Players table is gone, since
  Settings now chooses which stats show. Its old per-browser choices are
  cleared. GP, Best Map and Abilities always show.

---

## Verifying

`npm run build`, `npm run typecheck:tests`, `npm test` (967), and in
`server/`, `npm run typecheck` and `npm test` (282) all pass. The Stop hook
script reports green on the final tree.

This round was verified by tests, not in a browser. **Worth a pass on the
real site:**

- **Settings:** change the flair and best colors, hide a stat, turn on
  pool-only and colorblind mode, then look at Stats, Maps and Heatmap.
- **Undo:** delete a map, then hit Undo. Delete a series, confirm, and let
  the 6 seconds pass.
- **Search:** Ctrl/Cmd+K, then type an opponent's name.
- **Saved views:** save a view on Maps and open it from Stats.
- **Copy as image:** from a series scoreboard into Discord (Chrome or Safari;
  Firefox downloads instead).
- **Players → vs Player:** swap names from the right-hand dropdown.
- **On a phone:** tap a `?` tip, and check the header icons fit.
- **Version chip:** reads **v1.6.1**, with six bullets.

---

## Things to flag

- **Deploy order:** both migrations must run before the new frontend is live.
  Railway's start command does this. The settings column is nullable, so the
  old frontend keeps working against the new database.
- **Overtime rule:** unverified for hand-entered games (Part 4).
- **Imports from tracker.gg:** fetching from the server is blocked by
  Cloudflare and tracker's terms. A bookmarklet running in your own logged-in
  browser could copy match data for the import box, the same way the
  scouting console script works. Not built.
- **Deferred deletes:** another device or tab sees a delete only after the
  6-second window, and an Undo restores data only in the tab that deleted
  it.
- **The `README` API table** still lists the `GET` list endpoints
  (`/players`, `/series`, `/games`, ...). They're unused by the app but kept
  as documented API.
- **`backfillMultikills.ts`** is a one-off script; it can go once you're sure
  it has run in production.
- **New dependencies:**
  - server: `compression`, zod v4.
  - frontend: `html-to-image`.
  - dev: `vitest`, Testing Library, `jsdom`, `supertest`, `sharp`.
