import { broken } from '../../core/result';
import { type World, type Part, type Star, VERSION } from './record';
import * as L from './laws';
import { asks } from './asks';
import { fig, hash, pow } from '../../makers/life/alien/body-plans/num';

const TEFF: [number, number][] = [
  [0.08, 2400], [0.1, 2700], [0.15, 3000], [0.2, 3150], [0.3, 3350], [0.4, 3500],
  [0.5, 3700], [0.6, 4050], [0.7, 4500], [0.8, 5000], [0.9, 5400], [1, 5772],
  [1.1, 6000], [1.3, 6450], [1.5, 7000], [2, 8700], [3, 11500], [8, 21000], [20, 33000],
];
const teff = (m: number) => {
  let i = 1;
  while (i < TEFF.length - 1 && TEFF[i]![0] < m) i++;
  const [a, b] = [TEFF[i - 1]!, TEFF[i]!];
  const f = Math.min(1, Math.max(0, (m - a[0]) / (b[0] - a[0])));
  return Math.round((a[1] + (b[1] - a[1]) * f) / 10) * 10;
};
const lum = (m: number) => m < 0.43 ? 0.23 * pow(m, 2.3) : m < 2 ? pow(m, 4) : 1.4 * pow(m, 3.5);
const STAR_KINDS: Record<string, string> = {
  WD: 'white dwarf', RG: 'red giant', NS: 'neutron star', BD: 'brown dwarf', BH: 'black hole',
  M: 'red dwarf', K: 'orange dwarf', G: 'sun', F: 'white star', A: 'white star',
  B: 'blue star', O: 'blue star', T: 'young star',
};
function star(t: string): Star & { S?: number } {
  const [n, at] = t.trim().split('@');
  const m = n!.match(/^([A-Z]+)([\d.e-]+)(?:\/([\d.e-]+)\/([\d.e-]+))?$/);
  if (!m) broken('star ' + t);
  const mass = +m[2]!;
  const kind = STAR_KINDS[m[1]!] ?? 'star';
  const s: Star & { S?: number } = {
    kind,
    mass,
    lum: m[3] ? +m[3] : fig(lum(mass)),
    teff: m[4] ? +m[4] : teff(mass),
    far: 1,
  };
  if (at?.endsWith('au')) s.far = parseFloat(at);
  else if (at?.startsWith('S')) s.S = +at.slice(1);
  else s.S = -1;
  return s;
}
const num = (codes: string[], c: string): number | undefined => {
  const f = codes.find(x => new RegExp('^' + c + '-?[\\d.]').test(x));
  return f ? +f.slice(c.length) : undefined;
};
const parts = (t: string | undefined): Part[] => (t ?? '').split(/\s+/).filter(Boolean).map(x => {
  const m = x.match(/^([a-z]+)(\d)?(?:x(\d+))?$/);
  if (!m) broken('part ' + x);
  return { kind: m[1]!, size: +(m[2] ?? 5), n: +(m[3] ?? 1) };
});

export interface Short {
  b: string;
  s?: string;
  h?: string;
  m?: string;
  air?: string;
  T: string;
  l?: string;
  wind?: number;
  g: string;
  w: string;
  y: string;
  idea: string;
  see: string;
  later: string;
  at: string;
  when: string;
  life?: [string, string, string, string, string];
  ppl?: [string, string, string, string, string, string, string];
  look: string;
  uses?: string;
  needs?: string[];
  lends: string;
  src?: string;
  broken?: [string, string][];
}

