# Growth lead notes

Memory between runs. Read at the start of every run; update and commit at the end.

## Where things stand (December 2026)

- Measurement is live: tagged links (`npm run link`), first source per visitor (outside the EU/UK),
  day-1 and day-7 return and sign-ups per source in the dashboard's Outreach table.
- Retention features: streaks, evening push reminders (anyone, including guests), friends with
  nudges, opt-in streak and news emails (need `MAIL_ADDRESS` set in Vercel before any send).
- Email list: Resend segment "Trotle news" (`8f740fb6-a2e7-49a2-87ae-18d9a753444a`). The owner
  approves every broadcast.

## Timeline (from the owner, 14 Dec 2026)

- The owner plans to **finalize the game by New Year's** and **start social media and mass outreach
  in January 2027**. Until then, retention fixes (new players finishing a full game and coming back)
  matter more than reach: every January visitor should land on the best first experience.

## Game order: fixed (owner's request, 14 Dec 2026)

Outline Drop, Rank the World, Mystery Passport, Fact or Fib, Country Craft, Flag Dash, Countrygories,
Globe Links, Flag Forge. The owner asked for the best first game on top and the order kept there, so
don't reshuffle it on the weekly run; propose a change to the owner instead. `tests/first-game.spec.ts`
keeps index.html and `POPULAR` in step.

Why Outline Drop leads: tap only, no clock, no typing; the first success (pick the outline of a
named country from four) comes within seconds; three short rounds with partial credit, so nobody
leaves on zero. Its average with today's 4 players was about 90% (above the 55-75% sweet spot;
newcomers should land lower). Rank the World (about 72%) and Mystery Passport (about 70%) sit in
the sweet spot and follow it. Flag Dash moved to 6th: timed, typing, and obscure flags.

## Data access problems (14 Dec 2026)

- `ADMIN_KEY` in the main checkout's `.env.local` is refused by /api/stats (401, tried three times).
  The owner needs to copy the current value from Vercel into `.env.local`. Until then: no starts,
  views, average times, sources or retention numbers.
- Vercel Web Analytics is not enabled for the project, so it can't stand in.
- The public `/api/account?a=daily` gives today's score spread per game (5% buckets), nothing older.
- There is no "start" event at all: finish rate per game can't be measured even with the key
  (only page views of /games/<id> vs finishes). Worth adding (see Ideas).
- No Google Drive search tool in this session, so the Trotle backlog doc couldn't be opened.

## Experiments

| Week | Change | How we measure | Result |
|---|---|---|---|
| 14 Dec | Game order fixed with Outline Drop first (was Flag Dash); Play now and Up next follow. Commit fd6eac3. | Finishes per player per day (games / players), Outline Drop finishes, day-1 return of new visitors, vs the week of 7 Dec. | Baseline 14 Dec (public spread, to 5pm ET): Flag Dash 10 finishes, every other game 4. |
| 16 Dec | Flag Dash opens with 5 well-known flags (30 on 16 Dec; 28 from 17 Dec, without Australia and Italy, which get mixed up with New Zealand, Mexico and Ireland); "Skip it. Skips cost nothing." on the start screen and "Type the country's name, or Skip it." on the first flag. Commit fd6eac3, live 14 Dec 17:40 ET; follow-up fixes the laptop message line (Flag Dash and Countrygories messages never showed on laptops before). | Share of Flag Dash finishes naming 0 flags (bucket 0 of the public spread, and grades in /api/stats) and its average score. | Baseline 14 Dec: 6 of 10 finishes named 0 flags; average about 20% (about 46% without the zeros). |

## Subreddits

What each one thinks of us, rule quirks, best days and times.

## Ideas queued

The live list is the **Trotle backlog** Google Doc (Build requests), kept by Claude Duet. Seeded with:
- A better share card: the result picture people post (how daily games spread).
- "Daily trot": play all nine games in one go, one result to share.
- Teacher angle: a "classroom" page with the week's puzzles.
- Share text A/B: lead with the streak vs the score.
- First-visit hint on Globe Links (the hardest first game).
- (14 Dec) A per-game "start" count in analytics (aggregate only), so finish rate = finishes / starts.
- (14 Dec) After a first-ever finished game, offer the next game by name and length, then the
  evening reminder; measure day-1 return of first-time visitors.
- (14 Dec) Puzzle request for the question master: Outline Drop's first country each day should be
  a well-known one through January, now that it is everyone's first game.
- (14 Dec) Claude Duet asked (via the owner) to research how other daily games keep new players.

## Weekly numbers

| Week of | Daily finishers (avg) | Day-7 return | Sign-ups | Reminder opt-ins | Email opt-ins |
|---|---|---|---|---|---|
| 14 Dec (one day, public spread only; stats key refused) | 10 Flag Dash finishes, 4 for each other game | n/a | n/a | n/a | n/a |
