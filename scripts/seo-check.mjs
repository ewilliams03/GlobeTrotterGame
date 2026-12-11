// Indexing check for playtrotle.com: is every public page findable, indexable and previewable?
//   npm run seo-check                         live site (https://playtrotle.com)
//   BASE_URL=http://localhost:4173 npm run seo-check -- --no-hosts   a local build (vite preview, built with SITE_URL set)
// Read-only: plain GET requests, nothing is written anywhere. Exits 1 if any check fails.
//
// Checks: robots.txt and sitemap.xml; for every sitemap URL a 200, canonical = itself on
// playtrotle.com, no noindex, a unique title and description, link-preview tags, JSON-LD that
// parses, robots.txt allows it; the sitemap lists every public page the site links to and no
// private ones; the preview image; a ?src=share link; and (live only) that the other addresses
// (www, http, old domains, the vercel.app address) send people and crawlers to playtrotle.com.

const CANONICAL = (process.env.CANONICAL_ORIGIN || 'https://playtrotle.com').replace(/\/$/, '');
const BASE = (process.env.BASE_URL || CANONICAL).replace(/\/$/, '');
const HOSTS = !process.argv.includes('--no-hosts') && BASE === CANONICAL;
const UA = 'Mozilla/5.0 (compatible; TrotleSeoCheck/1.0; +https://playtrotle.com)';
const BOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
// Pages that must never be in the sitemap or indexed.
const PRIVATE = ['/admin', '/control', '/settings', '/account', '/friends'];
const OG = ['og:title', 'og:description', 'og:image', 'og:url', 'twitter:card'];
const SHARE_TEST = '/games/rank-the-world?src=share';

const rows = []; // { name, checks: { label: true|false|'-' } }
const problems = [];
const fail = (where, msg) => problems.push(`${where}: ${msg}`);

