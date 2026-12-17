// Tells Bing (and the other IndexNow search engines, such as Yandex, Seznam and Naver) that Trotle's
// pages changed, so they re-read them within hours instead of weeks. Bing's index feeds ChatGPT search
// and Copilot. Run after a release goes live:  npm run indexnow
// The key below is public by design: IndexNow checks it against https://playtrotle.com/df5baf2279a9fbd7d84268b92dceae24.txt.
const site = 'https://playtrotle.com';
const key = 'df5baf2279a9fbd7d84268b92dceae24';

const sitemap = await fetch(`${site}/sitemap.xml`).then((r) => r.text());
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (!urlList.length) throw new Error('No URLs found in the live sitemap.');

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: 'playtrotle.com', key, keyLocation: `${site}/${key}.txt`, urlList }),
});
// 200 or 202 means accepted. 403 means the key file isn't live yet, so deploy first.
console.log(`IndexNow: ${res.status} ${res.statusText} for ${urlList.length} pages`);
if (!res.ok) process.exitCode = 1;