export function world(name: string, group: string, honesty: string, title: string, o: Short): World {
  const c = o.b.split(/\s+/);
  const head = c[0]!;
  const bodyKinds: Record<string, string> = { P: 'planet', M: 'moon', S: 'small', G: 'giant' };
  const k = head.match(/^X:([a-z]+)$/) ? head.slice(2) : bodyKinds[head[0]!]!;
  const made = c.includes('pf') ? 'iron' : c.includes('pi') ? 'ice' : c.includes('pn') || k === 'giant' ? 'gas' : c.includes('po') || head.startsWith('X') ? 'other' : 'rock';
  const [Ts, sw] = o.T.split(/\s+/).map(Number) as [number, number | undefined];
  const [p, ...mx] = (o.air ?? '0').split(/\s+/);
  const mix: Record<string, number> = {};
  for (let i = 0; i < mx.length; i += 2) mix[mx[i]!] = +mx[i + 1]!;
  if (+p! > 1e-6 && !mx.length) mix['N2'] = 1;
  let radius = num(c, 'R');
  let mass = head.startsWith('X') ? num(c, 'm') ?? 1 : k === 'small' ? 0 : +head.slice(1);
  if (k === 'small') {
    const r = num(c, 'r')! * 1000;
    const d = made === 'ice' ? 900 : made === 'iron' ? 6500 : 2400;
    radius = r / L.RE;
    mass = 4 / 3 * 3.141592653589793 * r * r * r * d / L.ME;
  }
  if (radius === undefined) {
    radius = made === 'gas'
      ? (mass > 60 ? 11 * pow(mass / 318, 0.04) : pow(mass, 0.55))
      : (made === 'ice' ? 1.28 : made === 'iron' ? 0.78 : 1) * (mass < 1 ? pow(mass, 0.31) : pow(mass, 0.27));
  }
  const stars = (o.s ?? '').split('+').filter(x => x.trim()).map(star);
  const h = o.h?.split(/\s+/);
  const host = h
    ? {
        mass: +h[0]!,
        radius: num(h, 'R') ?? (+h[0]! > 60 ? fig(11 * pow(+h[0]! / 318, 0.04)) : fig(pow(+h[0]!, 0.27))),
        far: num(h, '@')!,
        rings: h.includes('ring'),
        ...(num(h, 'K') ? { glow: num(h, 'K')! } : {}),
      }
    : undefined;
  const albedo = num(c, 'b') ?? (+p! < 1e-4 ? 0.15 : 0.3);
  const inner = num(c, 'i') ?? (made === 'gas' ? 5 : k === 'small' ? 0 : 0.06);
  const w: World = {
    v: VERSION,
    id: name.toLowerCase(),
    name,
    title,
    seed: hash(name) % 1000000,
    group: group as World['group'],
    honesty: honesty as World['honesty'],
    sources: o.src?.split(/\s+/) ?? [],
    idea: o.idea,
    body: {
      kind: k as World['body']['kind'],
      made,
      mass: fig(mass, 4),
      radius: fig(radius, 4),
      day: num(c, 'd') ?? 24,
      locked: c.includes('L'),
      tilt: num(c, 't') ?? 0,
      ecc: num(c, 'e') ?? 0.01,
      age: num(c, 'a') ?? (stars[0] ? fig(Math.min(4.5, 5 * stars[0].mass / Math.max(1e-6, stars[0].lum)), 2) : 6),
      inner,
      albedo,
    },
    stars: [],
    ...(host ? { host } : {}),
    moons: (o.m ?? '').split(/\s+/).filter(Boolean).map(x => {
      const [m, d] = x.split('@').map(Number) as [number, number];
      return { mass: m, radius: fig(1.12 * pow(m, 1 / 3), 3), far: d };
    }),
    rings: c.includes('ring'),
    air: { p: +p!, mix },
    T: Ts,
    swing: sw ?? 5,
    wind: o.wind ?? (+p! > 1e-4 ? 6 : 0),
    liquid: { what: o.l?.split(/\s+/)[0] ?? 'none', cover: +(o.l?.split(/\s+/)[1] ?? 0) },
    ground: o.g,
    weather: o.w,
    sky: o.y,
    life: null,
    people: null,
    see: o.see,
    later: o.later,
    stand: { where: o.at, when: o.when },
    look: { land: { kind: 'plain', size: 3, n: 1 }, ground: 'rock', grow: [], beasts: [], build: [], sky: [] },
    uses: [],
    needs: o.needs ?? [],
    lends: o.lends.split(/,\s*/),
    asks: {},
    broken: (o.broken ?? []).map(([rule, why]) => ({ rule, why })),
  };
  if (stars[0]) {
    const s = stars[0];
    if (s.S !== undefined) {
      let S = s.S;
      if (S < 0) {
        const t = Ts + 273.15;
        const q = t * t * t * t * L.SB / (1 + 0.75 * L.tauUsual(+p!, mix['H2'] ?? 0));
        const others = host?.glow ? L.hostHeat({ ...w, stars: [] }) : 0;
        S = Math.max(1e-6, (q - inner - others) * 4 / (1 - albedo) / L.SUN);
        if (stars[1]) S = Math.max(S * 0.1, S - 0);
      }
      s.far = fig(Math.sqrt(s.lum / S), 4);
    }
  }
  w.stars = stars.map(({ S: _, ...s }) => s);
  if (w.stars[1] && w.stars[1].far < w.stars[0]!.far) {
    const near = w.stars[1].far;
    const tot = w.stars[0]!.lum + w.stars[1].lum;
    const f = fig(w.stars[0]!.far * Math.sqrt(tot / w.stars[0]!.lum), 4);
    w.stars[0]!.far = f;
    w.stars[1].far = f;
    w.stars[1].kind += `, ${near} au from the first`;
  }
  if (w.body.locked) {
    w.body.day = fig(
      host
        ? L.round((host.mass + mass) * L.ME, host.far * 1e6)
        : w.stars[0] ? L.round(w.stars[0].mass * L.MS, w.stars[0].far * L.AU) : 24,
    );
  }
  if (o.life) {
    const [codes, plans, web, moves] = [o.life[0], o.life[1], o.life[2], o.life[3]];
    const [chem, feeds, stand, gets] = codes.split(/\s+/);
    w.life = { chem: chem!, feeds: feeds as never, stand: +stand!, ...(gets ? { gets: +gets } : {}), plans, web, moves };
  }
  if (o.ppl) {
    const [who, state, power, high, build, why, ruins] = o.ppl;
    w.people = { who, state: state as never, power: +power, high, build, why, ruins };
  }
  const [land, ground, grow, beasts, build, sky] = o.look.split(';').map(x => x.trim());
  w.look = {
    land: parts(land)[0]!,
    ground: ground!,
    grow: parts(grow),
    beasts: parts(beasts),
    build: parts(build),
    sky: (sky ?? '').split(/\s+/).filter(Boolean),
  };
  const u = new Set<string>();
  if (w.air.p > 1e-3) u.add('planet-air');
  if (stars.length > 1) u.add('many-suns');
  if (host || w.moons.length) u.add('discs-systems');
  if (w.liquid.cover > 0.05 && ['water', 'brine', 'ammonia-water'].includes(w.liquid.what)) u.add('planet-ocean');
  if (w.rings || host?.rings) u.add('rings-ice-2');
  if (host && host.mass > 15) u.add('planet-giants');
  if (['planet', 'moon', 'small'].includes(k)) u.add('terrain-shared');
  if (w.air.p > 0.05 && w.liquid.cover > 0.03) u.add('planet-climate');
  if (w.life) u.add(w.life.chem === 'water-carbon' ? 'life-core' : 'other-life');
  if (w.life && /walk|swim|fly|crawl|run|hop|graz/.test(w.life.moves + w.life.plans)) {
    u.add('creature-generator');
    u.add('motion');
  }
  if (w.people) {
    if (k === 'built' || w.people.power > 1e16) u.add('space-builders');
    else { u.add('settlements'); u.add('buildings'); }
  }
  for (const x of (o.uses ?? '').split(/\s+/).filter(Boolean)) u.add(x);
  w.uses = [...u].sort();
  w.asks = asks(w);
  return w;
}
