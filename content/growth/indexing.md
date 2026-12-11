# Indexing: making sure search engines find playtrotle.com

**Who reads this:** the owner, once, for the setup; Claude Duet (head of growth), every Monday, for the checklist.

**The goal:**
- Google and Bing know playtrotle.com as the one official address.
- They have all 13 public pages: home, the nine games, about, privacy and terms.
- They never index the private pages: /admin, /control, /account, /friends.
- A link pasted into iMessage, WhatsApp, X or Facebook shows the Trotle card (`public/og-trotle.png`).

## How it is set up (December 2026)

- **playtrotle.com** is the production domain on Vercel. These addresses all send people to it with a permanent (308) redirect:
  - www.playtrotle.com;
  - http://;
  - globetrottergame.com and www.globetrottergame.com.
- **dailyworldquiz.com** (the previous address) works in two ways:
  - Crawlers and link previews get a 308 redirect.
  - People first get a page that carries their saved streaks over to playtrotle.com, then are sent on (see `src/shared/move.ts`). That page's canonical already points to playtrotle.com.
- **Every public page has:**
  - a canonical link to itself on playtrotle.com;
  - its own title and description;
  - Open Graph and X card tags, using the same 1200x630 image.

  The home page also has WebSite structured data (JSON-LD). These are added at build time by `scripts/gen-seo.mjs`. That script also writes `sitemap.xml` and `robots.txt`.
- **Private pages:**
  - /admin and /control are blocked in robots.txt and send `noindex`.
  - /account, /friends and the 404 page send `noindex`.
  - Vercel's preview and deployment addresses need a Vercel login and send `noindex`.
- **Known gap (owner to fix, step 0 below):** https://globetrottergame.vercel.app serves the whole site with no redirect and no `noindex`. Its canonical tags point to playtrotle.com, so Google will usually ignore it, but a redirect makes it certain.

## The check: `npm run seo-check`

`scripts/seo-check.mjs` reads the live site (plain GET requests only) and prints a pass/fail line per page. It ends with a list of problems and exits with an error if there are any. It checks:

- **robots.txt:** it exists, names the sitemap, and blocks /admin and /control.
- **Every sitemap URL:**
  - answers 200;
  - has exactly one canonical, pointing to itself on playtrotle.com;
  - has no `noindex` (header or meta);
  - is allowed by robots.txt;
  - has a title and a description that no other page uses;
  - has og:title, og:description, og:image, og:url and `twitter:card = summary_large_image`;
  - any JSON-LD parses (the home page must have some).
- **The sitemap:**
  - lists every public page the site links to;
  - lists none of the private ones;
  - every private page that answers sends `noindex`.
- **The preview image:** 200, `image/png`, 1200x630, under 1 MB, not blocked.
- **A shared link** (`/games/rank-the-world?src=share`): canonical is the clean URL, and the preview tags are there.
- **The other addresses:**
  - www, http, dailyworldquiz.com (as Googlebot) and globetrottergame.com all end on playtrotle.com via permanent redirects;
  - globetrottergame.vercel.app redirects or sends `noindex`.

**How to run it:**
- It has no dependencies. It needs Node 18 or newer and the file `scripts/seo-check.mjs`.
- From the repo: `npm run seo-check`.
- On a local build: `SITE_URL=https://playtrotle.com npm run build`, then `npx vite preview`, then `BASE_URL=http://localhost:4173 npm run seo-check -- --no-hosts`.
- If Duet cannot run commands, ask the growth engineer for the output in the backlog doc, as a build request: "paste this week's seo-check output".

## Owner: one-time setup (about 20 minutes)

### 0. Close the vercel.app copy

1. Open Vercel, then the **globetrottergame** project, then **Settings**, then **Domains**.
2. Find `globetrottergame.vercel.app` and click **Edit**.
3. Choose **Redirect to Another Domain**, pick `playtrotle.com`, choose **308 Permanent Redirect**, and save.
4. Check it: `curl -sI https://globetrottergame.vercel.app/` should show `308` and `location: https://playtrotle.com/`. `npm run seo-check` should then pass.

Passkeys and sign-in are not affected: people sign in on playtrotle.com.

### 1. Google Search Console: a domain property, verified in Vercel DNS

A **domain property** covers every address under playtrotle.com (www, http and https) in one place.

1. Go to https://search.google.com/search-console, click **Add property**, and choose **Domain**. Type `playtrotle.com` and continue.
2. Google shows a TXT record like `google-site-verification=abc123...`. Copy it. Leave the page open.
3. In Vercel, open **Domains** in the team (not the project), then `playtrotle.com`, then **DNS Records**. Add a record:
   - Name: leave empty (this means `@`, the domain itself)
   - Type: `TXT`
   - Value: the full `google-site-verification=...` text
   - TTL: leave the default
4. Back in Search Console, click **Verify**. Vercel DNS is quick, but if it fails, wait 10 minutes and try again.
5. Keep the TXT record forever. Removing it un-verifies the property.

**Then:**

6. **Sitemaps** (left menu): enter `sitemap.xml` and submit. It should say Success with 13 discovered pages within a day or two.
7. **URL inspection** (top search bar): paste `https://playtrotle.com/` and click **Request indexing**. Do the same for two or three games.
8. **Old addresses.** Repeat steps 1 to 5 for `dailyworldquiz.com` and `globetrottergame.com`; both are in the same Vercel team's DNS.
   - Then, in the **dailyworldquiz.com** property, open **Settings**, then **Change of address**, and choose playtrotle.com. Google checks that the old home page redirects, sees the 308, and moves the old site's standing to the new one.
   - Do the same from globetrottergame.com.

