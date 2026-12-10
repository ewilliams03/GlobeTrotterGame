# Trotle

Daily geography games at https://playtrotle.com. Pushing to `main` deploys the live site (Vercel), so treat every push as a release.

## Before every push to main

1. Run the **qa-reviewer** agent on the change (`.claude/agents/qa-reviewer.md`). Fix anything it marks as blocking; tell the owner about the rest.
2. If the change adds or changes a feature, make sure a Playwright test in `tests/` covers it.
3. Push. The git pre-push hook (`.githooks/pre-push`) runs `npm test` (build, puzzle checks, type-check, laptop + iPhone browser tests) and stops the push if anything fails. Never skip it with `--no-verify` unless the owner asks.

## Commands

- `npm run dev`: local dev server.
- `npm test`: build, then laptop + iPhone browser tests against the local build.
- `npm run test:live`: the same tests against the live site (read-only; analytics and feedback are blocked).
- `npm run test:report`: open the last test report.
- `npm run validate`: check the puzzle banks.

## Rules

- Strict CSP: no inline scripts or styles, no third-party hosts.
- No em dashes in user-facing copy.
- Fact or Fib fibs are false claims about the round's own country and never name another country.
- Never change the HKDF salt `globetrotter-games` in `api/_lib/auth.js` (it would log everyone out and lose every account's email).
- Secrets live only in Vercel env vars; never print, copy or commit them.
