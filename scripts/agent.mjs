// How agents talk to the Control page (playtrotle.com/control) without ever handling the key.
// Reads AGENT_KEY from the environment or the git-ignored .env.local and never prints it.
//
//   npm run agent -- orders <agent>                         instructions waiting for you
//   npm run agent -- status <agent> <ok|warn|fail|running> "<one-line summary>" [--report <file>] [--next "<when>"]
//   npm run agent -- done <agent> <instruction id> "<what you did>"
//
// <agent> is your id from api/_lib/team.js (growth-lead, qa-reviewer, nightly-check, fact-checker,
// question-master). CONTROL_URL overrides the site (default https://playtrotle.com).
// If AGENT_KEY is missing this prints a note and exits 0, so a run never fails just because Control
// is not set up yet.
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// fileURLToPath, not .pathname: the folder name has spaces, which .pathname leaves as %20.
const root = fileURLToPath(new URL('..', import.meta.url));
function envKey() {
  if (process.env.AGENT_KEY) return process.env.AGENT_KEY.trim();
  const file = resolve(root, '.env.local');
  if (!existsSync(file)) return '';
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*AGENT_KEY\s*=\s*(.*)\s*$/);
    if (m) return m[1].replace(/^['"]|['"]$/g, '').trim();
  }
  return '';
}

const [cmd, agent, ...rest] = process.argv.slice(2);
const usage = 'Usage: npm run agent -- orders <agent> | status <agent> <ok|warn|fail|running> "<summary>" [--report <file>] [--next "<when>"] | done <agent> <id> "<note>"';
if (!cmd || !agent || !['orders', 'status', 'done'].includes(cmd)) {
  console.error(usage);
  process.exit(2);
}
const key = envKey();
if (key.length < 8) {
  console.log('Control is not set up yet (no AGENT_KEY in .env.local). Skipping; tell the owner in your report.');
  process.exit(0);
}
const base = (process.env.CONTROL_URL || 'https://playtrotle.com').replace(/\/$/, '');
const headers = { 'content-type': 'application/json', 'x-agent-key': key };

function flag(name) {
  const i = rest.indexOf(name);
  if (i === -1) return undefined;
  const v = rest[i + 1];
  rest.splice(i, 2);
  return v;
}

async function call(path, init) {
  const res = await fetch(base + path, { ...init, headers }).catch((e) => ({ ok: false, status: 0, json: async () => ({ error: String(e.message || e) }) }));
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`Control said ${res.status || 'no answer'}: ${body.error || 'unknown error'}`);
    process.exit(1);
  }
  return body;
}

if (cmd === 'orders') {
  const { orders = [] } = await call(`/api/agents?a=orders&agent=${encodeURIComponent(agent)}`, { method: 'GET' });
  if (!orders.length) console.log('No instructions waiting.');
  for (const o of orders) console.log(`- [${o.id}] (${o.at}) ${o.text}`);
} else if (cmd === 'status') {
  const reportFile = flag('--report');
  const next = flag('--next');
  const [state, summary] = rest;
  if (!['ok', 'warn', 'fail', 'running'].includes(state) || !summary) {
    console.error(usage);
    process.exit(2);
  }
  const report = reportFile ? readFileSync(resolve(reportFile), 'utf8').slice(0, 6000) : undefined;
  await call('/api/agents?a=status', { method: 'POST', body: JSON.stringify({ agent, state, summary, report, next }) });
  console.log(`Reported to Control: ${state}.`);
} else {
  const [id, note = ''] = rest;
  if (!id) {
    console.error(usage);
    process.exit(2);
  }
  await call('/api/agents?a=done', { method: 'POST', body: JSON.stringify({ agent, id, note }) });
  console.log(`Marked ${id} done.`);
}
