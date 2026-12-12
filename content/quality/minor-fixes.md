# Minor fixes

The overnight fixer (scheduled task `trotle-minor-fixes`, 5:30am daily) takes the top open items here, fixes at most two per run, and ships them through the qa-reviewer and the test gate. Anyone (the owner, the qa-reviewer, the health check, Duet via the backlog) can add a line.

Only small, safe changes belong here: a layout glitch, a wording fix, an accessibility label, a missing test. Anything that changes how a game plays, touches accounts, sign-in, emails or puzzle banks, or needs a design decision goes to the owner instead.

Format: `- [ ] what is wrong, where (file or page), how to tell it's fixed` . The fixer ticks `[x]` and adds the commit hash.

## Open

- [ ] Profile "fun fact" box counts emoji as two characters, so the limit cuts some facts short (src/account/*, maxLength). Fixed when an emoji-heavy fact can use the full stated limit and the server still accepts it.

## Done

- [x] Flag Forge tool tabs: the Layout / Colours / Symbol tabs need full tab markup (role=tabpanel with aria-labelledby, aria-controls on each tab) so screen readers announce them (src/games/flag-forge/main.ts, games/flag-forge/index.html). Fixed when an axe check on the page shows no tab errors. (commit df0e5bc)
- [x] How to play sheet on old iPhones without dialog.showModal(): falls back so it still opens (src/shared/nav.ts). Fixed when a test with showModal removed still opens and closes the sheet. (commit df0e5bc)