async function get(url, { ua = UA, follow = false } = {}) {
  try {
    const res = await fetch(url, { redirect: follow ? 'follow' : 'manual', headers: { 'user-agent': ua }, signal: AbortSignal.timeout(20000) });
    const type = res.headers.get('content-type') || '';
    const body = type.startsWith('image/') ? Buffer.from(await res.arrayBuffer()) : await res.text();
    return { status: res.status, headers: res.headers, body, url: res.url };
  } catch (e) {
    return { status: 0, headers: new Headers(), body: '', error: e.message };
  }
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
function attr(tag, name) {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  return m ? decode(m[2] ?? m[3]) : null;
}
function head(html) {
  const metas = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = (attr(tag, 'property') || attr(tag, 'name') || '').toLowerCase();
    if (key && !(key in metas)) metas[key] = attr(tag, 'content');
  }
  const canonicals = (html.match(/<link\b[^>]*>/gi) || []).filter((t) => (attr(t, 'rel') || '').toLowerCase() === 'canonical').map((t) => attr(t, 'href'));
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  const ld = [...html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const links = [...html.matchAll(/<a\b[^>]*\shref\s*=\s*["']([^"']+)["']/gi)].map((m) => decode(m[1]));
  return { metas, canonicals, title: title ? decode(title.trim()) : null, ld, links };
}

// robots.txt rules for "User-agent: *" (longest match wins, Allow wins a tie), as Google reads them.
function robotsRules(txt) {
  const groups = [];
  let cur = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const [, k, v] = m;
    const key = k.toLowerCase();
    if (key === 'user-agent') {
      if (!lastWasAgent) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(v.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && (key === 'allow' || key === 'disallow')) cur.rules.push({ allow: key === 'allow', path: v });
    }
  }
  return groups.filter((g) => g.agents.includes('*')).flatMap((g) => g.rules);
}
function allowed(rules, path) {
  let best = null;
  for (const r of rules) {
    if (!r.path) continue; // "Disallow:" with nothing means allow all
    const re = new RegExp('^' + r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (re.test(path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

const noindex = (res, h) => /noindex|none/i.test(res.headers.get('x-robots-tag') || '') || /noindex|none/i.test(h.metas.robots || '') || /noindex|none/i.test(h.metas.googlebot || '');
const pathOf = (u) => { const x = new URL(u); return x.pathname + x.search; };
const canonicalFor = (path) => CANONICAL + (path === '/' ? '/' : path.split('?')[0]);

function pngSize(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

// ---- robots.txt and sitemap
const robotsRes = await get(`${BASE}/robots.txt`);
const site = { name: 'robots.txt + sitemap', checks: {} };
rows.push(site);
if (robotsRes.status !== 200) fail('robots.txt', `status ${robotsRes.status}`);
const rules = robotsRules(robotsRes.status === 200 ? robotsRes.body : '');
const sitemapLine = (robotsRes.body.match(/^\s*sitemap\s*:\s*(\S+)/im) || [])[1];
if (sitemapLine !== `${CANONICAL}/sitemap.xml`) fail('robots.txt', `Sitemap line is ${sitemapLine || 'missing'}, expected ${CANONICAL}/sitemap.xml`);
for (const p of ['/admin', '/control']) if (allowed(rules, p)) fail('robots.txt', `does not disallow ${p}`);

const smRes = await get(`${BASE}/sitemap.xml`);
const locs = smRes.status === 200 ? [...smRes.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => decode(m[1])) : [];
if (smRes.status !== 200) fail('sitemap.xml', `status ${smRes.status}`);
else if (!locs.length) fail('sitemap.xml', 'no <loc> entries');
for (const l of locs) if (!l.startsWith(CANONICAL + '/')) fail('sitemap.xml', `${l} is not on ${CANONICAL}`);
const dupes = locs.filter((l, i) => locs.indexOf(l) !== i);
if (dupes.length) fail('sitemap.xml', `listed twice: ${dupes.join(', ')}`);
const smPaths = new Set(locs.filter((l) => l.startsWith(CANONICAL + '/')).map((l) => pathOf(l)));
const leaked = PRIVATE.filter((p) => smPaths.has(p));
if (leaked.length) fail('sitemap.xml', `lists private pages: ${leaked.join(', ')}`);
site.checks.robots = !problems.some((p) => p.startsWith('robots.txt'));
site.checks.sitemap = !problems.some((p) => p.startsWith('sitemap.xml'));

// ---- every sitemap page
const titles = new Map();
const descs = new Map();
const linked = new Set();
const pages = [];
for (const path of smPaths) {
  const res = await get(BASE + path);
  const h = head(typeof res.body === 'string' ? res.body : '');
  pages.push({ path, res, h });
  for (const l of h.links) {
    const internal = (l.startsWith('/') && !l.startsWith('//')) || l.startsWith(CANONICAL + '/');
    if (!internal) continue;
    const p = new URL(l, CANONICAL).pathname;
    if (/\.[a-z0-9]+$/i.test(p) || p.startsWith('/api/') || p.startsWith('/assets/')) continue;
    linked.add(p);
  }
}
for (const { path, h } of pages) {
  if (h.title) titles.set(h.title, [...(titles.get(h.title) || []), path]);
  if (h.metas.description) descs.set(h.metas.description, [...(descs.get(h.metas.description) || []), path]);
}
for (const { path, res, h } of pages) {
  const row = { name: path, checks: {} };
  rows.push(row);
  const c = row.checks;
  c.status = res.status === 200;
  if (!c.status) fail(path, res.error ? `request failed: ${res.error}` : `status ${res.status}${res.headers.get('location') ? ` -> ${res.headers.get('location')}` : ''}`);
  const want = canonicalFor(path);
  c.canonical = h.canonicals.length === 1 && h.canonicals[0] === want;
  if (!c.canonical) fail(path, `canonical is ${h.canonicals.length ? h.canonicals.join(' + ') : 'missing'}, expected ${want}`);
  c.indexable = !noindex(res, h);
  if (!c.indexable) fail(path, `noindex (${res.headers.get('x-robots-tag') || h.metas.robots})`);
  c.robots = allowed(rules, path);
  if (!c.robots) fail(path, 'blocked by robots.txt');
  c.title = !!h.title && titles.get(h.title).length === 1;
  if (!h.title) fail(path, 'no <title>');
  else if (titles.get(h.title).length > 1) fail(path, `title shared with ${titles.get(h.title).filter((p) => p !== path).join(', ')}`);
  const d = h.metas.description;
  c.desc = !!d && descs.get(d).length === 1;
  if (!d) fail(path, 'no meta description');
  else if (descs.get(d).length > 1) fail(path, `description shared with ${descs.get(d).filter((p) => p !== path).join(', ')}`);
  const missing = OG.filter((k) => !h.metas[k]);
  const ogUrlOk = h.metas['og:url'] === want;
  const imgOk = (h.metas['og:image'] || '').startsWith(CANONICAL + '/');
  c.og = !missing.length && ogUrlOk && imgOk && h.metas['twitter:card'] === 'summary_large_image';
  if (missing.length) fail(path, `missing ${missing.join(', ')}`);
  if (h.metas['og:url'] && !ogUrlOk) fail(path, `og:url is ${h.metas['og:url']}, expected ${want}`);
  if (h.metas['og:image'] && !imgOk) fail(path, `og:image ${h.metas['og:image']} is not on ${CANONICAL}`);
  if (h.metas['twitter:card'] && h.metas['twitter:card'] !== 'summary_large_image') fail(path, `twitter:card is ${h.metas['twitter:card']}`);
  c.jsonld = true;
  for (const block of h.ld) {
    try {
      const data = JSON.parse(block);
      for (const item of Array.isArray(data) ? data : [data]) {
        if (!item['@context'] || !item['@type']) { c.jsonld = false; fail(path, 'JSON-LD block without @context or @type'); }
      }
    } catch (e) {
      c.jsonld = false;
      fail(path, `JSON-LD does not parse: ${e.message}`);
    }
  }
  if (path === '/' && !h.ld.length) { c.jsonld = false; fail(path, 'home page has no JSON-LD'); }
  if (!h.ld.length && path !== '/') c.jsonld = '-';
}

// ---- coverage: every public page the site links to is in the sitemap
const cover = { name: 'sitemap covers linked pages', checks: {} };
rows.push(cover);
cover.checks.coverage = true;
for (const p of [...linked].sort()) {
  if (smPaths.has(p) || !allowed(rules, p)) continue;
  const res = await get(BASE + p);
  if (res.status !== 200) continue; // redirects and 404s are not pages
  if (noindex(res, head(res.body))) continue; // private by design (account, friends)
  cover.checks.coverage = false;
  fail('sitemap.xml', `${p} is linked, public and indexable but not in the sitemap`);
}

// ---- private pages stay out of search
const priv = { name: 'private pages', checks: {} };
rows.push(priv);
priv.checks.noindex = true;
for (const p of PRIVATE) {
  const res = await get(BASE + p);
  if (res.status !== 200) continue; // 404 or redirect: nothing to index
  if (!noindex(res, head(res.body))) { priv.checks.noindex = false; fail(p, 'private page is served without noindex'); }
}

// ---- the link preview image
const ogRow = { name: 'preview image', checks: {} };
rows.push(ogRow);
const img = pages.find((p) => p.path === '/')?.h.metas['og:image'];
if (img) {
  const res = await get(BASE + new URL(img).pathname, { ua: 'facebookexternalhit/1.1' });
  const size = pngSize(res.body);
  const bytes = Buffer.isBuffer(res.body) ? res.body.length : 0;
  ogRow.checks.status = res.status === 200;
  ogRow.checks.png = (res.headers.get('content-type') || '').startsWith('image/png');
  ogRow.checks.size = !!size && size.w === 1200 && size.h === 630;
  ogRow.checks.weight = bytes > 0 && bytes < 1024 * 1024;
  ogRow.checks.indexable = !/noindex|none/i.test(res.headers.get('x-robots-tag') || '') && allowed(rules, new URL(img).pathname);
  if (!ogRow.checks.status) fail('preview image', `status ${res.status}`);
  if (!ogRow.checks.png) fail('preview image', `content-type ${res.headers.get('content-type')}`);
  if (!ogRow.checks.size) fail('preview image', `size ${size ? `${size.w}x${size.h}` : 'unreadable'}, expected 1200x630`);
  if (!ogRow.checks.weight) fail('preview image', `${bytes} bytes, expected under 1 MB`);
  if (!ogRow.checks.indexable) fail('preview image', 'blocked by robots.txt or X-Robots-Tag');
} else {
  ogRow.checks.status = false;
  fail('preview image', 'home page has no og:image');
}

// ---- a shared link keeps the clean canonical
{
  const row = { name: SHARE_TEST, checks: {} };
  rows.push(row);
  const res = await get(BASE + SHARE_TEST, { ua: 'WhatsApp/2.23' });
  const h = head(typeof res.body === 'string' ? res.body : '');
  row.checks.status = res.status === 200;
  row.checks.canonical = h.canonicals[0] === canonicalFor(SHARE_TEST);
  row.checks.og = OG.every((k) => h.metas[k]);
  if (!row.checks.status) fail(SHARE_TEST, `status ${res.status}`);
  if (!row.checks.canonical) fail(SHARE_TEST, `canonical is ${h.canonicals[0] || 'missing'}, expected ${canonicalFor(SHARE_TEST)}`);
  if (!row.checks.og) fail(SHARE_TEST, `missing ${OG.filter((k) => !h.metas[k]).join(', ')}`);
}

// ---- other addresses lead to playtrotle.com (live only)
async function chain(start, ua) {
  const hops = [];
  let url = start;
  for (let i = 0; i < 6; i++) {
    const res = await get(url, { ua });
    hops.push({ url, status: res.status, robots: res.headers.get('x-robots-tag') || '', body: res.body });
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) url = new URL(loc, url).href;
    else break;
  }
  return hops;
}
if (HOSTS) {
  const host = { name: 'other addresses', checks: {} };
  rows.push(host);
  const host0 = new URL(CANONICAL).host;
  const cases = [
    ['www', `https://www.${host0}/games/flag-dash?src=share`, `${CANONICAL}/games/flag-dash?src=share`, UA],
    ['http', `http://${host0}/about`, `${CANONICAL}/about`, UA],
    ['dailyworldquiz', 'https://dailyworldquiz.com/games/flag-dash', `${CANONICAL}/games/flag-dash`, BOT],
    ['globetrotter', 'https://globetrottergame.com/about', `${CANONICAL}/about`, BOT],
  ];
  for (const [label, start, want, ua] of cases) {
    const hops = await chain(start, ua);
    const last = hops[hops.length - 1];
    const ok = last.url === want && last.status === 200 && hops.slice(0, -1).every((x) => x.status === 301 || x.status === 308);
    host.checks[label] = ok;
    if (!ok) fail(`address ${start}`, `went ${hops.map((x) => `${x.status} ${x.url}`).join(' -> ')}, expected permanent redirects to ${want}`);
  }
  // The project's own vercel.app address must redirect to playtrotle.com or say noindex.
  const vercelHost = process.env.VERCEL_HOST || 'globetrottergame.vercel.app';
  const hops = await chain(`https://${vercelHost}/`, BOT);
  const last = hops[hops.length - 1];
  const ok = last.url.startsWith(CANONICAL + '/') || hops.every((x) => /noindex/i.test(x.robots) || (x.status >= 300 && x.status < 400));
  host.checks.vercel = ok;
  if (!ok) fail(`address https://${vercelHost}/`, `answers ${last.status} with no X-Robots-Tag: noindex and no redirect to ${CANONICAL} (search engines can index a second copy)`);
}

// ---- report
const width = Math.max(...rows.map((r) => r.name.length), 4);
const mark = (v) => (v === undefined ? '' : v === '-' ? '-' : v ? 'ok' : 'FAIL');
console.log(`SEO check: ${BASE}${BASE !== CANONICAL ? ` (canonical ${CANONICAL})` : ''}, ${smPaths.size} sitemap URLs\n`);
for (const r of rows) {
  const cells = Object.entries(r.checks).map(([k, v]) => `${k} ${mark(v)}`);
  const bad = Object.values(r.checks).some((v) => v === false);
  console.log(`${bad ? 'FAIL' : 'pass'}  ${r.name.padEnd(width)}  ${cells.join('  ')}`);
}
if (problems.length) {
  console.log(`\n${problems.length} problem${problems.length === 1 ? '' : 's'}:`);
  for (const p of problems) console.log(`  - ${p}`);
  console.log('\nWhat to do about each: content/growth/indexing.md');
  process.exit(1);
}
console.log('\nAll checks passed.');
