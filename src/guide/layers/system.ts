/** Pages of a star system: its suns, planets, moons, rings and belts, from the system record. Everything is worked out from masses, distances and light; nothing is drawn here but the belt. */
import { child, uniform, type Name } from '../../photometric/census/chance';
import { log, pow } from '../../universe/det';
import type { System, World } from '../shapes';
import { fact, type Fact, type Guide, type Page, VERSION } from '../record';
import { solid, stateOf } from '../standin/world';

export interface SystemInput { /** Catalogue number of the star. */ id: string; name: string; seed: Name; /** Gyr. */ age: number; family: string; system: System; names: readonly { name: string; moons: readonly string[] }[] }
/** 0 at the usual value, 1 at `far` times or a `far`th of it. */
export const off = (x: number, usual: number, far: number) => x > 0 ? Math.min(1, Math.abs(log(x / usual)) / log(far)) : 0;
const DEG = 57.29577951308232, AU = 1.495978707e11, SUN_R = 6.957e8, EARTH_R = 6.371e6;
/** Colour of a star as the eye has it. */
export const colourOf = (k: number) => k < 3700 ? 'orange-red' : k < 5000 ? 'orange' : k < 6000 ? 'yellow-white' : k < 7500 ? 'white' : 'blue-white';
const radiusOf = (s: { light: number; kelvin: number }) => Math.sqrt(s.light) * (5772 / s.kelvin) ** 2;
const KIND: Record<World['kind'], string> = { 'lava world': 'lava world', 'rock world': 'rock world', 'desert world': 'desert world', 'ocean world': 'ocean world', 'steam world': 'steam world', 'ice world': 'ice world', 'gas dwarf': 'small gas world', 'ice giant': 'ice giant', 'gas giant': 'gas giant', 'hot giant': 'hot giant' };
const ORDER = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

