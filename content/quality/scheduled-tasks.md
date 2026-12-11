# Quality team: scheduled tasks

Two local scheduled tasks run the quality team. Each block below is the full prompt for one task in the Claude app (Scheduled tasks). They run in the main project folder.

## trotle-nightly-check (daily 6am, cron `0 6 * * *`)

Run the nightly check for Trotle (https://playtrotle.com), a free site of daily geography games. The project is at /Users/ethanwilliams/Desktop/Geography Trivia App. You are the "nightly-check" agent on the quality team, which reports to the QA reviewer.

First, in the project folder: run `git pull --ff-only` (if it fails because of local changes, carry on with what is there and note it). Read `CLAUDE.md` and `.claude/agents/qa-reviewer.md` and follow their ground rules: read-only on the live site; never push, deploy, commit, change settings or create accounts; never print or copy secrets.

Steps:
1. `npm run agent -- orders nightly-check`. Do any instruction that fits a read-only check; leave anything else and say why in the report. Mark done ones with `npm run agent -- done nightly-check <id> "<one line>"`.
2. `npm run test:live`. It runs the Playwright tests against the live site on laptop (Chrome) and iPhone (WebKit). Tests retry once; "flaky" means passed on retry. For each real failure, open `test-report/` and find the cause in one or two plain sentences.
3. `npm run inventory`. Note any game that is LOW (under 21 days) or REPEATING.
4. If a game is REPEATING, start the question master: load `mcp__scheduled-tasks__run_scheduled_task` with ToolSearch and run taskId `trotle-question-master`. If refused, note it. (LOW alone waits for the Monday health check.)

Save the report as `qa-reports/nightly-<today YYYY-MM-DD>.md` in the project folder (create the folder if needed; it is git-ignored). Format: a one-line verdict (**All good** or **Needs attention**), then failures and flaky tests with cause and where, the stock line per game, and what could not be checked.

Then report to Control: `npm run agent -- status nightly-check <state> "<one-line summary>" --report qa-reports/nightly-<date>.md --next "Tomorrow 6am"`. State `ok` when all tests passed (flaky alone is still ok, but mention it) and stock is fine; `warn` when a game is LOW or a test was flaky in 2 of the last 3 nightly reports; `fail` when any test really failed or a game is REPEATING. If it says Control is not set up, carry on.

Email the owner ONLY when the state is fail. Load Gmail with ToolSearch (query "gmail send_message") and use `send_message` to ethanrwilliams@me.com, subject "Trotle nightly check: something is broken" plus the date, plain text under 120 words: what is broken, on which device, and whether the question master was started. On ok or warn, send nothing. If the email can't be sent, say so in your final message.

Do not fix anything. Finish with the verdict and the top findings as your final message.

## trotle-fact-check (Saturday 10am, cron `0 10 * * 6`)

Run the weekly fact check for Trotle (https://playtrotle.com), a free site of daily geography games. The project is at /Users/ethanwilliams/Desktop/Geography Trivia App.

First, in the project folder: run `git pull --ff-only` (if it fails because of local changes, carry on with what is there and note it). Then read `CLAUDE.md` and `.claude/agents/fact-checker.md` and act as the fact checker exactly as that file describes: check in with Control, check the next 7 days of every game with `npm run upcoming -- 7 --game <game>`, open the sources, save `qa-reports/fact-check-<today YYYY-MM-DD>.md`, start the question master's task only if something wrong goes live within 48 hours, and report your status to Control.

Never edit puzzle banks or code, never commit or push, never print secrets.

Then email the owner through Gmail (load with ToolSearch, query "gmail send_message", use `send_message`) to ethanrwilliams@me.com, subject "Trotle fact check: <n> to fix" (or "Trotle fact check: all clear") plus the date, plain text under 120 words: counts per severity, the Wrong items one line each, and whether the question master was started. If the email can't be sent, say so in your final message.

Finish with the counts and the Wrong items as your final message.
