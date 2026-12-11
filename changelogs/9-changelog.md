# Works on phones

A mobile pass over the whole app, done in two rounds: a first build, then a
round of revisions from per-page notes on phone screenshots. Pages are not
redesigned. They stack into one tall column that fits the screen, and
anything wide scrolls sideways inside its own box. In short:

- **Header:** two rows below `lg`, with the page links on a strip you swipe
  sideways. Desktop is unchanged.
- **No more page-wide overflow:** every page fits a 390px phone and an 844px
  landscape phone.
- **Sideways scrolling** for the Stats tabs, the Series detail Compare-to
  row, round-by-round rows and the Examine closer round timeline. Tables
  already scrolled this way.
- **Rows that were squeezed** (Recent maps, When we win/lose, Matching
  rounds, Examine closer's matching list, Maps to play) stack on phones.
- **Scores always on one line** wherever a map or series shows one.
- **Round% filters** fit their boxes on a phone.
- **No iOS zoom** when focusing a field.

Version `1.5.0` → `1.6.0` (minor, for a new feature), with a four-bullet
entry at the top of `src/utils/changelog.ts` for the version chip.

---

## Branch base

Branched off `f321214`, the PR #8 merge on `main`. Nothing is committed yet;
all changes are in the working tree.

An earlier mobile attempt lived on `6-mobile`, but that branch has no commits
beyond its base and the code was never kept. What survives is a set of
static HTML mockups (with a bottom tab bar) in the gitignored
`mobile-samples/` folder. This branch starts over in the real components and
scrolls the top bar sideways instead of adding a bottom bar.

---

# Part 1: Why it broke

The header was a `grid-cols-3` row with eight links (nine for admins) in the
middle column. On a phone it was about 500px wide, so the browser laid out
the whole page at that width and zoomed out. On top of that, the links ran
into the logo and the Sign in button. Most page content already stacked; the
header was the main cause.

A few pages also overflowed on their own:

- **Series, Series detail, Scouting:** `PageHeader` boxes were `shrink-0`,
  so the inline forms inside them never got a width to wrap against.
- **Series detail:** the four-button Compare-to row is 431px.
- **Edit map:** the rounds editor grid column couldn't shrink below a round
  row (about 425px).

---

# Part 2: Header

## Behaviour

- **Below `lg` (1024px):** the logo, version chip and account buttons sit on
  the first row. The nav is a full-width strip on the second row that scrolls
  sideways with no scrollbar.
  - The active page's link is centered in the strip after every navigation.
    Only the strip scrolls, never the page.
  - Each edge fades out when there are more links past it.
- **`lg` and up:** one row as before, with the nav centered. Screenshots at
  1100 and 1440 match `main`.
- At a landscape phone width (844px) all eight links fit, so the strip
  doesn't need to scroll.
- The username button truncates at 140px on phones (200px from `sm`), and
  the guest banner can wrap.

## How it works

- `AppHeader` changed from `grid-cols-3` to `flex flex-wrap` with `order-*`
  below `lg`, and to `lg:grid lg:grid-cols-[1fr_auto_1fr]` above it. The
  `1fr` side columns keep the nav centered the way three equal columns did,
  and it no longer overlaps them when space runs short.
- The nav is `overflow-x-auto` at every width. It bleeds to the screen edges
  below `lg` (`-mx-3 px-3 w-[calc(100%+1.5rem)]`).
- **Centering the active link:** `src/components/useKeepActiveInView.ts`
  takes a ref, a selector and a key. When the key changes, it centers the
  first matching child in the strip using bounding rects. It skips strips
  that don't overflow. The header passes `[aria-current="page"]` and the
  pathname.
  - `NavLink` sets `aria-current`. It doesn't add an `active` class when
    `className` is a function, which is how the header styles it.
- **Edge fades:** the `.nav-scroll` class in `index.css` applies a
  `mask-image` gradient whose stops come from two CSS variables. A scroll
  listener and a `ResizeObserver` in `AppHeader` set `data-fade-start` and
  `data-fade-end`, which switch those variables between 0 and 28px.

---

# Part 3: Layout-wide changes

- **`Layout` and the `AuthGuard` loading skeleton:** `main` padding is
  `px-3 py-4` on phones (`px-4 py-6` from `sm`), plus `min-w-0`.
- **`PageHeader`:**
  - Every control box is `max-w-full`, so the forms inside it wrap.
  - A fixed-width title box (`titleGrow={false}`) is full-width on phones and
    300px from `sm`.
- **iOS focus zoom:** below `sm`, inputs, selects and textareas get 16px
  text. Safari zooms in on focus for anything smaller. Checkbox, radio and
  range inputs are excluded.
- **`.scroll-row` utility** (in `@layer utilities` so variants work, e.g.
  `max-sm:scroll-row`): `overflow-x: auto`, no scrollbar, children don't
  shrink.

---

# Part 4: Page-by-page

## Stats

- **Tab row:** one row that scrolls sideways on phones
  (`max-sm:scroll-row`). It still wraps from `sm` up. The selected tab is
  kept in view with the same hook (`aria-pressed` on each tab).
  - The underline's `-mb-px` overlap now applies only from `sm`, because a
    scroll container clips it. On phones the underline sits 1px above the
    border line.
- **Recent maps (Overall):** on phones the opponent goes under the map name.
  Before, it was squeezed to nothing. The score and date don't wrap or
  shrink.
- **When we win / When we lose:**
  - Map rows stack the same way. Their "vs. opponent · date" text had been
    squeezed to 0px.
  - Series rows stack the name, date and map icons.
  - "avg rank" stays on one line.
- **Examine closer:**
  - **Scoreline filter:** below `sm` the card wraps instead of clipping its
    By map / By series toggle. From `sm` up it's still one row that never
    wraps.
  - **Round timeline:** below `sm`, each round gets a 52px column
    (`min-w-[calc(var(--cols)*52px)]`, with `--cols` set to the column count)
    and the timeline scrolls sideways. The check and X buttons are about 36px
    instead of about 10px. From `sm` up it still fits the card. The half-time
    and OT dividers are positioned by percentage inside the same wide
    element, so they stay in place.
  - The OT buttons can wrap.
  - Map rows in the matching list stack the map name and date on phones.
- **Round%:**
  - **Filter rows:** the label column is 4.25rem with an 8px gap on phones
    (5.5rem and 12px from `sm`). That frees enough width for the Maps
    picker's 192px minimum.
  - **Segmented controls** (`flex-wrap`): a button that doesn't fit moves to
    a second row instead of being cut off, e.g. "First death" under "Any /
    First blood".
  - **XvX:** the row wraps, and the player picker has an 8rem minimum, so it
    drops under the two count dropdowns instead of shrinking to nothing.
  - **By map:** smaller gaps and columns on phones, so the win/total counts
    fit on screen.
  - **Matching rounds:** on phones the map, opponent and round list stack.
    The score and date don't wrap.

## Series

- **Series list:** the New series form wraps (via `PageHeader`).
- **Series detail:**
  - The Format / Series date / Scouting report row wraps.
  - Compare-to scrolls sideways.
  - **Maps to play:** the row wraps. The "We start Attack/Defense" badge
    drops under the description (right-aligned) when there's no room. Before,
    it squeezed the description into a one-word-wide column.
- **Status badges** ("Series won 2–0" and the list's "Won 2–0") never wrap.

## Edit map

- **Rounds editor:** the grid is `grid-cols-1 md:grid-cols-2`. Each half, and
  the overtime block, has an `overflow-x-auto` wrapper around a `min-w-max`
  list, so a half's rows scroll sideways together instead of one by one. The
  rows' own `overflow-x-auto` is still there but never kicks in.
- The OT buttons can wrap.

## Scores on one line

`whitespace-nowrap` (and `shrink-0` where the score sits in a flex row) on
every map or series score:

- Recent maps
- When we win/lose (map and series rows)
- Examine closer's matching list (map and series modes)
- Round% matching rounds
- Series list tiles and rows
- Series detail map cards
- Series status badges
- The tracker.gg import preview

The scouting map table was already fine, because `.table-cell` is nowrap.

## Already fine, left alone

- Every table scrolls sideways in its own `overflow-x-auto` card: the player
  scoreboards (Stats, Series detail, Scouting report, Edit map), Maps,
  Agents' win/pick rate grids, and Players.
- Heatmap, Scouting, Scouting report and Roster stack cleanly.

---

## Verifying

`npm run build` (`tsc -b`) is clean (the chunk-size warning was already
there).

Every page was screenshotted with Playwright in guest mode at 390×844
(portrait) and 844×390 (landscape), both as touch devices, plus 1100 and
1440 desktop. The headers at 1100 and 1440 were compared against `main`.
Pages covered:

- the five Stats tabs
- Maps, Heatmap, Agents, Players
- Series, Series detail, Edit map
- Scouting, Scouting report, Roster

The script also checked each page for two kinds of problem, and at the end
found neither in either orientation:

- content wider than the screen
- boxes that cut off their content (as opposed to scrolling it), apart from
  normal "…" truncation

The images and a side-by-side gallery are in `mobile-samples/app/`
(gitignored).

**Worth a pass on a real phone:**

- **Top bar:** swipe the strip, tap through every page, and check that the
  current page stays centered and the edges fade.
- **Stats:** swipe the tabs, and pick Progression from the far end.
- **Examine closer:**
  - Mark a few rounds on the timeline, including past round 12, and check the
    half-time divider.
  - Add an OT pair.
- **Round%:** tap First death and Not traded after they wrap, and open the
  Maps and XvX pickers.
- **Edit map:** scroll a half sideways and check that all its rows move
  together.
- **iPhone Safari:** focus a text box and a dropdown; the page shouldn't zoom.
- **Version chip:** reads **v1.6.0**, with four plain bullets.

---

## Things to flag

- **Heatmap sample is empty.** The guest sample data has no kill locations,
  so the Heatmap screenshots show the empty state on every map. That isn't a
  layout problem.
- **Series list is very long on phones.** The veto map tiles go to two per
  row, so 20 series make a page of roughly 14,000px. Three or four tiles per
  row on phones would roughly halve it.
- **The Round% Maps picker dropdown** is a fixed 288px panel anchored to the
  left of its button. On a narrow phone it could poke slightly past the right
  edge when open. Not checked with the dropdown open.
- **The Stats tab underline sits 1px higher on phones** than on desktop (see
  Part 4). Not visible at normal zoom.
- **The header nav scrolls at every width.** At `lg` and up it's
  `overflow-x-auto` too, so on a narrow desktop window (around 1024px) with
  the Admin link it would scroll instead of overlapping the sides. That's an
  improvement, but it's a change.
