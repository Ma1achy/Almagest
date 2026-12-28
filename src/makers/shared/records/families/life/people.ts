import { ALL_PEOPLE_BASES, MOVER_SPECS, type PeopleBaseRecord } from '../../../../built/settlements/records';
import { HOLDS, type Family } from '../../family';
import type { Amount, NumberHandle, Path } from '../../form';
import { numberAt } from '../../places';
import { FRAME } from '../../sketch/svg';

// source: OURS, how far a people of one world's kind may differ from its base
const APART = 1.25;
const SIZES: Readonly<Record<string, readonly [unit: string, ...at: Path[]]>> = {
  height: ['m', ['body', 'heightM'], ['body', 'doorHeightM'], ['body', 'reachM'], ['body', 'stepRiseM']], mass: ['kg', ['body', 'massKg']], breadth: ['m', ['body', 'doorWidthM']], 'least room': ['m2', ['body', 'minRoomM2']],
  household: ['heads', ['demography', 'householdSize']], generation: ['years', ['demography', 'generationYears']], 'rank of towns': ['power', ['demography', 'rankExponent']], density: ['heads/km2', ['demography', 'densePerKm2']],
  growth: ['a year', ['demography', 'annualGrowthRate']], 'land a head': ['ha', ['food', 'landPerHeadHa']], piece: ['t', ['maxPieceTonnes']], power: ['W', ['powerPerHeadW']],
};
const SHARES = ['society', 'habits'] as const, WHOLES = ['senses', 'food', 'craft', 'environment'] as const;
const NOT_MIXED: ReadonlySet<string> = new Set(['landPerHeadHa', 'bandNm', 'tempRangeC', 'medium', 'solvent']);

const even = (at: readonly Path[], unit: string, range: Amount['range'], group?: string): Amount => ({ scale: 'even', at, unit, range, ...group && { group, hangs: 0.7 } });
function handles(people: PeopleBaseRecord) {
  const numbers: Record<string, NumberHandle> = {};
  for (const [key, [unit, ...at]] of Object.entries(SIZES)) { const v = numberAt(people, at[0]!); numbers[key] = even(at, unit, [v / APART, v * APART], unit === 'm' || unit === 'kg' ? 'body' : undefined); }
  for (const part of SHARES) for (const [key, v] of Object.entries(people[part])) numbers[`${part} ${key}`] = even([[part, key]], 'share', [v / APART, Math.min(1, v * APART)]);
  for (const part of WHOLES) for (const [key, v] of Object.entries(people[part])) if (typeof v === 'number' && !NOT_MIXED.has(key)) numbers[`${part} ${key}`] = even([[part, key]], 'share', [v, v]);
  for (const end of [0, 1] as const) { const v = people.environment.tempRangeC[end]; numbers[end ? 'warmest' : 'coldest'] = even([['environment', 'tempRangeC', end], ['causesNeeded', end ? 'maxTempK' : 'minTempK']], 'C', [v, v]); }
  return { numbers, choices: {}, parts: { movers: { fits: 'movers' }, sacred: { fits: 'sacred' } } };
}

const hauls = (people: PeopleBaseRecord) => people.movers.some(m => MOVER_SPECS[m].costPerTonneKm < 0.02);
export const peoples: Family<PeopleBaseRecord, PeopleBaseRecord> = {
  name: 'people', kind: 'people',
  laws: [
    { name: 'Steel is made of iron', judge: p => p.craft.steel <= p.craft.iron + 0.3 ? HOLDS : { holds: false, why: 'more steel than their iron allows', mended: { ...p, craft: { ...p.craft, steel: p.craft.iron + 0.3 } } } },
    { name: 'Concrete needs lime', judge: p => p.craft.concrete <= 0.5 || p.craft.lime >= 0.3 ? HOLDS : { holds: false, why: 'concrete without lime', mended: { ...p, craft: { ...p.craft, lime: 0.3 } } } },
    { name: 'Rails are iron', judge: p => p.craft.iron >= 0.4 || !p.movers.includes('train') ? HOLDS : { holds: false, why: 'trains without iron', mended: { ...p, movers: p.movers.filter(m => m !== 'train') } } },
    { name: 'Lifts hang on steel', judge: p => p.craft.steel >= 0.2 || !p.usesLifts ? HOLDS : { holds: false, why: 'lifts without steel', mended: { ...p, usesLifts: false } } },
    { name: 'Food from afar comes cheaply', judge: p => p.food.brought <= 0.3 || hauls(p) ? HOLDS : { holds: false, why: 'food is brought with nothing cheap to carry it', mended: { ...p, movers: [...p.movers, 'barge'] } } },
  ],
  originals: () => ALL_PEOPLE_BASES.map(p => {
    const { minTempK, maxTempK } = p.causesNeeded;
    return { id: `people:${p.id}`, name: p.id, author: 'hand', body: p, goesWith: [p.environment.medium], imagined: 'peoples', causes: { warmth: [minTempK - 20, minTempK, maxTempK, maxTempK + 20] } };
  }),
  handles,
  lent: (p, slot, donor) => slot === 'movers' ? { ...p, movers: donor.movers, usesLifts: donor.usesLifts } : slot === 'sacred' ? { ...p, sacred: donor.sacred } : p,
  named: (p, id, name) => ({ ...p, id, baseSummary: name }),
  build: p => p,
  rough({ body: { heightM, doorWidthM, doorHeightM } }) {
    const k = (FRAME.height - 30) / Math.max(heightM, doorHeightM), foot = FRAME.height - 18, box = (x: number, w: number, h: number) => `<rect x="${x.toFixed(1)}" y="${(foot - h * k).toFixed(1)}" width="${(w * k).toFixed(1)}" height="${(h * k).toFixed(1)}" fill="none" stroke="#ccc"/>`;
    return `${box(FRAME.width / 2, doorWidthM, doorHeightM)}<line x1="${FRAME.width / 3}" y1="${foot}" x2="${FRAME.width / 3}" y2="${(foot - heightM * k).toFixed(1)}" stroke="#69c"/><text x="${FRAME.width / 2}" y="${FRAME.height - 6}" fill="#ccc" font-size="9" text-anchor="middle">${heightM.toFixed(2)} m tall, door ${doorWidthM.toFixed(2)} by ${doorHeightM.toFixed(2)} m</text>`;
  },
};
