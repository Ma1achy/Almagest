import { solarLuminosityW } from '../../core/physics/constants';
import chem from './data/chem.json';
import sources from './data/sources.json';
import { type World, VERSION } from './record';
import * as L from './laws';
import { fig, hash } from '../../makers/life/alien/body-plans/num';

export const CHEMS = new Map<string, L.Chem>(chem.rows.map(r => [r.id, r]));
export const SOURCES: Record<string, unknown> = sources;
export interface Fault { rule: string; says: string }
export interface Facts {
  g: number;
  density: number;
  light: number;
  bare: number;
  tau: number;
  year: number;
  tide: number;
  sunWide: number;
  hostWide: number;
  boils: number | null;
  melts: number | null;
  grip: number;
  day: number;
  airDensity: number;
  need: number | null;
  gets: number | null;
  K: number | null;
  held: number;
}
const NOPLACE = new Set(['cloud', 'ring', 'built', 'star', 'compact']);

export function facts(w: World): Facts {
  const s = L.surfaceSpanK(w);
  const c = w.life ? CHEMS.get(w.life.chem) : undefined;
  const sup = w.life ? (w.life.gets ?? L.supply(w, w.life.feeds)) : null;
  return {
    g: L.gravity(w.body.mass, w.body.radius),
    density: L.density(w.body.mass, w.body.radius),
    light: L.light(w),
    bare: L.bare(w),
    tau: L.tauWanted(w),
    year: L.year(w),
    tide: L.tide(w),
    sunWide: L.sunWidth(w),
    hostWide: w.host ? L.wide(2 * w.host.radius * L.RE, w.host.far * 1e6) : 0,
    melts: s ? s[0] - 273.15 : null,
    boils: s ? s[1] - 273.15 : null,
    grip: L.grip(w),
    day: w.body.day,
    airDensity: L.airDensity(w),
    need: c && w.life ? L.upkeep(c, w.T + 273.15) * w.life.stand : null,
    gets: sup,
    K: w.people ? L.kardashev(w.people.power) : null,
    held: L.held(w),
  };
}

const PUFF = /\b(breathtaking|stunning|majestic|ethereal|otherworldly|tapestry|testament|whispers?|dance[sd]?|dancing|symphony|haunting|mesmeri[sz]ing|timeless|awe|epic|mystical|shimmering beauty|breath-taking)\b/i;

