# Timer UI overhaul: design (approved in chat, 2026-12-22)

**Why:** the timer should be good enough to replace csTimer or Twisty Timer every day, and good
enough to share in Facebook cubing groups without embarrassment.

**Goals**

- Desktop (from 1024 px): icon rail, big timer, right-hand session panel (stats, solves), trend graph and
  scramble drawing, all on one screen without scrolling.
- Navigation uses the desktop rail or phone tabs, with one theme picker and no drawer. Legal links
  live in Timer settings and non-timer page footers. Tapping scramble text opens the large scramble dialog.
- Phone: no scrolling on the timer; bottom tabs (Timer, Solves, Stats); most of the screen is the pad.
- While solving only the time shows. It glides to the middle of the screen, and back after the stop
- Solve details: scramble, drawing, +2/DNF, delete, copy. Average details: copy as text.
- Dark by default, one accent, all existing themes kept.
- Settings: timer size, scramble size, hold time, keyboard shortcuts.
- Import csTimer and Twisty Timer exports. Importing twice adds nothing the second time.
- Stats stay fast at 10,000 solves. Facebook link preview.
- Ranks and Store leave the menu until ready (routes stay). "Me" shows only when login works.

**Non-goals:** smart cubes, Stackmat, PWA install, new account or leaderboard features,
opening the site to search engines.

**Approaches:** (1) full overhaul of the timer around the existing logic, plus import: picked.
(2) UI only: rejected by the user, cubers would lose old solves. (3) Restyle the centred column:
does not solve wasted space or hidden solves.

**Builder's calls**

- Shortcuts all use Alt, so a key slammed to stop the timer can never delete a solve.
- Imported solves are marked `import` locally and sent to the server as `manual`, so they can
  never count as ranked timer solves.
- csTimer stores raw time plus penalty; Twisty Timer's time already includes the +2.
- Unsupported puzzles and trainers are skipped and named in the import summary.
