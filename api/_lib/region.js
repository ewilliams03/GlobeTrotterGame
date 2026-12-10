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
