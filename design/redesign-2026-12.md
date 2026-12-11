# Trotle redesign, December 2026

The owner's brief: the app feels cheap. Make it feel like Instagram or Apple built it. Simple, obvious, calm, nothing jumps around. Less is more. Every decision serves retention: fewer taps to a game, fewer taps from game to game, a reason to come back tomorrow.

## Principles

1. **One job per screen.** Home is for picking a game. A game page is for playing. Profile is only the profile. Settings hold everything else.
2. **Nothing moves under your thumb.** No layout shift when data loads (reserve space), no page jump when a text box gets focus, inputs at least 16px so iOS never zooms, no scroll needed while a game is being played on a phone.
3. **Quiet chrome, loud content.** No uppercase mono labels except tiny dates and puzzle numbers. No decorative borders. Hierarchy comes from size and weight, not boxes. Cards only where a card is the right thing; never cards inside cards.
4. **One primary action per screen**, in signal orange. Everything else is ink on paper or a quiet grey button.
5. **Feels native.** 44px minimum tap targets, `:active` scale 0.97 on every pressable thing, 150 to 250ms ease-out transitions on transform and opacity only, `prefers-reduced-motion` respected, haptics through `src/shared/haptics.ts` on taps that change something.

## Tokens (already in `src/shared/base.css`, do not invent new colours)

- Surfaces: `--paper` (page), `--paper-2` (rows, inputs, quiet buttons), `--paper-3` (pressed, tracks). Lines: `--line`.
- Text: `--ink`, `--ink-2` (secondary), `--ink-3` (tertiary, captions).
- Action: `--signal` with `--on-signal` text. Only for the main action and the current tab.
- Game colours: `--route-1` to `--route-4` (fills, never text on paper; use `--text-1`, `--text-3`, `--text-4` for coloured text).
- Fonts: `--font-display` (Bricolage Grotesque) for headings and big numbers, `--font-body` (Instrument Sans) for everything else, `--font-mono` only for dates, numbers, timers.
- Radii: `--r-sm` 10px, `--r-md` 16px, `--r-lg` 24px. Easing: `--ease-out`.
- Type scale on phones: page title 28px/700, section title 20px/700, row title 17px/650, body 16px, caption 13px. Letter-spacing -0.02em on display sizes.
- Spacing rhythm: 4, 8, 12, 16, 24, 32, 48. Page side gutter 16px on phones.

## Shared components

- **Tab bar (phones):** Friends | Play | Profile. Play sits in the middle as a raised 58px orange circle, the focus of the bar. Hidden on game pages while playing (the game gets the whole screen; a back chevron in the top bar returns home).
- **Top bar:** 56px. Home: logo and name. Game pages: back chevron, game name with puzzle number under it, How to play (?) and sound buttons. Profile: name, and a small gear that opens Settings.
- **List row:** 64 to 72px, leading 44px rounded tile (icon, flag or avatar), title + one line of secondary text, trailing value or chevron. Rows sit on `--paper-2` grouped in one rounded block with 1px `--line` separators inset from the leading edge, like iOS Settings.
- **Sheet:** a `<dialog>` that slides up from the bottom on phones (rounded top corners, grab handle, close button), centred on laptops. Used for How to play, the country picker and a friend's profile.
- **Buttons:** `.btn` (48px pill). Primary `.btn-primary`. Quiet `.btn` on `--paper-2` without border.
- **Empty states** say what to do next and offer the button to do it.

## Copy

Short, plain, friendly. No em dashes anywhere. No "unlock", "level up", "crush". Sentence case. Numbers as digits.

## Pages

- **Home:** globe, "Trotle", one line, **Play now** (jumps straight into the most popular game not yet played today) and **Sign up** (signed-out only). Swipe up and the page snaps to Today: a progress strip of today's 9 games, the streak, and the game list in popularity order with each game's grade once played.
- **Game:** full screen on a phone; the board fits the viewport without scrolling. How to play opens as a sheet (automatically the first time someone opens that game). When the game ends: the result card (grade, score, streak), Share, then **Up next**: the next unplayed games as one-tap rows, so players move game to game without going home.
- **Profile** (`/account`): avatar, name and @username, a bio that is their favourite country's fun fact, stats (streak, games played, countries trotted), countries trotted shown as flags (tap Edit to pick from a searchable list), favourite country. Nothing else. A small gear goes to Settings.
- **Settings** (`/settings`, linked only from Profile and the footer): email, reminders, news emails, sound, sign-in methods (passkeys), export data, privacy controls, feedback form, About, Privacy, Terms, sign out, delete account.
- **Friends** (`/friends`): today's leaderboard of friends, search by username, invite by link (opens the share sheet, so Messages and contacts work), friend requests, tap a friend to see their profile (countries trotted, favourite country, fun fact, streak).
