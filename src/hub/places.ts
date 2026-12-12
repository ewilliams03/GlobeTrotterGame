// Your own places on the home globe: the countries you've trotted and your favourite country, from
// your signed-in profile (nothing about anyone else, and nothing is stored on this device for it).
// Visited countries are shaded and the favourite gets a pin; a few of them are joined by route lines.
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { Topology, GeometryCollection } from 'topojson-specification';
import { COUNTRIES } from '../data/countries';
import { me, isSignedIn } from '../shared/account';

export interface Places {
  fav: string | null;
  countries: string[];
}

/** The signed-in player's favourite and visited countries, or null when there are none (or no account). */
export async function myPlaces(fresh = false): Promise<Places | null> {
  if (!(await isSignedIn())) return null;
  const who = await me(fresh).catch(() => null);
  const p = who?.signedIn ? who.profile : undefined;
  if (!p) return null;
  const fav = p.fav && COUNTRIES[p.fav] ? p.fav : null;
  const countries = [...new Set(p.countries ?? [])].filter((c) => COUNTRIES[c]);
  return fav || countries.length ? { fav, countries } : null;
}

/** ISO 3166 numeric ids of the shapes in world-atlas's countries-110m (micro-states have no shape there and get a dot instead). */
const SHAPE_ID: Record<string, string> = {
  ae: '784', af: '004', al: '008', am: '051', ao: '024', ar: '032', at: '040', au: '036', az: '031', ba: '070',
  bd: '050', be: '056', bf: '854', bg: '100', bi: '108', bj: '204', bn: '096', bo: '068', br: '076', bs: '044',
  bt: '064', bw: '072', by: '112', bz: '084', ca: '124', cd: '180', cf: '140', cg: '178', ch: '756', ci: '384',
  cl: '152', cm: '120', cn: '156', co: '170', cr: '188', cu: '192', cy: '196', cz: '203', de: '276', dj: '262',
  dk: '208', do: '214', dz: '012', ec: '218', ee: '233', eg: '818', er: '232', es: '724', et: '231', fi: '246',
  fj: '242', fr: '250', ga: '266', gb: '826', ge: '268', gh: '288', gm: '270', gn: '324', gq: '226', gr: '300',
  gt: '320', gw: '624', gy: '328', hn: '340', hr: '191', ht: '332', hu: '348', id: '360', ie: '372', in: '356',
  iq: '368', ir: '364', is: '352', it: '380', jm: '388', jo: '400', jp: '392', ke: '404', kg: '417', kh: '116',
  kp: '408', kr: '410', kw: '414', kz: '398', la: '418', lb: '422', lk: '144', lr: '430', ls: '426', lt: '440',
  lu: '442', lv: '428', ly: '434', ma: '504', md: '498', me: '499', mg: '450', mk: '807', ml: '466', mm: '104',
  mn: '496', mr: '478', mw: '454', mx: '484', my: '458', mz: '508', na: '516', ne: '562', ng: '566', ni: '558',
  nl: '528', no: '578', np: '524', nz: '554', om: '512', pa: '591', pe: '604', pg: '598', ph: '608', pk: '586',
  pl: '616', pt: '620', py: '600', qa: '634', ro: '642', rs: '688', ru: '643', rw: '646', sa: '682', sb: '090',
  sd: '729', se: '752', si: '705', sk: '703', sl: '694', sn: '686', so: '706', sr: '740', ss: '728', sv: '222',
  sy: '760', sz: '748', td: '148', tg: '768', th: '764', tj: '762', tl: '626', tm: '795', tn: '788', tr: '792',
  tt: '780', tz: '834', ua: '804', ug: '800', us: '840', uy: '858', uz: '860', ve: '862', vn: '704', vu: '548',
  ye: '887', za: '710', zm: '894', zw: '716',
};

/** The outlines of these countries, loaded only when there's something to shade. */
export async function shapesFor(codes: string[]): Promise<Map<string, Feature>> {
  const want = new Map(codes.filter((c) => SHAPE_ID[c]).map((c) => [SHAPE_ID[c], c]));
  const out = new Map<string, Feature>();
  if (!want.size) return out;
  const [{ feature }, atlas] = await Promise.all([import('topojson-client'), import('world-atlas/countries-110m.json')]);
  const topo = (atlas.default ?? atlas) as unknown as Topology<{ countries: GeometryCollection }>;
  const all = feature(topo, topo.objects.countries) as FeatureCollection<Geometry>;
  for (const f of all.features) {
    const code = want.get(String(f.id));
    if (code) out.set(code, f);
  }
  return out;
}

export const coordOf = (c: string): [number, number] => [COUNTRIES[c].lon, COUNTRIES[c].lat];

/** Great-circle distance in degrees. */
export function angularDistance([l1, p1]: [number, number], [l2, p2]: [number, number]): number {
  const r = Math.PI / 180;
  const c = Math.sin(p1 * r) * Math.sin(p2 * r) + Math.cos(p1 * r) * Math.cos(p2 * r) * Math.cos((l1 - l2) * r);
  return Math.acos(Math.max(-1, Math.min(1, c))) / r;
}

/**
 * The stops of your route line: up to `max` places, spread out across the world (each next pick is
 * the one farthest from those already chosen), then visited in nearest-next order starting from the
 * favourite, so the lines read as one trip instead of a tangle.
 */
export function routeStops(p: Places, max = 8): string[] {
  const pool = [...new Set([...(p.fav ? [p.fav] : []), ...[...p.countries].sort()])];
  if (pool.length < 2) return [];
  const d = (a: string, b: string) => angularDistance(coordOf(a), coordOf(b));
  const chosen = [pool[0]];
  while (chosen.length < Math.min(max, pool.length)) {
    let best = '';
    let far = -1;
    for (const c of pool) {
      if (chosen.includes(c)) continue;
      const near = Math.min(...chosen.map((x) => d(x, c)));
      if (near > far) [best, far] = [c, near];
    }
    chosen.push(best);
  }
  const order = [chosen[0]];
  const left = chosen.slice(1);
  while (left.length) {
    const last = order[order.length - 1];
    let i = 0;
    left.forEach((c, j) => d(last, c) < d(last, left[i]) && (i = j));
    order.push(...left.splice(i, 1));
  }
  return order;
}
