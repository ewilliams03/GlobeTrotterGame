# Minor fixes

The overnight fixer (scheduled task `trotle-minor-fixes`, 5:30am daily) takes the top open items here, fixes at most two per run, and ships them through the qa-reviewer and the test gate. Anyone (the owner, the qa-reviewer, the health check, Duet via the backlog) can add a line.

Only small, safe changes belong here: a layout glitch, a wording fix, an accessibility label, a missing test. Anything that changes how a game plays, touches accounts, sign-in, emails or puzzle banks, or needs a design decision goes to the owner instead.

Format: `- [ ] what is wrong, where (file or page), how to tell it's fixed` . The fixer ticks `[x]` and adds the commit hash.

## Open

Nothing open.

## Done

- [x] Flag Forge on phones: the Layout / Colours / Symbol tabs (games/flag-forge/index.html, #tool-tabs) can be tapped before the day's puzzle is in, and the tap does nothing. Ship them disabled and enable them next to Start over and Forge flag in src/games/flag-forge/main.ts. Fixed when the three tabs are in waitingButtons in tests/minor-fixes.spec.ts and it passes. (commit 778d285)
- [x] tests/board-sizes.spec.ts "Rank the World, touch, a quick swipe on a row scrolls instead of picking it up" is flaky on iphone (21 Dec: failed 1 of 8 runs on unchanged main, and blocked a push under heavy load). Work out whether the wait before the swipe can outlast the press-and-hold time on a slow machine, and make the test immune to that without weakening what it checks. Fixed when `--repeat-each=20 --retries=0` passes on iphone. (commit 26942c7)
- [x] Seven games wait for the day's puzzle before attaching listeners (country-craft, fact-or-fib, flag-forge, globe-links, mystery-passport, outline-sketch, rank-the-world). Check each games/<game>/index.html for buttons that are tappable before main.ts attaches their click handler; if any, ship them disabled and enable them after load, as Countrygories Start does now. Fixed when a test that holds the day's data shows those buttons disabled, then working. (commit 795ca3e)
- [x] Profile "fun fact" box counts emoji as two characters, so the limit cuts some facts short (src/account/*, maxLength). Fixed when an emoji-heavy fact can use the full stated limit and the server still accepts it. (commit bcda0f0)
- [x] tests/timed-games.spec.ts:46 taps #next once and can time out on a slow iPhone run (seen flaky twice). Give it the same "tap Next until the next country is up" retry that tests/country-craft.spec.ts got in 6c1f6ef. Fixed when `--repeat-each=5 --retries=0` passes on iphone. (commit 8b41d2e)
- [x] Live runs on 13 and 14 Dec: tests/phone-fit.spec.ts "countrygories: the whole game fits the screen at the start" failed three tries in a row on iphone (#guess-input never showed after tapping Start), then passed 6 of 6 on its own. Check whether tapping Start before the day's topic has loaded leaves a player stuck (on a slow connection); if so, keep Start disabled until the topic is in. If not, make the test wait for #topic before tapping Start. Fixed when the test passes `--repeat-each=10 --retries=0` on iphone against the live site. (commit 8b41d2e)
- [x] Countrygories on a small phone (iPhone SE) with the keyboard up: the suggestions open upward over the topic and the clock. In kb-open mode always open them below the box (src/games/countrygories/cg.css, the combo-list data-side rule). Fixed when an iPhone SE screenshot with the keyboard up shows the topic and the suggestions together. (commit 6dc4daf)
- [x] tests/wayfinding.spec.ts sets html.kb-open by hand, so src/shared/fit.ts itself never runs in CI (it skips when navigator.webdriver is set). Add a test that fakes window.visualViewport and a coarse pointer and checks kb-open turns on with the box focused and off when it loses focus. (commit 6dc4daf)
- [x] Flag Forge tool tabs: the Layout / Colours / Symbol tabs need full tab markup (role=tabpanel with aria-labelledby, aria-controls on each tab) so screen readers announce them (src/games/flag-forge/main.ts, games/flag-forge/index.html). Fixed when an axe check on the page shows no tab errors. (commit df0e5bc)
- [x] How to play sheet on old iPhones without dialog.showModal(): falls back so it still opens (src/shared/nav.ts). Fixed when a test with showModal removed still opens and closes the sheet. (commit df0e5bc)
