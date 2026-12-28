import { WAY_BASE_LIST, WAY_FIELD_SPECS, type WayBaseId, type WayBodyRecord, type WayPartName, type WayParts } from '../../../built/ways/record';
import { HOLDS, type Family, type Law, type Verdict } from '../family';
import type { DesignRecord, Handles, NumberHandle, Original } from '../form';
import { moverSketch } from '../sketch/mover';
import { measuredHandles, type Bounds } from './measured';

const PARTS: readonly WayPartName[] = ['body', 'land', 'water', 'climb', 'air', 'burrow', 'inside', 'space', 'breath', 'warmth', 'fear', 'roads'];
const boundsOf = (part: WayPartName): Record<string, Bounds> => Object.fromEntries(Object.entries(WAY_FIELD_SPECS).flatMap(([key, { unit, range: [least, most] }]) => key.startsWith(`${part}.`) ? [[key.slice(part.length + 1), { least, most, unit }]] : []));
const BOUNDS = new Map(PARTS.map(part => [part, boundsOf(part)]));
const numbersIn = (part: object): Record<string, number> => Object.fromEntries(Object.entries(part).filter((entry): entry is [string, number] => typeof entry[1] === 'number'));

// source: PRIOR: how far kin may live from each other's climate; a kelvin is no thing to take a share of.
const KELVINS = ['minKelvin', 'comfortLowKelvin', 'comfortHighKelvin', 'maxKelvin'] as const, NEAR_K = 12;
function handles({ parts }: WayBodyRecord): Handles {
  const numbers: Record<string, NumberHandle> = {};
  for (const part of PARTS) {
    const own = numbersIn(parts[part]), bounds = BOUNDS.get(part) ?? {};
    for (const [key, handle] of Object.entries(measuredHandles(own, bounds, { [part]: Object.keys(bounds) }, ['parts', part]).numbers)) numbers[`${part}.${key}`] = handle;
  }
  for (const key of KELVINS) numbers[`warmth.${key}`] = { scale: 'even', at: [['parts', 'warmth', key]], unit: 'K', range: [Math.max(0, parts.warmth[key] - NEAR_K), parts.warmth[key] + NEAR_K], group: 'warmth', hangs: 0.9 };
  return { numbers, choices: {}, parts: Object.fromEntries(PARTS.map(part => [part, { fits: part }])) };
}

const changed = (body: WayBodyRecord, parts: Partial<WayParts>): WayBodyRecord => ({ ...body, parts: { ...body.parts, ...parts } });
const law = (name: string, judge: (body: WayBodyRecord) => Verdict<WayBodyRecord>): Law<WayBodyRecord> => ({ name, judge });
const laws = [
  law('a slope that tires is no steeper than the one that stops', body => {
    const { land } = body.parts;
    return land.gradeSlopeTan <= land.maxSlopeTan ? HOLDS : { holds: false, why: 'tires only on slopes it cannot climb', mended: changed(body, { land: { ...land, gradeSlopeTan: land.maxSlopeTan } }) };
  }),
  law('it flies between its lowest and its highest', body => {
    const { air } = body.parts;
    return !air.enabled || air.minClearanceM < air.maxAltitudeM ? HOLDS : { holds: false, why: 'has no height to fly at', mended: changed(body, { air: { ...air, minClearanceM: air.maxAltitudeM / 2 } }) };
  }),
  law('comfort lies within what it can bear', body => {
    const { warmth } = body.parts, { minKelvin, maxKelvin, comfortLowKelvin, comfortHighKelvin } = warmth;
    if (minKelvin >= maxKelvin) return { holds: false, why: 'can bear no warmth at all' };
    const low = Math.min(maxKelvin, Math.max(minKelvin, comfortLowKelvin)), high = Math.min(maxKelvin, Math.max(low, comfortHighKelvin));
    return low === comfortLowKelvin && high === comfortHighKelvin ? HOLDS : { holds: false, why: 'was at ease where it dies', mended: changed(body, { warmth: { ...warmth, comfortLowKelvin: low, comfortHighKelvin: high } }) };
  }),
  law('it can move', ({ parts: { land, water, air, burrow, space } }) =>
    land.enabled || water.canSwim || air.enabled || burrow.enabled || space.enabled ? HOLDS : { holds: false, why: 'cannot move in anything' }),
];

type Of = Pick<Original, 'causes' | 'goesWith' | 'imagined' | 'where'>;
// source: PRIOR: how warm, how heavy and in how much air each can live or work.
const OF: Readonly<Record<WayBaseId, Of>> = {
  walker: { causes: { warmth: [235, 278, 303, 328], pull: [1, 3, 15, 25], air: [35000, 60000, 300000, 1e6] }, goesWith: ['on foot'], imagined: 'peoples' },
  ant: { causes: { warmth: [268, 286, 309, 323], pull: [0.5, 2, 20, 40], air: [15000, 40000, 500000, 2e6] }, goesWith: ['on foot'], imagined: 'life' },
  grazer: { causes: { warmth: [230, 268, 298, 320], pull: [1, 3, 14, 22], air: [30000, 50000, 400000, 1e6] }, goesWith: ['on foot'], imagined: 'life' },
  swimmer: { causes: { warmth: [268, 276, 301, 315], pull: [0.2, 1, 20, 35], water: [0, 0.2, 1, 1.01] }, goesWith: ['in water'], imagined: 'life' },
  flier: { causes: { warmth: [240, 272, 304, 320], pull: [0.3, 1, 12, 18], air: [25000, 60000, 1e6, 1e7] }, goesWith: ['on foot', 'on wings'], imagined: 'life' },
  burrower: { causes: { warmth: [250, 276, 302, 325], pull: [0.5, 1, 20, 30], air: [10000, 30000, 500000, 2e6] }, goesWith: ['on foot'], imagined: 'life' },
  wheeled: { causes: { warmth: [140, 210, 360, 420], pull: [0.5, 1.5, 20, 30] }, goesWith: ['made to carry'], imagined: 'peoples' },
  ship: { causes: {}, goesWith: ['made to carry'], imagined: 'peoples', where: 'space' },
  boat: { causes: { warmth: [260, 275, 305, 328], pull: [0.5, 2, 20, 30], air: [35000, 60000, 300000, 1e6], water: [0, 0.2, 1, 1.01] }, goesWith: ['made to carry', 'in water'], imagined: 'peoples' },
};

export const movers: Family<WayBodyRecord, WayBodyRecord> = {
  name: 'mover', kind: 'mover', laws, handles,
  originals: () => WAY_BASE_LIST.map(body => ({ id: `mover:${body.id}`, name: body.name, author: 'hand', body, ...OF[body.id] })),
  lent(own, slot, donor) {
    const part = PARTS.find(name => name === slot);
    return part ? changed(own, { [part]: donor.parts[part] }) : own;
  },
  named: (body, id, name) => ({ ...body, id, name }),
  build: body => body,
  rough: ({ parts }) => moverSketch(parts),
};
export const moverOf = (record: DesignRecord): WayBodyRecord | undefined => record.family === movers.name ? record.body as WayBodyRecord : undefined;
