import { build, type Need } from '../../made/old/architecture/architecture/build';
import { climeOf, fit, lend, PARTS, type Part, type Way, ways } from '../../made/old/architecture/architecture/way';
import type { Kind } from '../../made/old/architecture/buildings/kinds';
import { HOLDS, type Family } from '../family';
import type { Amount, Choice, Handles, NumberHandle, Path } from '../form';
import { numberAt } from '../places';
import { buildingSketch } from '../sketch/building';
import { byDegrees, byFactor, KELVIN, nearHome, tint } from './near';

const HOUSE: Need = { use: 'home', seed: 1, wealth: 0.5 };
const EARTH = { pullMs2: 9.81, airPa: 101325 }, MOON = { pullMs2: 1.62, airPa: 0 };
const TECH_BELOW = 0.2, TECH_TOP = 10;

const LENGTHS: Readonly<Record<string, [group: string, ...at: Path[]]>> = {
  width: ['body', ['plan', 'w', 0], ['plan', 'w', 1]], depth: ['body', ['plan', 'd']], 'storey height': ['body', ['plan', 'high']], raise: ['body', ['plan', 'raise']],
  bay: ['front', ['plan', 'bay']], 'window width': ['front', ['open', 'w']], 'window height': ['front', ['open', 'h']],
  'wall thickness': ['wall', ['wall', 't']], eaves: ['roof', ['roof', 'eaves']],
};
const SHARES: Readonly<Record<string, Path>> = { 'share of windows': ['open', 'share'], evenness: ['plan', 'even'] };
const COLOURS = ['wall', 'wood', 'accent'] as const;
const CHOICES: Readonly<Record<string, Path>> = { 'roof form': ['roof', 'form'], 'roof cover': ['roof', 'cover'], 'window head': ['open', 'head'] };
const steep = (way: Way) => way.roof.form !== 'flat' && way.roof.form !== 'none';

const known = ways();
const learnsFrom = (way: Way): Way[] => way.near.flatMap(id => known[id] ?? []);
const textAt = (way: Way, [part, field]: Path): string => String(Object.entries(way[part as Part]).find(([k]) => k === field)?.[1]);

function handles(way: Way): Handles {
  const numbers: Record<string, NumberHandle> = {}, put = (key: string, value: number, make: () => Amount) => { if (value > 0) numbers[key] = make(); };
  for (const [key, [group, ...at]] of Object.entries(LENGTHS)) { const v = numberAt(way, at[0]!); put(key, v, () => byFactor(v, at, 'm', { group, hangs: 0.7 })); }
  for (const [key, at] of Object.entries(SHARES)) { const v = numberAt(way, at); put(key, v, () => byFactor(v, [at], 'share', { most: Math.max(1, v) })); }
  if (steep(way)) numbers['roof pitch'] = byDegrees(way.roof.deg, [['roof', 'deg']], 0, 80, { group: 'roof', hangs: 0.7 });
  const [few, many] = way.plan.storeys;
  numbers['storeys of the poor'] = { scale: 'even', at: [['plan', 'storeys', 0]], unit: 'storeys', range: [Math.max(1, few - 1), few + 1], whole: true, group: 'storeys', hangs: 1 };
  numbers['storeys of the rich'] = { scale: 'even', at: [['plan', 'storeys', 1]], unit: 'storeys', range: [Math.max(1, many - 1), many + 1], whole: true, group: 'storeys', hangs: 1 };
  for (const c of COLOURS) if (way.colour[c].length) numbers[`${c} colour`] = tint(way.colour[c].map((_, i) => ['colour', c, i]), 'reflectance', { group: 'colour', hangs: 0.8 });
  const near = learnsFrom(way), choices: Record<string, Choice> = {};
  for (const [key, at] of Object.entries(CHOICES)) choices[key] = { at, options: [...new Set([way, ...near.filter(n => steep(n) === steep(way))].map(w => textAt(w, at)))] };
  return { numbers, choices, parts: Object.fromEntries(PARTS.map(p => [p, { fits: p }])) };
}

export const buildings: Family<Way, Kind> = {
  name: 'way of building', kind: 'building',
  laws: [{ name: 'It stands and sheds water', judge(way) { const { way: mended, why } = fit(way); return why.length ? { holds: false, why: why.join('; '), mended } : HOLDS; } }],
  originals: () => Object.values(known).map(way => {
    const climate = climeOf(way);
    return { id: `building:${way.id}`, name: way.title, author: 'hand', body: way, goesWith: [way.id, ...way.near],
      causes: { ...nearHome({ coldK: climate.cold + KELVIN, warmK: climate.warm + KELVIN, ...way.clime === 'moon' ? MOON : EARTH }), tech: [way.craft - TECH_BELOW, way.craft, TECH_TOP, TECH_TOP + 1] } };
  }),
  handles,
  lent: (way, slot, donor) => { const part = PARTS.find(p => p === slot); return part ? lend(way, part, donor) : way; },
  named: (way, id, name) => ({ ...way, id, title: name, cause: '', glance: '', care: '', words: {} }),
  build: way => build(way, HOUSE),
  rough: way => buildingSketch(build(way, HOUSE), way.colour),
};
