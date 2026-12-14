# Question master notes

The question master's memory between runs. Read at the start of every run; update and commit at the end.

## Policies

- Stock target: 60 days ahead per game. Reorder point: 21 days. Measured with `npm run inventory`.
- Append only: never change entries for days already played or today.
- **Replays.** When a game ran dry, players were shown old days again (day % size). When restocking such a game, fill the gap up to and including *today* with exact copies of what was shown, and mark them in the file as `"replays": { from, to, of }`. Then today's puzzle doesn't change mid-day, the bank records true history, and cooldowns count from the real last appearance. The validator checks the copies are exact and skips freshness rules for them.
- **Cooldowns** (enforced by `npm run validate`, `COOLDOWN` in `scripts/validate-puzzles.mjs`):
  - Mystery Passport: a country may return after 30 days, with a completely fresh clue set (only the currency clue may stay the same). Reason: by Dec 2026 every suitable country had been used once, so "never repeat" was impossible.
  - Outline Drop: a country may return after 30 days (new decoys each time). The pool was widened from 93 to 141 countries.
  - Flag Forge: a flag may return after 45 days (raised from 16 on 10 Dec 2026 when the builder grew from 63 to 192 flags; see `content/flag-forge-builder.md`).
- **Same day across games:** a country is never the answer in both Mystery Passport and Outline Drop on the same day (validator). The planner also avoids Flag Forge and Fact or Fib overlaps where it can.
- **Flag Forge day rules:** no two flags built identically on one day and at most one coat-of-arms flag per day (validator). When planning, also never give two flags the same layout on a day, use at most one one-off shape a day, and avoid all three from one continent. Simplified likenesses are fine if layout, main colours and main symbol are right. Israel is not scheduled (missing from `src/data/countries.ts`, and its map point would mean picking a capital: owner decision). Afghanistan is left out (two flags in use, a political call).
- **Sensitive countries** left out of Mystery Passport new clues: Afghanistan, North Korea, Syria, Yemen, Iraq, Sudan, South Sudan, Russia, Ukraine, Cyprus, Somalia, Libya, Myanmar, Belarus (conflict or politics would make light clues awkward). Vatican City is out of Mystery Passport because it has no honest food clue. Fiji is out of Outline Drop because it straddles the 180th meridian and the shape breaks; Malta is out because at map scale its outline is a featureless blob.
- **Phrase clues** (shown as the "Greeting" stamp) for returning countries use "thank you" (the first visit used hello), or a fact about the language. Watch for language names that contain the country name (Luganda, Kinyarwanda, Tunisian Arabic, Jamaican Patois): the validator rejects them.
- **Fact or Fib house rule gap:** the validator only knows capitals listed in rank.json, so fibs like "Romania's capital is Budapest" slipped through. Read fibs by eye in the weekly audit; nationality words (Spanish, Portuguese) and "uses the euro" also break the spirit of the rule.
- **Fact or Fib cooldown:** a country returns after 30+ days with three fresh statements (not a near-repeat of its earlier ones, and not an echo of a Mystery Passport clue from the same fortnight). The pool is 179 countries (Afghanistan, North Korea, Syria, Yemen, Iraq, Sudan, South Sudan, Somalia, Libya, Myanmar, Belarus, Ukraine, Russia, Cyprus and Vatican City are left out of new days), so 36 days use a few countries twice, 30 days apart.
- **Fact or Fib fib variety:** avoid leaning on "has a coastline" and "became independent in" fibs; flags, capitals by geography, festivals, foods and number fibs read better. Never let the fib contradict a true statement the same country had on an earlier visit.
- **Countrygories:** a topic with `"from": N` only joins the draw from day N, so new topics never change days already generated. Extend `TOPIC_DAYS` in `scripts/banks.mjs` to restock.
- **Globe Links spacing:** the same link should not appear within 4 days, and a country should not star on consecutive days. Future days can be reordered (a scratch hill-climbing swap did this on 13 Dec).

## Weekly difficulty rhythm

