import { TAU } from '../../../core/math/vec';
import { pressurePerDensityM2S2 } from '../../../core/physics/matter/gas-scale';
import { stuffById } from '../../../core/physics/matter/substances/face';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { YEAR_S } from '../../../universe/time/clock';
import { hold, type Held } from '../kit/hold';
import { jetPowerW } from '../kit/power';
import type { Body } from '../kit/float';
import type { Support as KitSupport } from '../kit/parts';
import { deckSpanM } from './design';
import type { Carrier, Colony, HabitatBase, Surroundings } from './design';

export const refuse = (law: string, says: string): Answer<never> => failed({ kind: 'outside-law', law, says });
export const missing = (what: string): Answer<never> => failed({ kind: 'part-not-in-yet', what });

export const waveHeightM = (wave: { readonly heightM: number; readonly significantHeightM: number }) =>
  Math.max(Math.abs(wave.heightM), wave.significantHeightM);

export function waveClearance(freeboardM: number, clearanceM: number, waveM: number): Answer<void> {
  if (!(freeboardM > waveM && clearanceM > waveM))
    return refuse('waves', 'Increase freeboard and clearance below the keel for these waves.');
  return succeeded(undefined);
}

export interface Support extends Held {
  readonly freeboardM?: number;
  readonly roofStressPa?: number;
  readonly thrustN?: number;
  readonly speedMS?: number;
  readonly consumedKgS?: number;
}

// source: CIPM dry air and NIST molecular hydrogen, kg/mol.
const breathKgMol = 0.02896546, hydrogenKgMol = 0.00201588;

type SupportCheck<K extends Carrier['kind']> = (
  carrier: Extract<Carrier, { readonly kind: K }>,
  base: HabitatBase, outside: Surroundings, colony: Colony, massKg: number,
) => Answer<Support>;

function anchoredWater(
  carrier: Extract<Carrier, { readonly kind: 'bed' | 'ice' }>,
  base: HabitatBase, outside: Surroundings, _colony: Colony, massKg: number,
): Answer<Support> {
  const { lengthM, widthM, heightM } = base.deck;
  const { gravityMS2, sea } = outside;
  if (!sea) return missing('the water column at the shell');
  if (![sea.depthM, sea.bottomM, sea.densityKgM3, gravityMS2].every(n => Number.isFinite(n) && n > 0) ||
      !(sea.iceM >= 0) || sea.bottomM > sea.depthM || sea.bottomM - heightM < sea.iceM || sea.bottomM <= heightM)
    return refuse('depth', 'Fit the whole shell below the surface and above the bed.');
  if (carrier.vent && !sea.nearVent) return refuse('vent', 'Choose a working thermal vent.');
  if (carrier.kind === 'ice' && sea.iceM <= 0) return refuse('ice', 'Hang the anchors from a measured ice roof.');
  const anchor = stuffById(carrier.kind === 'ice' ? 'clear ice' : base.skin.stuff);
  if (!anchor.ok) return missing(anchor.error.id);
  // source: Archimedes, anchors resist the net vertical load after displacement.
  const netKg = massKg - sea.densityKgM3 * lengthM * widthM * heightM;
  const capacityN = carrier.anchorM2 * anchor.value.strength.pullPa.value;
  if (!(capacityN >= Math.abs(netKg) * gravityMS2)) return refuse('anchor', 'Increase the anchor section for this displacement.');
  return succeeded({ grip: { loadN: Math.abs(netKg) * gravityMS2, capacityN } });
}

function runningGear(
  carrier: Extract<Carrier, { readonly kind: 'leg' | 'wheel' }>,
  base: HabitatBase, outside: Surroundings, _colony: Colony, massKg: number,
): Answer<Support> {
  const { lengthM, widthM, heightM } = base.deck;
  const { gravityMS2, ground } = outside;
  if (!ground || outside.dawnMS === undefined) return missing('bearing strength, traction and dawn speed');
  const speedMS = Math.abs(outside.dawnMS);
  if (speedMS > carrier.speedLimitMS) return refuse('dawn', 'Choose a slower dawn or faster running gear.');
  // source: four driven bogies with a tenth of the deck footprint in contact, rolling resistance 0.02 by design.
  const result = hold({ kind: 'contact', medium: 'ground', speedMps: speedMS, site: { gravityMS2, ground },
    contacts: { kind: carrier.kind, radiusM: heightM / 2, count: 4, contactM2: lengthM * widthM / 40,
      drivenShare: 1, rollingResistance: 0.02 } }, massKg, []);
  return result.ok ? succeeded({ ...result.value, speedMS }) : refuse(result.error.law, result.error.says);
}