export function systemGuide(o: SystemInput): Guide {
  const { system: s, id } = o, pages: Page[] = [], main = s.suns[0]!, count = s.worlds.length;
  s.suns.forEach((q, i) => {
    const r = q.kelvin > 0 && q.light > 0 ? radiusOf(q) : 0, f: Fact[] = [], left = 10 * q.mass / Math.max(1e-6, q.light) - o.age;
    if (r) f.push(fact('sun-colour', { colour: colourOf(q.kelvin), kelvin: Math.round(q.kelvin) }, off(q.kelvin, 5200, 3)));
    f.push(fact('sun-worlds', { n: count }, count > 6 ? 0.7 : count < 2 ? 0.5 : 0.2, 'motion'));
    if (q.light > 0) f.push(fact('sun-light', { suns: q.light }, off(q.light, 0.6, 200), 'measure'));
    if (r) f.push(fact('sun-size', { suns: r }, off(r, 0.9, 12), 'scale'));
    f.push(fact('sun-mass', { suns: q.mass }, off(q.mass, 0.9, 12), 'measure'));
    if (!q.dead && o.family !== 'giant') f.push(left > 0.05 ? fact('sun-left', { age: o.age, left }, off(left, 6, 30), 'measure') : fact('sun-old', { age: o.age }, 0.7, 'measure'));
    if (q.kelvin < 3900 && !q.dead) f.push(fact('sun-flares', {}, 0.4, 'ultraviolet'));
    if (i) { const years = Math.sqrt(q.far ** 3 / (main.mass + q.mass)); f.push(fact('sun-far', { au: q.far, years }, off(q.far, 40, 200), 'motion')); }
    else if (s.suns.length > 1) f.push(fact('sun-pair', { n: s.suns.length }, s.suns.length > 2 ? 0.8 : 0.5));
    else f.push(fact('sun-alone', {}, 0.15));
    pages.push({ id: `${id}/s${i + 1}`, layer: 'system', kind: i ? 'second sun' : 'sun', group: 'Suns', name: i ? `${o.name} ${'ABC'[i]}` : o.name, truth: 'made', facts: f, rule: { across: 0.004, point: true }, moment: { doing: 'flare', say: 'a flare' }, hints: ['The light everything here is seen by.'], ...(r && { size: 2 * r * SUN_R }), seed: child(o.seed, 9000 + i) });
  });
  const year = (w: World) => 365.25 * Math.sqrt(w.far ** 3 / Math.max(0.05, main.mass)), rank = (v: (w: World) => number, w: World) => s.worlds.filter(q => v(q) > v(w)).length;
  s.worlds.forEach((w, i) => {
    const st = stateOf(w, s.suns, o.age), f: Fact[] = [], days = year(w), name = o.names[i]!.name, ground = solid(st), pid = `${id}/p${i + 1}`;
    f.push(fact('size', { earths: w.radius }, off(w.radius, 2, 6), 'scale'));
    f.push(fact('place', { nth: ORDER[i]!, n: count, last: i === count - 1 && count > 1 ? 1 : 0 }, 0.12));
    if (count > 2) { if (rank(q => q.radius, w) === 0) f.push(fact('largest', { n: count }, 0.45)); else if (rank(q => -q.radius, w) === 0) f.push(fact('smallest', { n: count }, 0.45)); if (rank(q => -q.kelvin, w) === 0) f.push(fact('coldest', { c: st.t }, 0.4, 'infrared')); }
    f.push(fact('warmth', { c: st.t }, off(w.kelvin, 260, 3.5), 'infrared', st.p > 1.5 && st.t > 5 && ground && w.kelvin > 278 * pow(main.light / (w.far * w.far), 0.25) ? { key: 'thick-air', v: { bar: st.p } } : { key: 'sunlight', v: { earths: main.light / (w.far * w.far) } }));
    f.push(fact('year', { days, hours: days * 24 }, off(days, 120, 40), 'motion', { key: 'orbit', v: { au: w.far } }));
    if (st.locked) f.push(fact('locked', {}, 0.45, 'motion', { key: 'close-tide', v: { au: w.far } })); else f.push(fact('day', { hours: st.day }, off(st.day, 24, 9), 'motion'));
    if (ground) { f.push(fact('pull', { g: st.g }, off(st.g, 9.81, 3), 'measure')); f.push(st.p > 0 ? fact('air', { bar: st.p }, off(st.p, 1, 40), 'ultraviolet') : fact('no-air', {}, 0.35, 'ultraviolet')); }
    else f.push(fact('no-ground', {}, 0.2, 'near'));
    f.push(fact('mass', { earths: w.mass }, off(w.mass, 3, 60), 'measure'));
    if (w.moons.length) f.push(fact('moons', { n: w.moons.length }, off(w.moons.length, 2, 4), 'near'));
    if (w.rings) f.push(fact('rings', {}, 0.6));
    if (ground && st.sea > 0) f.push(fact('sea', { share: st.sea, frozen: st.t < -2 ? 1 : 0 }, Math.abs(st.sea - 0.5) * 1.4));
    else if (ground && st.kind === 'ice world') f.push(fact('ice-over', {}, 0.2));
    else if (ground && st.kind !== 'lava world') f.push(fact('dry', {}, 0.2));
    if (st.kind === 'lava world') f.push(fact('molten', { c: st.t }, 0.8, 'night'));
    const across = 2 * Math.sqrt(1) * radiusOf(main) * SUN_R / (w.far * AU) * DEG;
    f.push(fact('sun-in-sky', { deg: across, times: across / 0.533 }, off(across, 0.533, 10), 'near'));
    const b = s.worlds[i + 1]; if (b) { const q = year(b) / days; for (const [x, y] of [[2, 1], [3, 2], [4, 3], [5, 3]] as const) if (Math.abs(q * y / x - 1) < 0.012) f.push(fact('step', { a: x, b: y, other: o.names[i + 1]!.name }, 0.8, 'motion')); }
    if (!st.locked && st.tilt > 34 || !st.locked && st.tilt < 4) f.push(fact('tilt', { deg: st.tilt }, st.tilt > 34 ? 0.55 : 0.25, 'motion'));
    if (st.fire > 0.55 && ground) f.push(fact('fires', {}, 0.45, 'infrared'));
    pages.push({ id: pid, layer: 'system', kind: KIND[w.kind], group: 'Planets', name, truth: 'made', facts: f, rule: { across: 0.03 }, moment: { doing: 'transit', say: 'crossing its sun' }, hints: ['Something goes round out there.', ground ? 'One with ground to stand on.' : 'One with no ground at all.'], size: 2 * w.radius * EARTH_R, seed: child(w.name, 9000) });
    if (w.rings) {
      // Ice is pulled apart inside about 2.4 radii; one round there takes this long.
      const R = 2.1 * w.radius * EARTH_R, hours = 2 * Math.PI * Math.sqrt(R ** 3 / (3.986e14 * w.mass)) / 3600;
      pages.push({ id: `${pid}/r`, layer: 'system', kind: 'rings', group: 'Rings and belts', name: `Rings of ${name}`, truth: 'made', facts: [fact('ring-owner', { world: name }, 0.3), fact('ring-round', { hours }, 0.5, 'motion', { key: 'too-close', v: {} }), fact('ring-wide', { km: 2 * R / 1000 * 1.15 }, 0.4, 'measure')], rule: { across: 0.12 }, moment: { doing: 'edge-on', say: 'seen edge-on' }, hints: ['A line of light where there should be none.'], size: 2.3 * R, seed: child(w.name, 9001) });
    }
    w.moons.forEach((m, j) => {
      const R = m.far * 1e6, moonDays = 2 * Math.PI * Math.sqrt(R ** 3 / (3.986e14 * w.mass)) / 86400, q = stateOf(m, s.suns, o.age, { days: moonDays, au: w.far }), wide = 2 * w.radius * EARTH_R / R * DEG, g: Fact[] = [];
      g.push(fact('moon-of', { world: name, n: w.moons.length, nth: ORDER[j]! }, 0.15)); g.push(fact('moon-size', { km: 2 * m.radius * 6371, share: m.radius / w.radius }, off(m.radius, 0.2, 6), 'scale'));
      g.push(fact('moon-round', { days: moonDays, hours: moonDays * 24 }, off(moonDays, 4, 20), 'motion')); g.push(fact('same-face', { world: name }, 0.25, 'motion', j ? undefined : { key: 'near-tide', v: { world: name } }));
      g.push(fact('world-in-sky', { world: name, times: wide / 0.533, deg: wide }, off(wide, 4, 8), 'near')); g.push(fact('warmth', { c: q.t }, off(m.kelvin, 150, 4), 'infrared')); g.push(fact('pull', { g: q.g }, off(q.g, 1.2, 8), 'measure'));
      if (m.kind === 'ice world') g.push(fact('ice-over', {}, 0.2)); else if (q.sea > 0) g.push(fact('sea', { share: q.sea, frozen: q.t < -2 ? 1 : 0 }, 0.8)); else g.push(fact('bare', {}, 0.15));
      g.push(q.p > 0.02 ? fact('air', { bar: q.p }, 0.8, 'ultraviolet') : fact('no-air', {}, 0.15, 'ultraviolet')); if (q.fire > 0.4) g.push(fact('fires', {}, 0.7, 'infrared'));
      pages.push({ id: `${pid}/m${j + 1}`, layer: 'system', kind: 'moon', group: 'Moons', name: o.names[i]!.moons[j]!, truth: 'made', facts: g, rule: { across: 0.02 }, moment: { doing: 'shadow', say: 'going into the shadow of its world' }, hints: ['A small light beside a larger one.'], size: 2 * m.radius * EARTH_R, seed: child(m.name, 9000) });
    });
  });
  // A belt where two worlds leave wide room between them: STAND-IN, the system record holds none yet.
  for (let i = 0; i + 1 < count; i++) {
    const a = s.worlds[i]!, b = s.worlds[i + 1]!, au = Math.sqrt(a.far * b.far);
    if (b.far / a.far > 2.35 && uniform(child(o.seed, 9100 + i), 1) < 0.6) { pages.push({ id: `${id}/b${i + 1}`, layer: 'system', kind: 'belt', group: 'Rings and belts', name: `The ${o.names[i]!.name} belt`, truth: 'made', facts: [fact('belt-between', { a: o.names[i]!.name, b: o.names[i + 1]!.name }, 0.4), fact('belt-warm', { au }, 0.3, 'infrared'), fact('belt-year', { years: Math.sqrt(au ** 3 / Math.max(0.05, main.mass)) }, 0.4, 'motion')], rule: { across: 0.1, bands: ['visible', 'infrared'] }, hints: ['Dust, catching the light.'], seed: child(o.seed, 9150 + i) }); break; }
  }
  return { id, layer: 'system', title: o.name, parent: { guide: 'u', page: '' }, version: VERSION, seed: o.seed, pages };
}