Day 0 of the banks is Sunday 1 Nov 2026, so weekday = day % 7 (0 = Sunday). For the three-country games (Mystery Passport, Outline Drop, Flag Forge):
- Monday: easy, easy, medium (gentle start).
- Tuesday to Friday: easy, medium, hard.
- Saturday and Sunday: easy, hard, hard.
Tiers are hand-set by how well-known a country (or its shape, or its flag) is; they live in the planning script (see below).

## How the Dec 2026 restock was built

- Clues were drafted in a compact text format, then a checker fetched every source page (Wikipedia/Wiktionary API, cached) and flagged clues whose key words or numbers were not on the page. Flagged clues were re-read and fixed or rewritten.
- A planner picked each day's countries by tier, cooldown, least-recently-used and continent spread.
- Both scripts were scratch tools; if you need them again, rebuild them along the same lines (they were about 100 lines each).

## Open problems

- **Mystery Passport** has now used every suitable country once, and by early Feb 2027 almost all of them twice. Next restock (due about late Jan 2027) needs fresh third clue sets for returning countries, starting with those first played in Nov 2026.
- **Flag Forge** days run to day 104 (13 Feb 2027) and show all 191 schedulable flags once (Liechtenstein twice). Next restock reuses them, 45+ days apart. Ideas: show the "what is simplified" line (list in `content/flag-forge-builder.md`) under the real flag.
- **Globe Links** runs out on 27 Jan 2027 and crosses the reorder point around 6 Jan: restock it on the 3 Jan Sunday run at the latest (it has never been restocked by me; read README for its shape).
- Fact or Fib, Countrygories and Mystery Passport all end around 8 to 11 Feb 2027; plan a big restock for the 24 or 31 Jan run.
- Countrygories now has 31 topics. More ideas: borders India (needs care), coast on the Caribbean, island nations, double-landlocked.
- Older drafts in `content-staging/`: the `stockpile-*` files are fully used already (checked 10 Dec). Other drafts not yet checked.

## Run log

- 2026-12-09: notes created when the role was set up. No run yet.
- 2026-12-10 (weekly run, Thursday): Mystery Passport, Outline Drop and Flag Forge were REPEATING (3, 8 and 23 days). Restocked all three to 60 days (to 2027-02-07): 68 new Mystery Passport countries with sourced clues plus fresh clue sets for 108 returning ones; Outline Drop pool widened by 48 countries; 15 new Flag Forge specs. Rewrote 8 Fact or Fib fibs in the coming week (days 41-46) that named another country's capital, a nationality language or the euro. Replaced "never repeat" rules with cooldowns and added same-day checks. Stock after: Globe Links 48, Fact or Fib 27, Rank the World 67, Mystery Passport 60, Outline Drop 60, Flag Forge 60, Country Craft 31, Countrygories 27.
- 2026-12-10 (on request): Flag Forge builder upgraded from 63 to 192 flags (new layouts and symbols). Rescheduled days 41 onward (12 Dec 2026 to 13 Feb 2027) with the new flags, one new shape a day for the first two weeks; cooldown raised to 45. Flag Forge stock 66 days.
- 2026-12-13 (weekly run, Sunday evening): No game repeating or below 21 days. Restocked Fact or Fib (24 to 59 days, 36 new days, 180 rounds, every claim checked against its Wikipedia page by script plus by reading the matching sentence) and Countrygories (24 to 59 days; 9 new topics with "from": 66, TOPIC_DAYS 66 to 102). Audit: rewrote 12 upcoming fibs that leaned on a foreign language or the euro (days 48 to 64); reordered Globe Links days 44 onward so no link repeats within 4 days (Borders Germany had been on three days running). Replaced new facts that echoed Mystery Passport clues from the same weeks. Stock after: Globe Links 44, Fact or Fib 59, Rank the World 63, Mystery Passport 56, Outline Drop 56, Flag Forge 62, Country Craft 77, Countrygories 59. Control still not set up (no AGENT_KEY).
