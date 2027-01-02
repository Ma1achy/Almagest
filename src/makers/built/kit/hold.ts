import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import { kepler3 } from '../../../core/physics/orbits/period';
import type { Support, VehicleSite } from './parts';
import { surfaceSupport } from './ground';
import { tractiveWorkW } from './power';
import { airSupport } from './air';
import { draughtOf, rest, type Bath, type Body, type Mass } from './float';
import { rimGravityMS2, stressPa } from './strain';

export interface Grip {
  readonly gravityMS2: number;
  readonly forceN: number;
  readonly hands: number;
}

// source: static weight after displacement, shared between the hands on the tool.
export function gripRating(massKg: number, grip: Grip, weightShare = 1) {
  return { loadN: massKg * grip.gravityMS2 * weightShare, capacityN: grip.forceN * grip.hands };
}

export type Foundation =
  | { readonly kind: 'held'; readonly grip: Grip; readonly diameterM: number; readonly reachM: number }
  | { readonly kind: 'contact'; readonly contacts: Extract<Support, { count: number }>; readonly speedMps: number;
      readonly site: VehicleSite; readonly medium: 'ground' | 'rail' | 'snow' }
  | { readonly kind: 'flight'; readonly surface: Extract<Support, { kind: 'wing' | 'rotor' }>;
      readonly site: VehicleSite; readonly speedMps: number }
  | { readonly kind: 'ground' | 'tether'; readonly sectionM2: number; readonly limitPa: number; readonly gravityMS2: number }
  | { readonly kind: 'orbit'; readonly radiusM: number; readonly hostMassKg: number }
  | { readonly kind: 'spin'; readonly designMS2: number; readonly speedRadS: number; readonly designRadS: number }
  | { readonly kind: 'hull'; readonly hull: Body; readonly bath: Bath; readonly depthM: number }
  | { readonly kind: 'envelope'; readonly envelope: Extract<Support, { kind: 'envelope' }>;
      readonly site: VehicleSite; readonly maxSpanM: number };

export interface Held {
  readonly grip?: ReturnType<typeof gripRating>;
  readonly shaftW?: number;
  readonly pressurePa?: number;
  readonly gravityMS2?: number;
  readonly periodS?: number;
  readonly draughtM?: number;
  readonly metacentricHeightM?: number;
  readonly clearanceM?: number;
  readonly liftN?: number;
  readonly radiusM?: number;
  readonly attachedKg?: number;
  readonly burnerW?: number;
}

export interface RefusedSupport {
  readonly kind: 'refused-support';
  readonly law: string;
  readonly says: string;
}

const positive = (n: number) => Number.isFinite(n) && n > 0;

export function validSupport(support: Support): boolean {
  const numeric = Object.values(support);
  if (!numeric.every(value => typeof value !== 'number' || Number.isFinite(value) && value >= 0)) return false;
  if ('count' in support) return Number.isSafeInteger(support.count) && support.count > 0 && support.contactM2 > 0 &&
    support.radiusM > 0 && (!('drivenShare' in support) || support.drivenShare <= 1);
  if (support.kind === 'hull') return support.endWidthShare <= 1;
  if (support.kind === 'envelope') {
    const filling = support.filling;
    const quantities = filling.kind === 'heated-air'
      ? [filling.gasTemperatureK, filling.heatLossWM2, filling.burnerW, filling.heatStoreJ]
      : filling.kind === 'vacuum'
      ? [filling.youngPa, filling.densityKgM3]
      : [filling.densityKgM3];
    const poissonOk = filling.kind !== 'vacuum' || Number.isFinite(filling.poisson) && filling.poisson >= 0 && filling.poisson < 1;
    return support.maxRadiusM > 0 && poissonOk && quantities.every(n => Number.isFinite(n) && n > 0);
  }
  if (support.kind === 'rotor') return support.areaM2 > 0 && support.figureOfMerit > 0 && support.figureOfMerit <= 1;
  if (support.kind === 'wing') return support.areaM2 > 0 && support.liftCoefficient > 0;
  return support.collapsePressurePa > 0;
}

