# Color by time, traded openers, and filters that follow you

A quality-of-life branch: seven requests, one of which turned out to be
unnecessary. In short:

- **Color by time** on every heatmap (main and scouting): points and heat are
  coloured by round time instead of kill/death.
- **Traded filter on Round%** for first bloods and first deaths.
- **Round% filters regrouped** into three boxes instead of a row of fields.
- **Filters carry between pages** through the top bar.
- **Gold best values** on the Maps table.
- **Best duos fix** on the Agents tab.

Version `1.4.1` → `1.5.0` (minor, for new features), with a four-bullet entry
at the top of `src/utils/changelog.ts` for the version chip.

---

## Branch base

Branched off `4c0dec9`, the PR #7 merge on `main`. Nothing is committed yet;
all changes are in the working tree.

---

# Part 1: Scouting JSON purge (not done)

The request was to drop scouting's stored JSON and keep only the numbers the
visuals need. That already happens: `toScoutMatch` in `src/utils/scouting.ts`
parses each tracker.gg response at upload time and keeps only a slim
`ScoutMatch` (rounds, five stat lines, names, heatmap points). The raw ~1 MB
response is never sent to the server. Going further, down to aggregates only,
would have locked each report's Since / min players / MR24 settings once
uploaded. So, by request, nothing changed here.

---

# Part 2: Color by time

## Behaviour

A **Color by time** checkbox under Display on the Heatmap page and in a
scouting report's heatmap column (URL state: `byTime` on the Heatmap page,
`hbytime` on scouting reports).

- **Points** get a colour from a ramp: bright red at 0:00, through orange and
  yellow, to cool blue at the **latest point currently shown**. The blue end
  moves with the filters.
- **Heat layer** stays on, with its colour changed. Opacity still comes from
  density; colour comes from the weighted average round time of the points
  under each pixel. Kill/death no longer affects the heat.
- **Legend:** a gradient bar in the bottom-left of the map, labelled `0:00`
  to the latest point's time.
- **Hover** still says Kill or Death, so that information is a hover away.
- **Round time slider** greys out and shows the full range (on the Heatmap
  page, the full range allowed by the pre/post-plant clamp). The time window
  is ignored for filtering but stays in the URL, so turning the option off
  brings it back. Other filters (Show, side, spike, players) still apply.

## How it works

- `HeatmapCanvas` takes a `colorByTime` prop. A five-stop `TIME_STOPS` ramp
  and `timeColor(t)` do the colouring. In time mode the canvas fills two
  grids, weight and weight × time, with the same radius, falloff and gamma
  as the kill/death layer. Each pixel's colour is `timeSum / weight`.
- `TimelineRange` takes a `disabled` prop (dims it, disables both inputs,
  explains why in its tooltip).
- On the Heatmap page, Reset filters also turns the option off.

---

# Part 3: Round% traded filter

## Behaviour

In the First blood / death box, a **Traded: Any / Traded / Not traded**
control, disabled until First blood or First death is picked.

- First blood + Traded: the enemy killed our first-blood player back within
  5s.
- First death + Traded: a teammate traded our first death within 5s.

URL state: `rpTraded`. It counts as a detail filter, so like the kill, death,
plant-site and XvX filters it needs a tracker.gg export, and maps entered by
hand are skipped (the note under the results says so and counts them).

## How it works

- `src/utils/trades.ts`: the trade check inside `computeTrades` was pulled
  out into `isTraded(list, i, teamOf)`. A new export, `openerTraded(kills,
  teamOf)`, answers it for a round's first enemy kill. Same 5s window and the
  same rules (team kills and kills with no killer are skipped), so it agrees
  with the trade stats.
- `src/utils/roundPct.ts`: the per-round kill feed now records the killer
  too, and `RoundDetail` gained `openerTraded`. `RoundPctFilters` gained
  `firstTraded: 'any' | 'yes' | 'no'`, which `needsRoundDetail` and
  `evaluateRoundPct` check. A round whose feed has no enemy kill can't match
  Traded or Not traded.
- The timeline's opener is used as-is. It should agree with
  `Round.firstBlood`, but the two come from different parts of the export.

---

# Part 4: Round% filter layout

Two passes. The first gave every filter its own box. The second, by request,
grouped the small ones, so there are now three boxes (three across at `xl`,
two at `md`):

| Box | Filters |
|---|---|
| Round | Side, Maps, Spike (with sites), XvX |
| First blood / death | Event, By, Traded |
| Player actions | Multikill, Got a kill, Died, Assist |

- `FilterTile` is the box: a red border and tint while any filter inside is
  set, and a **Clear** link that resets the whole box.
- `FilterRow` is one line: a fixed 5.5rem label column and the control. The
  label turns white with an **×** to clear just that filter while it's set.
- `SubjectRow` replaces `SubjectField`. The old `Field` wrapper is gone.
- The tab's local `Segmented` gained a `disabled` prop (used by Traded).
- Reset at the top of the card still clears everything.

