import * as det from '../../../../core/math/det';
import { failed, succeeded, unhandled, type Result } from '../../../../core/result';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import type { GalaxyLaws } from './face';
import { galaxyAt } from './place';
import type { GalaxyLawsError, GalaxyPlaceState, Vec3Kpc } from './types';

export const QUANTITIES: Readonly<Record<string, { readonly unit: string; readonly of: (s: GalaxyPlaceState) => number }>> = {
  'gas.molecular': { unit: 'Msun/pc^3', of: s => s.gas.molecularMsunPc3 },
  'gas.cold': { unit: 'Msun/pc^3', of: s => s.gas.coldNeutralMsunPc3 },
  'gas.warm': { unit: 'Msun/pc^3', of: s => s.gas.warmNeutralMsunPc3 },
  'gas.ionised': { unit: 'Msun/pc^3', of: s => s.gas.warmIonisedMsunPc3 },
  'gas.hot': { unit: 'Msun/pc^3', of: s => s.gas.hotMsunPc3 },
  'gas.hydrogen': { unit: 'per cm^3', of: s => s.gas.hydrogenCm3 },
  'dust.very-small': { unit: 'Msun/pc^3', of: s => s.dust.verySmallMsunPc3 },
  'dust.small': { unit: 'Msun/pc^3', of: s => s.dust.smallMsunPc3 },
  'dust.large': { unit: 'Msun/pc^3', of: s => s.dust.largeMsunPc3 },
  'stars.mass': { unit: 'Msun/pc^3', of: s => s.stars.massMsunPc3 },
  'stars.light': { unit: 'Lsun/pc^3', of: s => s.stars.lightLsunPc3 },
  'stars.age': { unit: 'Gyr', of: s => s.stars.meanAgeGyr },
  'stars.iron': { unit: 'dex', of: s => s.stars.meanIronDex },
  'elements.oxygen': { unit: '12+log O/H', of: s => s.elements.oxygenOh12 },
  'elements.alpha': { unit: 'dex', of: s => s.elements.alphaDex },
  'births': { unit: 'Msun/yr/kpc^2', of: s => s.births.sfrMsunPerYrKpc2 },
  'turning.speed': { unit: 'km/s', of: s => s.turning.circularSpeedKmS },
  'turning.spread': { unit: 'km/s', of: s => s.turning.gasDispersionKmS },
  'pull': { unit: 'm/s^2', of: s => det.hypot(...s.pull.accelerationMPerS2) },
  'pull.dark': { unit: 'Msun/pc^3', of: s => s.pull.darkDensityMsunPc3 },
  'warmth.gas': { unit: 'K', of: s => s.warmth.massWeightedGasK },
  'warmth.dust': { unit: 'K', of: s => s.warmth.dustK },
  'field': { unit: 'microgauss', of: s => s.magneticField.totalMicroG },
  'cosmic-rays': { unit: 'times the Sun\'s', of: s => s.cosmicRays.fluxScaleSolar },
};

export type FieldView = 'face' | 'edge';
export interface FieldSlice {
  readonly quantity: string; readonly unit: string; readonly view: FieldView;
  readonly halfWidthKpc: number; readonly cells: number;
  readonly values: readonly number[];
}

export function fieldSlice(laws: GalaxyLaws, quantity: string, view: FieldView, cells = 32, moment: Moment = laws.record.referenceMoment): Result<FieldSlice, GalaxyLawsError> {
  const q = QUANTITIES[quantity];
  if (!q) return failed({ kind: 'unknown-quantity', quantity, available: Object.keys(QUANTITIES) });
  if (!Number.isInteger(cells) || cells < 2 || cells > 256) return failed({ kind: 'bad-parameter', field: 'cells', value: cells, reason: 'a whole number from 2 to 256' });
  const half = 5 * laws.record.shape.discScaleKpc, values: number[] = [];
  for (let row = 0; row < cells; row++) for (let column = 0; column < cells; column++) {
    const x = half * ((2 * (column + 0.5)) / cells - 1), y = half * ((2 * (row + 0.5)) / cells - 1);
    const at: Vec3Kpc = view === 'face' ? [x, y, 0] : [x, 0, y / 10];
    const place = galaxyAt(laws, at, moment);
    if (!place.ok) return place;
    values.push(q.of(place.value));
  }
  return succeeded({ quantity, unit: q.unit, view, halfWidthKpc: half, cells, values });
}

function sayLawsError(error: GalaxyLawsError): string {
  switch (error.kind) {
    case 'bad-coordinates': return `Not a place: ${error.values.join(' ')}`;
    case 'bad-parameter': return `${error.field} ${error.value}: ${error.reason}`;
    case 'moment-out-of-range': return `The clock has no moment ${error.ticks}`;
    case 'unknown-quantity': return `No quantity ${error.quantity}. There are: ${error.available.join(', ')}`;
    case 'not-found': return `No ${error.address}: ${error.reason}`;
    case 'usage': return error.say;
    case 'not-in-yet': return `Not in yet: ${error.what}`;
    default: return unhandled(error);
  }
}

const USAGE = 'galaxy-laws at [GALAXY] X Y Z | galaxy-laws field [GALAXY] QUANTITY face|edge [cells]';
type Usage = Extract<GalaxyLawsError, { kind: 'usage' }>;
const lawsUsage = (say = USAGE): Result<never, Usage> => failed({ kind: 'usage', say });
const isView = (name: string | undefined): name is FieldView => name === 'face' || name === 'edge';

interface GalaxyLawsAsk {
  readonly args: readonly string[];
  readonly address: string | null;
  readonly moment: Moment;
  readonly take: Take;
}

export async function galaxyLawsAsk({ args, address, moment, take }: GalaxyLawsAsk): Promise<Result<GalaxyPlaceState | FieldSlice, AnswerFault | Usage>> {
  const [action, ...rest] = args;
  if (action !== 'at' && action !== 'field') return lawsUsage();
  const implicit = action === 'at' ? rest.length === 3 : isView(rest[1]);
  const name = implicit ? 'here' : rest.shift();
  const target = name === 'here' ? address : name;
  if (!target) return lawsUsage('Give a galaxy address or visit a galaxy first');

  const face = await take('galaxy');
  if (!face.ok) return face;
  const laws = await face.value.of({ address: target, moment });
  if (!laws.ok) return laws;
  if (action === 'at') {
    const [x, y, z] = rest;
    if (x === undefined || y === undefined || z === undefined || rest.length !== 3) return lawsUsage();
    const place = galaxyAt(laws.value, [Number(x), Number(y), Number(z)], moment);
    return place.ok ? place : lawsUsage(sayLawsError(place.error));
  }
  const [quantity, view, cells] = rest;
  if (!quantity || !isView(view) || rest.length > 3) return lawsUsage();
  const slice = fieldSlice(laws.value, quantity, view, cells === undefined ? undefined : Number(cells), moment);
  return slice.ok ? slice : lawsUsage(sayLawsError(slice.error));
}
