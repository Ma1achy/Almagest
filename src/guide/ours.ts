/** The star system one is in, handed to the guide in the shapes it reads. What the record does not hold is left out: no life, no peoples, no fires, no rain. */
import { given, type State } from './standin/world';
import type { System, World, WorldKind } from './shapes';
import { fact, type Guide, type Page } from './record';
import { systemGuide, type SystemInput } from './layers/system';
import type { Name } from '../photometric/census/chance';
import { livingPlanet } from '../photometric/body/system';
import { levelOver } from '../photometric/body/living/globe';
import { wet } from '../photometric/body/living/record';
import { AU, DAY, EARTH_KG, EARTH_M, gravity, luminosity, pairOf, periodOf, stars, starsUnder, SUN_KG, SUN_M, type Body, type StarSystem } from '../universe/systems/record';

const SUN_W = 3.828e26, DEG = 180 / Math.PI;
const kindOf = (b: Body): WorldKind => b.make === 'giant' ? b.warmth > 900 ? 'hot giant' : 'gas giant' : b.make === 'neptune' ? b.mass < 10 * EARTH_KG ? 'gas dwarf' : 'ice giant' : b.make === 'sea' ? b.warmth > 373 ? 'steam world' : 'ocean world' : b.make === 'ice' ? 'ice world' : b.warmth > 1100 ? 'lava world' : b.air > 500 ? 'desert world' : 'rock world';
/** Share of a sea world under open water: what is drawn, less what is frozen. */
function seaOf(s: StarSystem, b: Body) { if (b.make !== 'sea') return 0; const p = livingPlanet(s, b); if (p.warmth <= 235 || !wet(p)) return 0; let cold = 0; for (let i = 0; i < 100; i++) cold += Math.min(1, Math.max(0, (271 - levelOver(p, (i + .5) / 100)) / 7)); return p.water * (1 - cold / 100); }
const nameOf = (s: StarSystem, b: { id: string }): Name => ({ hi: s.spec.seed >>> 0, lo: [...b.id].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) >>> 0, 7) });

