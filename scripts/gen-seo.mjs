// Post-build SEO: robots.txt always; when SITE_URL is set (e.g. SITE_URL=https://example.com npm run build,
// or a Production env var on Vercel) also sitemap.xml, canonical links, og:url/og:image and site JSON-LD.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { GAMES } from './seo-games.mjs';

const site = (process.env.SITE_URL || '').replace(/\/$/, '');
const pages = {
  '/': 'dist/index.html',
  '/games/globe-links': 'dist/games/globe-links/index.html',
  '/games/fact-or-fib': 'dist/games/fact-or-fib/index.html',
  '/games/rank-the-world': 'dist/games/rank-the-world/index.html',
  '/games/mystery-passport': 'dist/games/mystery-passport/index.html',
  '/games/outline-sketch': 'dist/games/outline-sketch/index.html',
  '/games/flag-forge': 'dist/games/flag-forge/index.html',
  '/games/flag-dash': 'dist/games/flag-dash/index.html',
  '/games/country-craft': 'dist/games/country-craft/index.html',
  '/games/countrygories': 'dist/games/countrygories/index.html',
  '/about': 'dist/about.html',
  '/privacy': 'dist/privacy.html',
  '/terms': 'dist/terms.html',
};

let robots = 'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /control\n';

if (site) {
  robots += `\nSitemap: ${site}/sitemap.xml\n`;
  const urls = Object.keys(pages).map((p) => `  <url><loc>${site}${p}</loc></url>`).join('\n');
  writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);

  const meta = (html, name) => ((html.match(new RegExp(`<meta name="${name}" content="([^"]*)"`)) || [])[1] || '').trim();
  const strip = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
  const publisher = { '@type': 'Organization', name: 'Trotle', url: `${site}/` };
  const free = { '@type': 'Offer', price: '0', priceCurrency: 'USD' };
  // Search engines and AI assistants read this to know what each game is, that it's free, and what it looks like.
  const gameLd = (g, description) => ({
    '@type': 'VideoGame',
    name: g.name,
    alternateName: `${g.name} on Trotle`,
    url: `${site}/games/${g.id}`,
    description,
    genre: g.genre,
    gamePlatform: 'Web browser',
    applicationCategory: 'Game',
    operatingSystem: 'Any',
    playMode: 'SinglePlayer',
    inLanguage: 'en',
    isAccessibleForFree: true,
    offers: free,
    image: `${site}/og/${g.id}.png`,
    screenshot: `${site}/screenshots/${g.id}.png`,
    publisher,
    isPartOf: { '@type': 'WebSite', name: 'Trotle', url: `${site}/` },
  });
  const descriptions = {};
  for (const g of GAMES) {
    const f = pages[`/games/${g.id}`];
    descriptions[g.id] = existsSync(f) ? meta(readFileSync(f, 'utf8'), 'description') : g.kind;
  }

  for (const [path, file] of Object.entries(pages)) {
    if (!existsSync(file)) continue;
    const url = `${site}${path}`;
    const html = readFileSync(file, 'utf8');
    const game = GAMES.find((g) => path === `/games/${g.id}`);
    // Game pages preview with a real screenshot of that game; other pages use the Trotle card.
    const image = game ? `${site}/og/${game.id}.png` : `${site}/og-trotle.png`;
    const alt = game ? `Screenshot of ${game.name}, a free daily geography game on Trotle` : 'Trotle: a globe beside the name and playtrotle.com';
    let tags = `<link rel="canonical" href="${url}" />\n    <meta property="og:url" content="${url}" />\n    <meta property="og:site_name" content="Trotle" />\n    <meta property="og:image" content="${image}" />\n    <meta property="og:image:type" content="image/png" />\n    <meta property="og:image:alt" content="${alt}" />\n    <meta name="twitter:image" content="${image}" />\n    <meta name="twitter:image:alt" content="${alt}" />\n    <meta property="og:image:width" content="1200" />\n    <meta property="og:image:height" content="630" />\n    <meta name="twitter:card" content="summary_large_image" />`;
    // Link previews (iMessage, WhatsApp, X, Facebook) show og:title/og:description. Pages set their own;
    // a page that forgets gets its <title> and meta description instead of a bare URL.
    if (!html.includes('property="og:title"')) {
      const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1];
      if (title) tags += `\n    <meta property="og:title" content="${title.trim()}" />`;
    }
    if (!html.includes('property="og:description"')) {
      const desc = meta(html, 'description');
      if (desc) tags += `\n    <meta property="og:description" content="${desc}" />`;
    }
    // JSON-LD is a data block, not executed script, so the strict CSP does not affect it.
    let ld = null;
    if (path === '/') {
      // Two blocks, each with its own @context and @type, so every parser (and seo-check) reads them.
      ld = [
        { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Trotle', alternateName: ['Play Trotle', 'playtrotle.com', 'Globetrotter Games', 'Daily World Quiz'], url: `${site}/`, description: 'Nine free daily geography games about countries, flags and cultures, all on one page.', image: `${site}/screenshots/home.png`, publisher },
        { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Trotle daily geography games', numberOfItems: GAMES.length, itemListElement: GAMES.map((g, i) => ({ '@type': 'ListItem', position: i + 1, item: gameLd(g, descriptions[g.id]) })) },
      ];
    } else if (game) {
      ld = { '@context': 'https://schema.org', ...gameLd(game, descriptions[game.id]) };
    } else if (path === '/about') {
      // The FAQ on the About page doubles as FAQPage data: each <h3> question and the paragraphs after it.
      const faq = (html.match(/<section id="faq"[^>]*>([\s\S]*?)<\/section>/) || [])[1] || '';
      const mainEntity = [...faq.matchAll(/<h3>([\s\S]*?)<\/h3>([\s\S]*?)(?=<h3>|$)/g)].map(([, q, a]) => ({
        '@type': 'Question',
        name: strip(q),
        acceptedAnswer: { '@type': 'Answer', text: strip(a) },
      }));
      if (mainEntity.length) ld = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity };
    }
    for (const block of [ld].flat().filter(Boolean)) tags += `\n    <script type="application/ld+json">${JSON.stringify(block).replace(/</g, '\\u003c')}</script>`;
    if (!html.includes('rel="canonical"')) writeFileSync(file, html.replace('</head>', `    ${tags}\n  </head>`));
  }

  // llms.txt: a plain-text summary some AI tools read. Evidence that it helps is thin, but it costs nothing.
  const llms = [
    '# Trotle',
    '',
    '> Trotle (playtrotle.com, formerly Globetrotter Games and Daily World Quiz) is a free website with nine daily geography games about countries, flags and cultures, all on one page. New puzzles every day, a few minutes each, no ads and no account needed. Plays in any web browser on a phone or computer.',
    '',
    '## Games',
    '',
    ...GAMES.map((g) => `- [${g.name}](${site}/games/${g.id}): ${descriptions[g.id]}`),
    '',
    '## More',
    '',
    `- [All nine games on one page](${site}/)`,
    `- [About Trotle and common questions](${site}/about)`,
    `- [Screenshots](${site}/screenshots/home.png)`,
    '',
  ].join('\n');
  writeFileSync('dist/llms.txt', llms);
  console.log(`✓ sitemap.xml, canonical and social tags for ${site}`);
} else {
  console.log('ℹ SITE_URL not set: skipped sitemap.xml and canonical/social tags (robots.txt still written).');
}
writeFileSync('dist/robots.txt', robots);

// Launch checklist: warn loudly if legal placeholders are still in the built pages.
for (const f of ['dist/privacy.html', 'dist/terms.html']) {
  if (existsSync(f) && /\[(OPERATOR NAME|CONTACT EMAIL)\]/.test(readFileSync(f, 'utf8'))) {
    console.warn(`⚠ ${f} still has [OPERATOR NAME] / [CONTACT EMAIL] placeholders. Fill them in before launch.`);
  }
}
if (/TEST_MODE = true/.test(readFileSync('src/shared/testing.ts', 'utf8'))) {
  console.warn('⚠ TEST_MODE is on: every game shows a "Reset today\'s game" button. Set TEST_MODE = false in src/shared/testing.ts before launch.');
}