### 2. Bing Webmaster Tools (Bing results also feed DuckDuckGo, Yahoo and some AI search tools)

1. Go to https://www.bing.com/webmasters and sign in.
2. Choose **Import from Google Search Console**. This is the easy way: it brings the verified site and the sitemap over in one step.
3. If you would rather verify by DNS: add the site `https://playtrotle.com`, pick **CNAME**, and add the record Bing shows in Vercel DNS.
4. Check that **Sitemaps** lists `https://playtrotle.com/sitemap.xml`. Add it if not.

### 3. Give Duet read access

Duet only reads these reports. Requesting indexing, submitting sitemaps, removals and settings stay with the owner.

- **If Duet browses in your own signed-in browser:** it already sees Search Console and Bing as you. Nothing to set up; its brief says it only reads there.
- **If Duet has its own Google account:**
  - Search Console: open **Settings**, then **Users and permissions**, then **Add user**. Enter that account's email and choose **Restricted** (view only).
  - Bing: open **Settings**, then **User management**, then **Add user**, with the role **Read only**.
- Never give Duet Owner or Full permission.

## Duet: the Monday indexing check (10 minutes)

Do this before the Weekly outreach summary. Put one line in it: "Indexing: N of 13 pages indexed, top queries ..., problems ...".

1. **seo-check.**
   - Run `npm run seo-check`, or read the output the growth engineer pasted.
   - All pass: note "seo-check clean".
   - Any FAIL: copy the problem lines into a build request (see the table below).
2. **Search Console, Pages** (Indexing, then Pages).
   - Indexed should head toward 13.
   - Under "Why pages aren't indexed", these reasons are expected and fine:
     - **Page with redirect:** www, http, old domains, `.html` and trailing-slash URLs.
     - **Excluded by 'noindex' tag:** /account, /friends, /admin, /control, the 404 page.
     - **Alternate page with proper canonical tag:** `?src=` share links, the vercel.app copy.
     - **Blocked by robots.txt:** /admin, /control.
   - Anything else on a public page goes to the table below.
3. **Search Console, Sitemaps.** Status Success, 13 discovered. A fetch error means sitemap.xml is broken (seo-check will fail too).
4. **Search Console, Performance** (last 7 days compared with the previous 7):
   - clicks, impressions, average position;
   - the top 10 queries and top pages.

   Note:
   - whether "trotle" (the brand) ranks first;
   - which game pages get impressions;
   - queries we show for but rarely get clicked on (high impressions, low CTR). These suggest a better title or description, so turn them into a build request with the numbers.
5. **Bing Webmaster Tools.** The same three looks (Pages, Sitemaps, Search Performance), briefly.
6. **Spot check in a private window.**
   - Search `trotle geography` and `site:playtrotle.com`.
   - The old names should fade over weeks: `site:dailyworldquiz.com`, `site:globetrottergame.vercel.app`.
   - Paste one game link into a note to yourself and check that the Trotle card shows.

Never request indexing, submit or remove anything, or change settings yourself. Put it in the backlog for the owner.

## Common problems and what to do

| What you see | Likely cause | What to do |
|---|---|---|
| seo-check: `status 404` or `5xx` on a page | Page renamed or broken deploy | Build request, marked urgent; also tell the owner (the nightly check may already have) |
| seo-check: `canonical is missing` or points elsewhere | `gen-seo.mjs` did not run, or `SITE_URL` was not set in the Vercel build | Build request: "canonical missing on X"; ask the owner to confirm the `SITE_URL` Production env var is `https://playtrotle.com` |
| seo-check: `noindex` on a public page | A page copied from a private one kept `<meta name="robots">` | Build request with the page |
| seo-check: `title shared with` / `description shared with` | A new page copied another's head | Build request: propose a unique title (under 60 characters) and description (under 155), no em dashes |
| seo-check: `is linked, public and indexable but not in the sitemap` | A new public page was added but not to the list in `scripts/gen-seo.mjs` | Build request: "add /x to the sitemap", or noindex it if it is private |
| seo-check: `lists private pages` | Someone added a private page to the sitemap list | Build request, urgent |
| seo-check: an old address does not reach playtrotle.com | A domain setting changed in Vercel | Tell the owner with the exact output; the fix is in Vercel, Domains |
| seo-check: `globetrottergame.vercel.app ... answers 200` | Step 0 of the owner setup is not done | Remind the owner once |
| Search Console: **Crawled, currently not indexed** on a game page | New site, little text on the page | Normal for the first weeks. If it lasts over a month: build request for a short "how to play" paragraph on that page |
| Search Console: **Discovered, currently not indexed** | Google has not got round to it | Wait; if over three weeks, ask the owner to Request indexing for that URL |
| Search Console: **Duplicate, Google chose different canonical than user** | Two pages look alike, or an old domain still counts | Note which URL Google chose; if it is an old domain, check its redirect with seo-check; otherwise build request |
| Search Console: **Soft 404** | A page looks empty to Google (game content loads by script) | Build request: make sure the page has visible text before the game loads |
| Search Console: sitemap **Couldn't fetch** | sitemap.xml broken or blocked | Run seo-check; build request |
| Link preview shows no image or an old one | The app cached an old preview | X and iMessage cache for days. Ask the owner to paste the URL into Facebook's Sharing Debugger (developers.facebook.com/tools/debug) and tap Scrape Again. If seo-check passes, the site is fine |
| Old name (Globetrotter Games, Daily World Quiz) in results | Google takes weeks to switch | Fine for the first two months. After that, check that the Change of address was done (owner setup, step 1.8) |