function anchoredStructure(
  carrier: Extract<Carrier, { readonly kind: 'ground' | 'roof' | 'tether' }>,
  base: HabitatBase, outside: Surroundings, _colony: Colony, massKg: number,
): Answer<Support> {
  const { lengthM } = base.deck;
  const { gravityMS2, ground } = outside;
  const shell = stuffById(base.skin.stuff);
  if (!shell.ok) return missing(shell.error.id);
  if (carrier.kind === 'ground' && !ground) return missing('load-bearing ground');
  const limitPa = carrier.kind === 'ground' ? ground!.bearingPa : shell.value.strength.pullPa.value;
  const result = hold({ kind: carrier.kind === 'ground' ? 'ground' : 'tether', gravityMS2, sectionM2: carrier.sectionM2, limitPa }, massKg, []);
  if (!result.ok) return refuse(result.error.law, result.error.says);
  if (!base.roof) return carrier.kind === 'roof' ? missing('roof section') : result;
  const { spanM, thicknessM, stuff } = base.roof;
  const rock = stuffById(stuff);
  if (!rock.ok) return missing(rock.error.id);
  // source: simply supported unit strip under uniform weight, M = qL²/8, Z = t²/6.
  const loadPa = rock.value.density.value * thicknessM * gravityMS2 + (carrier.kind === 'roof' ? massKg * gravityMS2 / (spanM * lengthM) : 0);
  const roofStressPa = 0.75 * loadPa * (spanM / thicknessM) ** 2;
  if (!(spanM > 0 && thicknessM > 0 && roofStressPa <= rock.value.strength.pullPa.value))
    return refuse('roof', 'Reduce unsupported span or leave a thicker roof.');
  return succeeded({ ...result.value, roofStressPa });
}

function envelopeSupport(
  carrier: Extract<Carrier, { readonly kind: 'lift' }>,
  base: HabitatBase, outside: Surroundings, colony: Colony, massKg: number,
): Answer<Support> {
  const { gravityMS2, pressurePa, temperatureK } = outside;
  if (!(pressurePa > 0 && gravityMS2 > 0 && carrier.reachM > 0 && carrier.skinKgM2 > 0))
    return refuse('lift', 'Provide a gas column, positive gravity and a load-bearing envelope.');
  if (outside.gasDensityKgM3 === undefined && !outside.gasKgMol) return missing('density of the outside gas');
  const densityKgM3 = outside.gasDensityKgM3 ?? pressurePa / pressurePerDensityM2S2(temperatureK, outside.gasKgMol!);
  const { filling, reachM, skinKgM2 } = carrier;
  let envelopeFilling: Extract<KitSupport, { readonly kind: 'envelope' }>['filling'];
  if (filling === 'vacuum') {
    const stuff = stuffById(base.skin.stuff);
    if (!stuff.ok) return missing(stuff.error.id);
    const { youngPa, poisson } = stuff.value.stiffness;
    envelopeFilling = { kind: 'vacuum', youngPa: youngPa.value, poisson: poisson.value, densityKgM3: stuff.value.density.value };
  } else if (filling === 'heated') {
    // source: insulated heated envelope design, twice ambient absolute temperature, 0.1 W/(m² K) conductance.
    envelopeFilling = { kind: 'heated-air', gasTemperatureK: 2 * temperatureK, heatLossWM2: 0.1 * temperatureK,
      burnerW: colony.availableW, heatStoreJ: colony.availableW * YEAR_S * base.serviceYears };
  } else {
    const molarKg = filling === 'breath' ? breathKgMol : hydrogenKgMol;
    const insideK = filling === 'breath' ? colony.warmthK : temperatureK;
    envelopeFilling = { kind: 'light-gas', densityKgM3: pressurePa / pressurePerDensityM2S2(insideK, molarKg) };
  }
  const result = hold({ kind: 'envelope', maxSpanM: 2 * reachM,
    site: { gravityMS2, air: { pressurePa, temperatureK, densityKgM3, windAlongMps: 0, breathable: false } },
    envelope: { kind: 'envelope', skinKgM2, maxRadiusM: reachM, filling: envelopeFilling },
  }, massKg, []);
  return result.ok ? result : refuse(result.error.law, result.error.says);
}