export function faults(w: World): Fault[] {
  const e: Fault[] = [];
  const f = facts(w);
  const add = (rule: string, says: string) => { e.push({ rule, says }); };
  const b = w.body;
  const solid = !NOPLACE.has(b.kind);
  const T = w.T + 273.15;
  if (w.v !== VERSION) add('form', `version ${w.v}`);
  if (!/^[A-Z][a-z]+$/.test(w.name) || w.name.length > 11) add('form', 'name is one short word');
  if (w.id !== w.name.toLowerCase()) add('form', 'id is the name in small letters');
  const texts = {
    idea: w.idea,
    ground: w.ground,
    weather: w.weather,
    sky: w.sky,
    see: w.see,
    later: w.later,
    where: w.stand.where,
    when: w.stand.when,
    title: w.title,
  };
  for (const [k, v] of Object.entries(texts)) {
    if (!v || v.length < 4) add('form', `${k} is empty`);
    else if (v.length > 260) add('form', `${k} is too long (${v.length})`);
  }
  const text = JSON.stringify(w);
  const p = text.match(PUFF);
  if (p) add('form', `a word for show: ${p[0]}`);
  if (/\u2014/.test(text)) add('form', 'long dash');
  if (!w.uses.length) add('form', 'no maker named');
  if (!w.lends.length) add('form', 'lends nothing');
  if (!w.look.land.kind) add('form', 'no look');
  if (w.honesty === 'speculative' && !w.sources.length) add('source', 'speculative without a source');
  for (const s of w.sources) if (!(s in SOURCES)) add('source', `unknown source ${s}`);
  if (w.honesty === 'invented' && !w.broken.length && !/OURS|invent/i.test(text)) {
    add('source', 'invented, but does not say which part');
  }
  if (w.group === 'people' && !w.people) add('form', 'people group without people');
  if (w.group === 'life' && !w.life) add('form', 'life group without life');
  if (w.body.kind === 'moon' && !w.host) add('form', 'a moon without a host');
  for (const s of w.stars) {
    if (/^(sun|dwarf|white star|red dwarf|orange dwarf)$/.test(s.kind)) {
      const life = 10 * s.mass / s.lum;
      if (b.age > life * 1.05) {
        add('star-age', `the star lives ${fig(life)} thousand million years, the world is ${b.age}`);
      }
    }
  }
  if (solid) {
    const bounds: Record<World['body']['made'], [number, number]> = {
      rock: [2300, 9500],
      iron: [5500, 15000],
      ice: [700, 4200],
      gas: [40, 9000],
      other: [100, 20000],
    };
    const [lo, hi] = bounds[b.made];
    if (f.density < lo || f.density > hi) add('density', `${Math.round(f.density)} kg/m3 for ${b.made}`);
    if (f.held <= 0) add('spin', 'its spin would throw the ground off');
  }
  if (w.host && solid) {
    const [a, z] = L.room(w);
    if (w.host.far < a) add('moon-room', `inside the Roche limit, ${fig(a)} thousand km`);
    if (w.host.far > z) add('moon-room', `the star takes it away beyond ${fig(z)} thousand km`);
  }
  if (solid && b.kind !== 'small' && (w.host || w.stars.length)) {
    const t = L.lockTime(w);
    if (b.locked && t > b.age * 3) add('lock', `would take ${fig(t)} thousand million years to hold one face`);
    if (!b.locked && t < b.age / 30 && b.ecc < 0.1) {
      add('lock', `should hold one face after ${fig(t)} thousand million years`);
    }
  }
  if (solid && b.kind !== 'giant') {
    const most = L.tauMost(w);
    if (f.tau > most) {
      add('warmth', `${Math.round(f.bare - 273.15)} C bare; ${Math.round(w.T)} C asks for a depth of ${fig(f.tau)}, this air gives at most ${fig(most)}`);
    }
    if (T < f.bare * 0.9) add('warmth', `colder than its light allows: ${Math.round(f.bare - 273.15)} C bare`);
  }
  if (solid && w.air.p > 1e-3 && f.grip < (b.kind === 'giant' ? 0.9 : 5.5)) {
    add('air-kept', `the air leaks away: escape is ${fig(f.grip)} times the speed of its gas, 6 is wanted`);
  }
  if (w.air.p > 1e-6 && !Object.keys(w.air.mix).length) add('form', 'air of nothing');
  if (w.liquid.cover > 0) {
    if (f.boils === null || f.melts === null) {
      add('liquid', `${w.liquid.what} is never liquid under ${w.air.p} bar`);
    } else if (w.T + w.swing < f.melts - 3 || w.T - w.swing > f.boils) {
      add('liquid', `${w.liquid.what} is liquid from ${Math.round(f.melts)} to ${Math.round(f.boils)} C, it is ${w.T}`);
    }
  }
  if (w.life) {
    const c = CHEMS.get(w.life.chem);
    if (!c) add('chem', `no row ${w.life.chem}`);
    else {
      if (T + w.swing < c.from || T - w.swing > c.to) {
        add('chem', `${c.id} lives from ${Math.round(c.from - 273)} to ${Math.round(c.to - 273)} C`);
      }
      if (w.air.p < c.low || w.air.p > c.high) add('chem', `${c.id} wants ${c.low} to ${c.high} bar`);
      if (f.need !== null && f.gets !== null && f.need > f.gets * 1.05) {
        add('energy', `needs ${fig(f.need)} W/m2, gets ${fig(f.gets)}`);
      }
      if (f.gets === null) add('energy-open', `no law here for ${w.life.feeds}`);
    }
  }
  if (w.life?.gets !== undefined) {
    const most = L.supply(w, w.life.feeds);
    if (most !== null && w.life.gets > most * 1.5) {
      add('energy', `claims ${w.life.gets} W/m2 of ${w.life.feeds}, the law gives ${fig(most)}`);
    }
  }
  if (w.people && w.people.power > 0) {
    const R = b.radius * L.RE;
    const sun = f.light * L.SUN * 3.14159 * R * R;
    const star = w.stars.reduce((s, a) => s + a.lum * solarLuminosityW, 0);
    if (
      solid && b.kind !== 'giant' && w.people.power < star && w.people.power < sun
      && w.people.power > 0.03 * sun + b.inner * 12.57 * R * R && w.people.power > 1e15
    ) {
      add('people-power', `their waste heat, ${fig(w.people.power)} W, would warm the world beside ${fig(sun)} W of daylight`);
    }
    if (star > 0 && w.people.power > star * 1.01) add('people-power', 'more than their star gives');
    const o = w.air.mix['O2'] ?? 0;
    if (
      /\b(iron|steel|smelt|forge|engine)/i.test(w.people.high) && o * w.air.p < 0.13
      && w.people.state !== 'gone' && !/without (open )?fire|no fire/i.test(w.people.high)
      && w.people.power < 1e14 && solid
    ) {
      add('fire', 'metal without enough oxygen for a flame');
    }
  }
  return e;
}

export const open = (w: World): Fault[] =>
  faults(w).filter(f => f.rule !== 'energy-open' && !w.broken.some(b => b.rule === f.rule));
export const idle = (w: World): string[] => {
  const f = new Set(faults(w).map(x => x.rule));
  return w.broken.filter(b => b.rule !== 'invented' && !f.has(b.rule)).map(b => b.rule);
};
export function together(ws: World[]): string[] {
  const e: string[] = [];
  const seen = new Map<string, string>();
  for (const w of ws) {
    for (const k of [w.id, 'seed ' + w.seed, 'idea ' + w.idea]) {
      if (seen.has(k)) e.push(`${w.id} and ${seen.get(k)} share ${k}`);
      seen.set(k, w.id);
    }
  }
  const words = (w: World) => new Set((w.idea + ' ' + w.title).toLowerCase().match(/[a-z]{5,}/g) ?? []);
  const W = ws.map(words);
  for (let i = 0; i < ws.length; i++) {
    for (let j = i + 1; j < ws.length; j++) {
      let n = 0;
      for (const x of W[i]!) if (W[j]!.has(x)) n++;
      const s = n / Math.max(9, Math.min(W[i]!.size, W[j]!.size));
      if (s > 0.5) e.push(`close in words: ${ws[i]!.id}, ${ws[j]!.id} (${fig(s, 2)})`);
    }
  }
  return e;
}
export { hash };