function worldOf(s: StarSystem, b: Body, sun: Body, au: number, moons: World[]): World {
  const solid = !['giant', 'neptune'].includes(b.make), year = periodOf(s, b.id), turn = Math.abs(b.day), w: World = { name: nameOf(s, b), kind: kindOf(b), mass: b.mass / EARTH_KG, radius: b.radius / EARTH_M, kelvin: b.warmth, far: b.kind === 'moon' ? b.orbit!.a / 1e6 : b.orbit!.a / AU, bright: .3, water: b.make === 'sea' ? .7 : 0, rings: !!b.ring, moons, life: false, people: false };
  // From noon to noon: the turn less the way gone round the sun meanwhile.
  const noon = b.locked ? year : Math.abs(1 / (1 / (b.day || Infinity) - (b.kind === 'moon' ? 0 : 1 / year))), light = starsUnder(s, b.about ?? '').concat(b.kind === 'moon' ? [sun] : []).reduce((t, x) => t + luminosity(x), 0) || luminosity(sun), sea = seaOf(s, b);
  const state: State = { name: w.name, kind: w.kind, g: gravity(b), radius: b.radius / 1000, p: solid ? b.air / 1e5 : 1, air: solid ? b.air * .03 / (8.314 * Math.max(30, b.warmth)) : 0, o2: 0, t: b.warmth - 273.15, swing: 0, star: sun.temperature, flux: light / (4 * Math.PI * (au * AU) ** 2), locked: b.locked, day: (Number.isFinite(noon) ? noon : turn) / 3600, year: year / DAY, tilt: b.tilt * DEG, rain: 0, marsh: 0, wind: 0, sea, fire: 0, age: s.spec.age, life: false, people: false, rings: w.rings, suns: stars(s).length, moons: moons.length };
  given.set(w, state); return w;
}
/** The suns, the one meant first. */
const sunsFrom = (s: StarSystem, k: number) => { const all = stars(s); return k ? [all[k]!, ...all.filter((_, i) => i !== k)] : all; };
/** Worlds of a sun: round itself, or round a pair it belongs to, which counts for the first of the pair only. */
const worldsOfSun = (s: StarSystem, main: Body) => s.bodies.filter(b => b.kind === 'planet' && b.orbit && (b.about === main.id || !!b.about && !!pairOf(s, b.about) && starsUnder(s, b.about)[0] === main)).sort((x, y) => x.orbit!.a - y.orbit!.a);
/** Null where the record's main body is no star. `k`: which of its suns. */
export function inputOf(s: StarSystem, id: string, name: string, called: (id: string) => string, k = 0): SystemInput | null {
  const suns = sunsFrom(s, k), main = suns[0]; if (!main || main.fed) return null;
  // The guide has letters for three suns.
  const moonsOf = (b: Body) => s.bodies.filter(m => m.kind === 'moon' && m.about === b.id && m.orbit).sort((x, y) => x.orbit!.a - y.orbit!.a);
  const planets = worldsOfSun(s, main).slice(0, 10), apart = (x: Body) => s.pairs.find(p => starsUnder(s, p.id).includes(x) && starsUnder(s, p.id).includes(main))?.orbit.a ?? 0;
  const system: System = { suns: suns.slice(0, 3).map((x, i) => ({ mass: x.mass / SUN_KG, light: luminosity(x) / SUN_W, kelvin: x.temperature, far: i ? apart(x) / AU : 0, dead: x.radius < .05 * SUN_M })), worlds: planets.map(b => worldOf(s, b, main, b.orbit!.a / AU, moonsOf(b).slice(0, 10).map(m => worldOf(s, m, main, b.orbit!.a / AU, [])))) };
  return { id, name, seed: nameOf(s, main), age: s.spec.age, family: main.radius > 5 * SUN_M ? 'giant' : 'star', system, names: planets.map(b => ({ name: called(b.id), moons: moonsOf(b).slice(0, 10).map(m => called(m.id)) })) } as SystemInput;
}
/** Which body a page is about. */
export function bodyOfPage(s: StarSystem, page: string): Body | undefined {
  const m = /\/(?:s(\d+)|p(\d+)(?:\/(?:m(\d+)|r))?)$/.exec(page); if (!m) return undefined; const suns = sunsFrom(s, Number(/~(\d+)\//.exec(page)?.[1] ?? 0)); if (m[1]) return suns[Number(m[1]) - 1];
  const p = worldsOfSun(s, suns[0]!)[Number(m[2]) - 1];
  return m[3] ? s.bodies.filter(x => x.kind === 'moon' && x.about === p?.id && x.orbit).sort((x, y) => x.orbit!.a - y.orbit!.a)[Number(m[3]) - 1] : p;
}
/** The guide of the system. The branch supposed a belt wherever two worlds leave room; here stand the belts of the record. */
export function ourSystem(s: StarSystem, id: string, name: string, called: (id: string) => string, k = 0): Guide | null {
  const o = inputOf(s, id, name, called, k); if (!o) return null;
  const g = systemGuide(o), far = o.system.worlds.map(w => w.far * AU), sun = o.system.suns[0]!.mass, belts: Page[] = [];
  if (!k) s.belts.forEach((b, i) => {
    const mid = Math.sqrt(b.inner * b.outer), au = mid / AU, k = far.findIndex(a => a > mid), inside = o.names[k - 1]?.name, outside = o.names[k]?.name;
    belts.push({ id: `${id}/b${i + 1}`, layer: 'system', kind: 'belt', group: 'Rings and belts', name: s.belts.filter(x => x.name === b.name).length > 1 ? `${b.name} ${1 + s.belts.slice(0, i).filter(x => x.name === b.name).length}` : b.name, seed: nameOf(s, b), truth: 'made', rule: { across: .1, bands: ['visible', 'infrared'] }, hints: ['Dust, catching the light.'],
      facts: [inside && outside ? fact('belt-between', { a: inside, b: outside }, .4) : fact('belt-year', { years: Math.sqrt(au ** 3 / sun) }, .4), fact('belt-warm', { au }, .3, 'infrared'), ...(inside && outside ? [fact('belt-year', { years: Math.sqrt(au ** 3 / sun) }, .4, 'motion')] : [])] });
  });
  // The branch reckons a round from the first sun alone; the record knows what each one goes round.
  const timed = (p: Page): Page => { const b = bodyOfPage(s, p.id); if (!b?.orbit || p.kind === 'rings') return p; const days = periodOf(s, b.id) / DAY; return { ...p, facts: p.facts.map(q => q.key === 'year' || q.key === 'moon-round' ? { ...q, v: { ...q.v, days, hours: days * 24 } } : q) }; };
  return { ...g, pages: [...g.pages.filter(p => p.kind !== 'belt' && !(k && /\/s\d+$/.test(p.id))).map(timed), ...belts] };
}
/** Every guide of a system: the first tells of all its suns, and each further sun with worlds has one for those. */
export const ourSystems = (s: StarSystem, id: string, name: string, called: (id: string) => string): Guide[] => stars(s).flatMap((x, k) => k && !worldsOfSun(s, x).length ? [] : ourSystem(s, k ? `${id}~${k}` : id, k ? called(x.id) : name, called, k) ?? []);