export function hold(base: Foundation, massKg: number, loads: Mass[]): Result<Held, RefusedSupport> {
  const refuse = (law: string, says: string): Result<never, RefusedSupport> => failed({ kind: 'refused-support', law, says });
  if (!positive(massKg)) return refuse('mass', 'Give the structure a positive finite loaded mass.');
  switch (base.kind) {
    case 'held': {
      const { grip, diameterM, reachM } = base;
      if (!Number.isSafeInteger(grip.hands) || ![grip.forceN, grip.hands, diameterM, reachM].every(positive) ||
        !(Number.isFinite(grip.gravityMS2) && grip.gravityMS2 >= 0))
        return refuse('hand load', 'Supply a grip force, hand count, reach, tool size and gravity.');
      const rating = gripRating(massKg, grip);
      if (rating.loadN > rating.capacityN || diameterM > 2 * reachM)
        return refuse('hand load', 'The operators cannot hold this tool here.');
      return succeeded({ grip: rating });
    }
    case 'contact': {
      const { site, contacts, medium, speedMps } = base;
      const ground = site.ground;
      if (!validSupport(contacts) || !positive(site.gravityMS2) || !Number.isFinite(speedMps) || speedMps < 0 ||
        !ground || !positive(ground.bearingPa) || !Number.isFinite(ground.gradeTan) || !Number.isFinite(ground.traction) ||
        ground.traction < 0 || medium === 'rail' && contacts.kind !== 'wheel' || contacts.kind === 'landing-leg' && speedMps > 0)
        return refuse('bearing', 'Supply compatible contacts, travel speed, gravity and ground measurements.');
      const result = surfaceSupport(contacts, medium, site, massKg);
      if (!result.ok) return refuse(result.error.law, result.error.says);
      return succeeded({ pressurePa: result.value.contactPa, shaftW: tractiveWorkW(result.value.resistanceN, speedMps) });
    }
    case 'flight': {
      const { site, surface, speedMps } = base;
      if (!validSupport(surface) || !positive(site.gravityMS2) || !Number.isFinite(speedMps) || speedMps < 0 ||
        !site.air || !Number.isFinite(site.air.windAlongMps))
        return refuse('lift', 'Supply the lifting surface, speed, local wind and gravity.');
      const air = airSupport(surface, site, massKg, speedMps - site.air.windAlongMps, Infinity, speedMps);
      if (!air.ok) return refuse(air.error.law, air.error.says);
      const { liftN, liftWorkW, inducedDragN } = air.value;
      return succeeded({ liftN, shaftW: tractiveWorkW(inducedDragN, speedMps, liftWorkW) });
    }
    case 'ground':
    case 'tether': {
      if (![base.sectionM2, base.limitPa, base.gravityMS2].every(positive))
        return refuse('bearing', 'Supply section, bearing strength and local gravity.');
      const pressurePa = stressPa(massKg * base.gravityMS2, base.sectionM2);
      if (pressurePa > base.limitPa) return refuse('bearing', 'Increase the loaded section or reduce the mass.');
      return succeeded({ pressurePa });
    }
    case 'orbit': {
      if (![base.radiusM, base.hostMassKg].every(positive)) return refuse('orbit', 'Give the orbit radius and host mass.');
      return succeeded({ periodS: kepler3(base.radiusM, base.hostMassKg + massKg) });
    }
    case 'spin': {
      if (![base.designMS2, base.designRadS].every(positive) || !Number.isFinite(base.speedRadS))
        return refuse('spin', 'Give a design gravity and spin and the present turn rate.');
      return succeeded({ gravityMS2: rimGravityMS2(base.designMS2, base.speedRadS, base.designRadS) });
    }
    case 'envelope': {
      if (![base.maxSpanM, base.site.gravityMS2].every(positive) || !validSupport(base.envelope))
        return refuse('lift', 'Give a workshop span, envelope radius and local gravity.');
      const air = airSupport(base.envelope, base.site, massKg, 0, base.maxSpanM, 0);
      if (!air.ok) return refuse(air.error.law, air.error.says);
      const { liftN, radiusM, attachedKg, burner } = air.value;
      return succeeded({ liftN, radiusM, attachedKg, burnerW: burner?.heatW });
    }
    case 'hull': {
      const { hull, bath, depthM } = base;
      if (![bath.gravityMS2, bath.densityKgM3, depthM].every(positive) ||
        loads.reduce((sum, load) => sum + load.m, 0) !== massKg || loads.some(load => !load.at.every(Number.isFinite)) ||
        hull.stations.length < 2 || hull.stations.some(s => !Number.isFinite(s.x) || s.p.some(p => !p.every(Number.isFinite))))
        return refuse('buoyancy', 'Give the hull sections, liquid, gravity and centre of each load.');
      const pose = rest(hull, loads, 0, bath);
      const draughtM = draughtOf(hull, pose);
      if (pose.sinks || !positive(pose.GM) || !positive(draughtM))
        return refuse('buoyancy', 'The loaded hull sinks or has no stable upright equilibrium.');
      if (draughtM >= depthM) return refuse('berth depth', 'The loaded hull would touch the bed.');
      return succeeded({ draughtM, clearanceM: depthM - draughtM, metacentricHeightM: pose.GM });
    }
    default: return unhandled(base);
  }
}