---

# Part 5: Filters carry between pages

## Behaviour

Roster, map, series, date range and agents carry through the top-bar links
between Stats, Maps, Heatmap, Agents and Players. They're remembered in memory
across a detour through Series, Scouting or Roster. A fresh tab starts clean.
Each page's Reset filters clears them going forward too.

## How it works

- `src/utils/sharedFilters.ts`: `SHARED_FILTER_KEYS`, `ANALYTICS_PATHS`,
  `isAnalyticsPath` and `sharedFiltersQuery`.
- `AppHeader` reads the shared keys with `useQueryStates` (raw
  `parseAsString`, so values are carried exactly as written). On an analytics
  page it copies them into a module-level `lastSharedFilters`. The five
  analytics `NavLink`s use that as their `search`.

## The first attempt didn't work

It read `useLocation().search`. nuqs's react-router adapter makes filter
changes as shallow updates: it calls `history.replaceState` directly and
never tells the router. So `useLocation` only ever saw the URL from when the
page was first opened, and filter changes were lost. Reading through nuqs
fixes this, because its hooks subscribe to its own update emitter.

## Deliberately not carried

- **`player`** means three things: a filter on Stats, the player being viewed
  on Players (which auto-selects one), and an array of tracker.gg identifiers
  on Heatmap. Carrying it would filter Stats to whoever Players picked, or
  empty the heatmap.
- Page-specific keys (Heatmap's `agent`/`class`/`mode`, Agents' `tableMaps`,
  sort keys, Round% filters) stay on their page.

---

# Part 6: Maps tab gold

The best value in each column is shown in `text-yellow-300`, the same gold
as the Players table and the stat-entry form.

- **Highest wins:** W–L (win rate), Avg VLR, Avg ACS, Atk/Def Round, Atk/Def
  Pistol, FB%, D Tr%, Top Comp (its win %).
- **Lowest wins:** FD%, K Tr%. The trade columns take their direction from
  `TRADE_STAT_INFO.lowerIsBetter`.
- **No gold:** Plays, Pick%, Ban%, Opp Ban%. They show preference, not
  performance.

Only maps with plays count. Values are compared raw, through the same
`getSortValue` used for sorting, and ties all get gold. The config is
`GOLD_COLUMNS` in `MapsPage.tsx`.

---

# Part 7: Agents tab Best duos

The two duos sat side by side, each in one unbreakable line at `text-lg` with
36px icons, next to a Best player block that also doesn't wrap. On
three-per-row cards they spilled out of the box.

- The duos stack, one per line, with 28px icons at base text size.
- The agent name truncates, and the percentage and record never shrink.
- The Best player / Best duos row wraps, so the duos drop below Best player
  (still right-aligned) when the card is too narrow.

---

## Verifying

`npm run build` (`tsc -b`) is clean. Nothing was run in a browser.

**Not verified by clicking.** Worth a pass:

- **Heatmap:**
  - Turn on Color by time: legend, greyed slider, hover still says Kill or
    Death.
  - Change Show or side and watch the legend's end time move.
  - Turn it off; the old time window is back.
- **Scouting report:** pick a map and do the same.
- **Stats → Round%:**
  - Pick First blood, then Traded and Not traded; the two counts should add
    up to the First blood count (less any maps entered by hand).
  - Check the three boxes at a few widths. At two across, the spike site
    buttons may wrap under Planted / No plant.
  - Check a filter's × against its box's Clear link.
- **Filters carrying:**
  - On Stats, set a map, date range and agents, then click Players, Maps,
    Heatmap and Agents.
  - Go through Series and back.
  - Reset filters on one page, then switch pages.
- **Maps tab:** gold in each column except Plays and the pick/ban columns;
  FD% and K Tr% gold on the lowest value.
- **Agents tab:** shrink to two cards per row; Best duos stay inside the
  card.
- **Version chip:** reads **v1.5.0**, with four plain bullets.

---

## Things to flag

- **"All rosters" doesn't survive a stop on Players.** Players always picks a
  real roster (the primary by default) and writes it to the URL, so Stats on
  All rosters → Players → Stats comes back on the primary roster.
- **Heatmap map carries both ways.** A map picked on the Heatmap page filters
  Stats, Agents and Players when you switch. That's the point, but it can
  look like a stray filter. Haven is the heatmap's default and isn't written,
  so leaving it there carries nothing.
- **`lastSharedFilters` is set during render.** It's a module-level variable
  in `AppHeader`. Setting it is idempotent, but it's a side effect in render
  that React Strict Mode won't flag.
- **The time ramp passes through yellow and green.** It goes red, orange,
  yellow, cyan, blue rather than straight red to blue, because a straight
  blend turns muddy purple in the middle. Easy to change in `TIME_STOPS`.
- **Traded needs a tracker.gg export.** It's the same constraint as the
  other detail filters on Round%.
