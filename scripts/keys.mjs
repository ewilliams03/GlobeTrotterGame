// Makes the owner's secret keys and puts each one on the clipboard in turn, ready to paste into
// Vercel. Nothing is printed, so no key ends up in a terminal log or a chat.
//
//   npm run keys            new reminder keys (VAPID pair) and the agents' Control key
//   npm run keys -- push    only new reminder keys
//   npm run keys -- agent   only the agents' Control key (AGENT_KEY, also saved in .env.local)
//
// Mac only (uses pbcopy). After pasting, the site needs a redeploy for Vercel to use the new values.
import { spawnSync, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import webpush from 'web-push';

// fileURLToPath, not .pathname: the folder name has spaces, which .pathname leaves as %20.
const root = fileURLToPath(new URL('..', import.meta.url));
const only = process.argv[2];
if (only && !['push', 'agent'].includes(only)) {
  console.error('Usage: npm run keys [-- push | -- agent]');
  process.exit(2);
}

function copy(value) {
  const r = spawnSync('pbcopy', { input: value });
  if (r.status !== 0) {
    console.error('Could not reach the clipboard (this needs a Mac). Nothing was changed.');
    process.exit(1);
  }
}

// .env.local lives in each checkout; agents run from the main folder, so it goes there too.
function envFiles() {
  const files = new Set([resolve(root, '.env.local')]);
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim();
    files.add(resolve(dirname(common), '.env.local'));
  } catch {
    /* not a git checkout: this folder only */
  }
  return [...files];
}
const readAgentKey = (file) => {
  if (!existsSync(file)) return '';
  const m = readFileSync(file, 'utf8').match(/^\s*AGENT_KEY\s*=\s*['"]?([^'"\s]+)/m);
  return m ? m[1] : '';
};
function saveAgentKey(value) {
  for (const file of envFiles()) {
    const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
    const line = `AGENT_KEY=${value}`;
    const next = /^\s*AGENT_KEY\s*=.*$/m.test(text) ? text.replace(/^\s*AGENT_KEY\s*=.*$/m, line) : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`;
    writeFileSync(file, next, { mode: 0o600 });
  }
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
// Stopped early (Ctrl-C) or crashed: never leave a key on the clipboard.
const bail = (code) => {
  spawnSync('pbcopy', { input: '' });
  process.exit(code);
};
rl.on('SIGINT', () => {
  console.log('\nStopped. The clipboard is cleared.');
  bail(130);
});
const crashed = (e) => {
  console.error(`\nSomething went wrong (${e?.code || e?.name || 'error'}). The clipboard is cleared; nothing was printed.`);
  bail(1);
};
process.on('uncaughtException', crashed);
process.on('unhandledRejection', crashed);
const step = async (text) => {
  console.log(`\n${text}`);
  await rl.question('Press Enter here when it is saved. ');
};
const where = 'In Vercel: your Trotle project > Settings > Environment Variables.';

console.log(where);
if (only !== 'agent') {
  const { publicKey, privateKey } = webpush.generateVAPIDKeys();
  copy(publicKey);
  await step('1. VAPID_PUBLIC_KEY is on your clipboard (87 characters). Find VAPID_PUBLIC_KEY, choose Edit from its ... menu, clear the old value, paste, Save.');
  copy(privateKey);
  await step('2. VAPID_PRIVATE_KEY is on your clipboard (43 characters). Edit VAPID_PRIVATE_KEY the same way: clear, paste, Save.');
}
if (only !== 'push') {
  const existing = envFiles().map(readAgentKey).find((k) => k.length >= 8);
  const agentKey = existing || randomBytes(24).toString('base64url');
  saveAgentKey(agentKey);
  copy(agentKey);
  await step(`${only === 'agent' ? '1' : '3'}. AGENT_KEY is on your clipboard (also saved in .env.local for the agents). Add a new variable: name AGENT_KEY, paste the value, environment Production, Save. If AGENT_KEY is already there, Edit it instead.`);
}
copy('');
rl.close();
console.log('\nDone, and the clipboard is cleared. Vercel uses new values after a redeploy: tell Claude "keys are in", or in Vercel open Deployments, the newest one, ... > Redeploy.');
