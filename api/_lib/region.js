// Where consent rules apply to device storage (EU and EEA, including their territories that
// geo-IP reports under their own codes, the UK and its Crown dependencies, and Switzerland).
// Visitors there are measured only in anonymous totals: no origin, no visitor ID.
const CONSENT_REGIONS = new Set(
  (
    'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE ' + // EU
    'RE GP MQ GF YT MF AX ' + // EU territories with their own codes
    'IS LI NO ' + // EEA
    'GB GI JE GG IM ' + // UK and nearby
    'CH'
  ).split(/\s+/),
);

/** True in those regions, and when the country is unknown (fail closed). */
export function consentRegion(request) {
  const cc = (request.headers.get('x-vercel-ip-country') || '').toUpperCase();
  return !cc || CONSENT_REGIONS.has(cc);
}

const TAG = /^[a-z0-9._-]{1,60}$/;
const ok = (v) => typeof v === 'string' && TAG.test(v);
/** "source|campaign" from untrusted input, or null. */
export const tagOf = (o) => (ok(o?.src) ? `${o.src}|${ok(o.c) ? o.c : ''}` : null);
export const validVid = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{22}$/.test(v);

/**
 * The network an address belongs to, for rate limits: IPv4 as is, IPv6 cut to its /64 (one home or
 * phone usually gets a whole /64, so counting single addresses would be easy to dodge).
 */
export function netOf(ip) {
  const a = String(ip || '').trim();
  if (!a.includes(':')) return a;
  let parts = a.split(':');
  if (a.includes('::')) {
    const [h, t] = a.split('::');
    const head = h ? h.split(':') : [];
    const tail = t ? t.split(':') : [];
    parts = [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  }
  return `${parts.slice(0, 4).map((x) => x.toLowerCase().replace(/^0+(?=.)/, '')).join(':')}::/64`;
}
