export type ChangelogEntry = {
  version: string;
  /** Release date as an ISO `YYYY-MM-DD` string. */
  date: string;
  title: string;
  /** One line per change. Wrap text in {{double braces}} to show it in gold. */
  changes: string[];
};

/**
 * Format a release date for display. The `T00:00:00` suffix forces local-time
 * parsing. A bare `YYYY-MM-DD` is read as UTC, which renders a day early in
 * any negative-offset timezone.
 */
export function formatReleaseDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

// Newest first.
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.6.1',
    date: '2026-12-14',
    title: 'Make it yours',
    changes: [
      'Click your name in the top bar for Settings, now with an Appearance and Layout tab saved to your account: pick your flair and best-stat colors, turn on colorblind-friendly colors, compact tables, the hover crosshair or the ? help tips',
      'Choose which stats show anywhere on the site (this replaces the Players table\'s column menu), show only maps in the current or a hand-picked map pool, leave substitutes out by default, and set a default series format and date range',
      'Loads much faster, especially on phones: data arrives compressed, images are a fraction of their old size, and each page loads only when you open it',
      'New tools: search everything with Ctrl/Cmd+K, save filters as named views, copy a link or copy scoreboards and scouting summaries as images, and compare a player with a teammate or another period on the Players page',
      'Deleting shows an Undo button for a few seconds, confirmations are in-app dialogs instead of browser pop-ups, a failed save offers Retry, and ? help tips open on tap on phones',
      'Fixes: overtime rounds count on the side you actually played, accepting a higher-role invite promotes you, dates no longer jump to tomorrow in the evening, names can\'t be blank, a map with no round results shows its typed score, tied maps rank equally, and an unreadable scouting match is skipped and noted instead of stopping the upload',
    ],
  },
  {
    version: '1.6.0',
    date: '2026-12-09',
    title: 'Works on phones',
    changes: [
      'The site now fits a phone screen: pages stack into one tall column instead of shrinking to fit, so no more pinch-zooming',
      'On phones the top bar splits into two rows, with the page links on a strip you swipe sideways. The page you are on stays scrolled into view',
      'Stats tabs, scoreboards, wide tables, round-by-round rows and the Examine closer round timeline (now with much bigger buttons) swipe sideways on phones',
      'Round% filters and map lists are tightened to fit a phone, scores always stay on one line, and tapping a text box on an iPhone no longer zooms the page in',
    ],
  },
  {
    version: '1.5.0',
    date: '2026-12-09',
    title: 'Color by time, traded openers, filters that follow you',
    changes: [
      'Heatmaps (main and scouting): new Color by time option paints points and heat from bright red at 0:00 to blue at the latest point, with a legend on the map. The round time slider locks to the full round while it is on',
      'Stats → Round%: filter First blood / First death by whether it was traded. The filters are now grouped into three boxes (Round, First blood / death, Player actions) that light up when in use, with an × to clear any single filter',
      'Roster, map, series, date range and agent filters now carry over when you switch between Stats, Maps, Heatmap, Agents and Players in the top bar',
      'Maps tab: the best value in each stat column is in gold. Agents tab: Best duos no longer spill out of their box',
    ],
  },
  {
    version: '1.4.1',
    date: '2026-11-26',
    title: 'Trade stats, filter fixes, scouting heatmap by player',
    changes: [
      'New trade stats from tracker.gg imports (traded within 5s): FD traded%, FB traded%, Death trade% and Kill trade%. Find them in Engagements, scoreboards, the Players, Maps and Agents tabs, Examine closer, Progression and scouting reports',
      'Players tab: hover headers for stat descriptions, hide columns with the gear, click a Best map to open those games in Stats, plus a Reset filters button and a cleaner layout',
      'Scouting reports: with a map picked, click a player on the scoreboard to see only their kills and deaths on the heatmap',
      'Filters fixed: the date range now applies to everything on the Stats, Agents and Maps tabs, and scoreboards only show players who played in the filtered maps',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-11-24',
    title: 'Scouting rework, VLR rating, ability usage, Hush',
    changes: [
      'Scouting reports rebuilt: paste the opponent’s Riot IDs, run the generated script on their tracker.gg pages and upload the files. The report fills in their map record, round and pistol win rates, comps, a player scoreboard, a per-map heatmap and ability usage, plus a Notes section',
      'Older scouting reports stay as they were',
      'New VLR rating (an estimate of vlr.gg’s Rating 2.0, {{credit Gabraf}}) next to ACS everywhere ACS shows up: the player stats tables, the Players and Agents tabs, the Maps tab, the stats tabs, and the tracker.gg import preview. Maps imported from tracker.gg get one, including ones imported before this update; maps entered by hand show a dash',
      'Ability usage: each map on a series page now lists every player’s C / Q / E casts per round and ultimate casts. The Players tab (per agent) and Agents tab show the same as averages, with the ultimate as casts per map. Hover an ability icon for its name and exact counts',
      'Hush added: she’s in the agent pickers and filters, with her icon and ability icons',
      'KAY/O now shows as KAY/O with the right icon everywhere, including maps imported from tracker.gg. Maps and scouting reports saved under the old “Kayo” spelling are merged in automatically',
      'Fixed tracker.gg matches that report 0 ADR for every player. ADR and damage delta are now worked out from the round-by-round damage instead, for new imports and for maps already imported',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-10-27',
    title: 'Heatmap overhaul',
    changes: [
      'Heatmap player, agent, and class filters now accept multiple selections',
      'With points shown, hover any dot for its agent, player, side, round time, pre/post-plant, which way they were facing, and who they fought. The opponent appears as a black dot on the map',
      '"After spike plant only" is now a Both / Pre-plant / Post-plant selector',
      'Hovering a dot also shows the date and series it came from',
      'New Invert option: shows where enemies stood when kills happened, instead of where your players stood',
      'Filter to rounds where the spike was planted on a particular site, with A/B (or A/B/C) toggles for the current map',
      'All the heatmap filters now sit in one panel beside the map, so the map takes up less room',
      'Round%: new XvX filter. Pick how many of us and how many of them were alive (1–5, or X for any) to see how often we win rounds that reached that layout, like 3v3 or 2vX. Pick players to require that they were among the ones alive',
      'Stats where higher is worse now color the right way: a rise in first deaths or plant allowed % shows red, and plant allowed % itself is colored green when low',
    ],
  },
  {
    version: '1.2.1',
    date: '2026-10-01',
    title: 'Map pool autofill',
    changes: [
      'New series start with the map pool from your most recent series already filled in, so you only need to swap the maps that rotated',
      'On a series, "Import from tracker.gg" is now the primary button above "Fill in stats"',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-09-23',
    title: 'Round% and stat fixes',
    changes: [
      'Added a Round% tab to Stats: filter rounds by side, first blood/first death, map, spike plant (and site), multikills, kills, deaths, and assists, and see what share of those rounds we win',
      'Kill/death/assist/multikill and plant-site filters read the round-by-round detail stored with tracker.gg imports',
      'Tracker.gg imports no longer count 2k rounds as multikills. MK is now rounds with 3+ kills',
      'Corrected MK on games already imported from tracker.gg',
      'Maps: Ban% and Opp Ban% are now the share of series in which the map was banned, not the share of that team\'s total bans',
    ],
  },
  {
    version: '1.1.1',
    date: '2026-09-15',
    title: 'Public landing page',
    changes: [
      'Added a public landing page with About, Privacy, and Terms pages',
      'Moved the guest sample-data button onto the landing page',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-09-09',
    title: 'Heatmaps, staff roles, and invites',
    changes: [
      'Added a full Heatmap page for visualizing player and team positioning across maps',
      'Added a staff account role with elevated permissions',
      'Added invite-based sign-up so new users can join a team roster',
      'Backend data now persists to Postgres via Prisma instead of local JSON',
      'Renamed the app and refreshed the header title',
      'Added this menu!',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-09-02',
    title: 'Initial Release',
    changes: [],
  },
];