const carrierSupports: { readonly [K in Carrier['kind']]: SupportCheck<K> } = {
  lift: envelopeSupport,
  float(carrier, base, outside, _colony, massKg) {
    const { lengthM, widthM } = base.deck;
    const { gravityMS2, sea } = outside;
    if (!sea) return missing('sea depth and wave height');
    if (![sea.waveM, sea.iceM, carrier.centreM].every(n => Number.isFinite(n) && n >= 0) || !(carrier.keelM > 0))
      return refuse('waves', 'Supply a positive hull depth and finite waves, ice and centre height.');
    if (sea.iceM > 0) return refuse('ice', 'Choose open water for this hull.');
    const halfM = widthM / 2, topM = carrier.keelM;
    const hull: Body = { stations: [-lengthM / 2, lengthM / 2].map(x => ({
      x, p: [[-halfM, 0], [halfM, 0], [halfM, topM], [-halfM, topM]],
    })) };
    const result = hold({ kind: 'hull', hull, bath: { gravityMS2, densityKgM3: sea.densityKgM3 }, depthM: sea.depthM },
      massKg, [{ name: base.name, m: massKg, at: [0, 0, carrier.centreM] }]);
    if (!result.ok) return refuse(result.error.law, result.error.says);
    const freeboardM = topM - result.value.draughtM!;
    const safe = waveClearance(freeboardM, result.value.clearanceM!, sea.waveM);
    if (!safe.ok) return safe;
    return succeeded({ ...result.value, freeboardM });
  },
  bed: anchoredWater,
  ice: anchoredWater,
  orbit(carrier, base, outside, _colony, massKg) {
    const { deck, serviceYears } = base;
    const { lengthM, heightM } = deck;
    const { orbit } = outside;
    if (!orbit) return missing('a measured orbital lane and its lifetime');
    const { axisM, clearM, outerM, lifetimeS, hostMassKg, dayS } = orbit;
    if (!(dayS > 0 && Number.isSafeInteger(carrier.lifts) && carrier.lifts >= 0))
      return refuse('orbit', 'Provide a positive rotation period and a non-negative whole number of lifts.');
    const halfM = deck.followsOrbit ? heightM / 2 : Math.max(lengthM / 2, deckSpanM(deck, base.skin.wallM) / 2, deck.radiusM ?? 0);
    if (!(axisM - halfM > clearM && axisM + halfM < outerM && lifetimeS >= serviceYears * YEAR_S))
      return refuse('orbit', 'Clear the host and its air and stay inside the stable lane for the service life.');
    const result = hold({ kind: 'orbit', radiusM: axisM, hostMassKg }, massKg, []);
    if (!result.ok) return refuse(result.error.law, result.error.says);
    // source: design allowance for the ground terminal, one metre of drift over the service life.
    if ((carrier.lifts || carrier.lane === 'synchronous') &&
      !(Math.abs(1 / result.value.periodS! - 1 / dayS) * serviceYears * YEAR_S * TAU * outside.radiusM <= 1))
      return refuse('synchronism', 'Match the orbital period to the rotation of the ground terminal.');
    if (carrier.lifts) {
      if (!orbit.terminalsRad) return missing('positions of the standing lift terminals');
      const terminals = new Set(orbit.terminalsRad.filter(angle => angle >= 0 && angle < TAU));
      if (terminals.size < carrier.lifts) return refuse('terminals', 'Connect each required lift to a distinct ground terminal.');
    }
    return result;
  },
  leg: runningGear,
  wheel: runningGear,
  thrust(carrier, base, _outside, colony, massKg) {
    const thrustN = massKg * carrier.accelerationMS2;
    if (!(thrustN > 0 && carrier.exhaustMS > 0)) return refuse('thrust', 'Supply acceleration and exhaust speed.');
    const consumedKgS = thrustN / carrier.exhaustMS;
    if (consumedKgS * base.serviceYears * YEAR_S + massKg > colony.availableKg)
      return refuse('propellant', 'Supply reaction mass for the whole burn.');
    return succeeded({ thrustN, consumedKgS, shaftW: jetPowerW(thrustN, carrier.exhaustMS), gravityMS2: carrier.accelerationMS2 });
  },
  ground: anchoredStructure,
  roof: anchoredStructure,
  tether: anchoredStructure,
};

export function supportOf(base: HabitatBase, outside: Surroundings, colony: Colony, massKg: number): Answer<Support> {
  const check = carrierSupports[base.carrier.kind] as SupportCheck<Carrier['kind']>;
  return check(base.carrier, base, outside, colony, massKg);
}
