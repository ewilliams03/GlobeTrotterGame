# Trotle

Daily geography games at https://playtrotle.com. Pushing to `main` deploys the live site (Vercel), so treat every push as a release.

## The team (agents in `.claude/agents/`)

- **qa-reviewer**: bug finder and code reviewer. Reviews every code change before it ships and runs the Monday health check.
- **question-master**: owns every daily puzzle and keeps 60 days of stock (`npm run inventory`). Runs every Sunday, and whenever the health check finds a game below 21 days. Publishes his own content.
- **Claude Duet** (outside this repo, brief in `content/growth/duet-brief.md`): head of growth. Owns outreach, the daily Reddit kit from 17 Dec 2026, the hook calendar and pitches, reads the stats, and hands build and puzzle requests to the agents here through the **Trotle backlog** Google Doc. Drafts only; the owner sends.
- **growth-lead**: the growth engineer. Ships the backlog's build requests as small experiments and writes the Tuesday report. Grows daily players who finish a game. Reads the dashboard's Outreach and retention numbers, ships small site experiments through the gate below, emails a daily Reddit kit (the owner posts it) and a Tuesday report. Drafts news emails in Resend for the owner to send. Never posts, sends or edits puzzles himself. Notes and Reddit log live in `content/growth/`.

Weekly reports are emailed to the owner at ethanrwilliams@me.com from the connected Gmail.

## Before every push to main

1. For code changes, run the **qa-reviewer** agent on the change. Fix anything it marks as blocking; tell the owner about the rest. Content-only changes by the question master skip this step: his fact check plus the gate below cover them.
2. If the change adds or changes a feature, make sure a Playwright test in `tests/` covers it.
3. Push. The git pre-push hook (`.githooks/pre-push`) runs `npm test` (build, puzzle checks, type-check, laptop + iPhone browser tests) and stops the push if anything fails. Never skip it with `--no-verify` unless the owner asks.

## Commands

- `npm run dev`: local dev server.
- `npm test`: build, then laptop + iPhone browser tests against the local build.
- `npm run test:live`: the same tests against the live site (read-only; analytics and feedback are blocked).
- `npm run test:report`: open the last test report.
- `npm run validate`: check the puzzle banks.
- `npm run inventory`: days of puzzles left per game.

## Rules

- Strict CSP: no inline scripts or styles, no third-party hosts.
- No em dashes in user-facing copy.
- Fact or Fib fibs are false claims about the round's own country and never name another country.
- Never change the HKDF salt `globetrotter-games` in `api/_lib/auth.js` (it would log everyone out and lose every account's email).
- Secrets live in Vercel env vars (the owner may also put `ADMIN_KEY` in the git-ignored `.env.local` for the question master and growth lead). Never print, copy or commit them.
- Growth data stance: measure where players come from and whether they return (visitor ID outside the EU/UK, aggregate counts only), never sell or share player data. Emails, reminders and friends are opt-in. Nothing public (posts, broadcasts) goes out without the owner pressing the button.
