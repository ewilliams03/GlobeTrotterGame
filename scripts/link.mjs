// Tagged links for outreach, so the dashboard's "Outreach" table shows what each post brought in.
//   npm run link -- reddit r-geography            -> https://playtrotle.com/?src=reddit&c=r-geography-1215
//   npm run link -- reddit r-geography /games/flag-dash
// Source: where it's posted (reddit, tiktok, email, hn...). Campaign: which post (today's date is added).
const [src, campaign = '', path = '/'] = process.argv.slice(2);
const clean = (v) => String(v).toLowerCase().replace(/[^a-z0-9._-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
if (!src) {
  console.error('Usage: npm run link -- <source> [campaign] [path]');
  process.exit(1);
}
const d = new Date();
const stamp = `${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const c = campaign ? `${clean(campaign)}-${stamp}`.slice(0, 60) : '';
const url = new URL(path.startsWith('/') ? path : `/${path}`, 'https://playtrotle.com');
url.searchParams.set('src', clean(src).slice(0, 40));
if (c) url.searchParams.set('c', c);
console.log(url.toString());
