# Algorithms and practice: design (approved in chat, 2026-12-25)

**Why:** Twisty Timer and csTimer let cubers look up and drill algorithms. SlowCubers has neither.

**Goals**

- A library of 3x3 cases, grouped by set, each with a picture and up to 4 algorithms.
- A practice timer: pick a set or some cases, get a scramble that gives one of them, time it.
- Works offline, phone first. Practice never touches normal solves, averages, PBs, sync or ranks.

## Sets

| Set | Cases | First version |
|---|---|---|
| OLL | 57 | yes |
| PLL | 21 | yes |
| F2L (front-right slot) | 41 | yes |
| 2-look OLL | 10 (3 edge + 7 corner) | yes: beginners start here, and it adds little |
| 2-look PLL | 6 (2 corner + 4 edge) | yes, same reason |
| COLL, 2x2 (Ortega, CLL), other F2L slots, ZBLL | | later |

Also later: own algorithms, "learned" marks, syncing practice times between devices.

## Pages and navigation

- `/algs`: set tabs (OLL, PLL, F2L, 2-look), then a grid of cases by group. A case opens in the
  existing `Modal`: picture, algorithms, own times for it, and a "Practice this case" button.
- `/practice`: choose cases (whole set, group or single ones), then the timer.
- New **Algs** tab between Stats and Ranks. That makes six tabs for members on a phone, 60 px each at
  360 px wide. The alternative is a button in the timer header: less crowded, but easy to miss.
- The set goes in the query (`/algs?set=pll`), not the path: the offline shell links its files from the
  top level, so deeper pages cannot open offline (`src/service-worker.ts`). Both pages and their
  `__data.json` join the offline lists.

## Practice

- Reuses `TimerPad` and `ScrambleBox`. No inspection. The scramble drawing is hidden, as it would give
  the case away; the case and its algorithm show after the solve, or earlier with "Show case".
- Cases come in shuffled rounds: each picked case once before any repeats.
- Hint on the page: scramble with your last-layer colour on top. Pictures show yellow on top.
- Times per case: count, best, mean, last Ao5. The last one can get +2, DNF or be deleted.

## Scrambles

1. Build a random state that has the case. OLL: random permutation. PLL: exact case. F2L: the other
   slots and the cross solved, last layer random. 2-look: the later step random. Always a random turn
   of the top layer.
2. Solve that state with a two-phase solver and show the inverse. The scramble is then an ordinary one
   of about 20 moves, not the algorithm backwards.
3. Before it is shown, apply it in our own cube model and check the case. A wrong one is never shown.

Solver: **min2phase.js**, vendored and run in a worker. Its README offers GPL-3.0 or MIT, and reports
150 to 350 ms to start and about 2 ms per solve on a desktop. Measured here in Node: 120 to 160 ms and
about 0.5 ms per scramble; phones are not measured yet.
Alternative: expose the solver already inside `tnoodle-rs`. That is one solver less in the app, but
needs a change and a new release of that repository first.

## Where times are saved

A separate IndexedDB database, `slowcubers-practice` (one per account, like the solves). Times made
logged out move to the account at login. No server change and no migration.

- `SyncClient` reads only the solves table, so practice cannot reach the server, PBs or ranks.
- Not a new `source` value: that enum is also in Postgres, and every stat would need a filter.
- Not a new table in the solves database: raising its version closes it in tabs still running the old
  app, which could lose a real solve.
- The cost: practice times stay on the device.

## Data, pictures and licences

- **OLL and PLL:** from Twisty Timer (GPL-3.0, which may be combined with AGPL-3.0).
- **F2L:** from `@moishy/algsets` (MIT). Its author says the F2L list was scraped from SpeedCubeDB. That
  site refused our automated reads, so its terms are unknown. If that is not acceptable, we search for
  our own F2L algorithms with a solver: clean origin, but possibly less finger-friendly.
- Credits for all three projects go in `NOTICE`.
- **Pictures:** SVG drawn by us from the cube model. No outside images, so picture and algorithm
  cannot disagree.

## Tests

- Unit, for every algorithm: it solves its case and keeps the rest solved. Every set has the right
  number of cases, all different. The lists are also compared with every
  possible last layer and pair placement, counted by the tests themselves.
- Unit, for every case: many scrambles, each giving that case.
- Component: case grid, case dialog, picker. E2e: pick a case, time it, see it saved; normal solves
  unchanged; offline; phone and desktop; axe.

## Order of work

In a worktree on `feat/algs`, as `+layout.svelte` has uncommitted changes in the main checkout.

1. Cube model, data and their tests.
2. Scrambles and their tests.
3. Library page and navigation.
4. Practice page and storage.
5. Offline, e2e, axe, `NOTICE`, review.
