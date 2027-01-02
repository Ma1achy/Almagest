import { YEAR_S } from '../../../universe/time/clock';
import { TAU, len } from '../../../core/math/vec';
import { ringStressPa, spinRadS } from '../../../core/physics/dynamics/shell';
import { faceFluxWm2 } from '../../../core/physics/light/panels';
import { stuffById } from '../../../core/physics/matter/substances/face';
import { succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { powerBalance } from '../kit/power';
import { shellStressPa } from '../kit/strain';
import { deckSpanM } from './design';
import type { Colony, Deck, HabitatBase, Surroundings } from './design';
import { bucklingPa } from '../kit/strain';
import { missing, refuse, supportOf, type Support } from './support';

export interface Survey {
  readonly areaM2: number;
  readonly spanM: number;
  readonly massKg: number;
  readonly capacity: number;
  readonly gravityMS2: number;
  readonly omegaRadS: number;
  readonly pressureStressPa: number;
  readonly spinStressPa: number;
  readonly support: Support;
  readonly inputW: number;
  readonly workW: number;
  readonly heatW: number;
  readonly coolingW: number;
  readonly lightW: number;
  readonly radiatorM2: number;
  readonly thermalMassJPerM2K: number;
}

export const runM = (deck: Deck) => deck.radiusM === undefined ? deck.lengthM : TAU * deck.radiusM;
const positive = (n: number) => Number.isFinite(n) && n > 0;

export function survey(base: HabitatBase, outside: Surroundings, colony: Colony): Answer<Survey> {
  const { skin, deck, carrier } = base;
  const { lengthM, widthM, heightM, radiusM, copies } = deck;
  const { airPa, warmthK, spinMS2, roomM2, personKg, demandW, availableW, availableKg } = colony;
  if (![lengthM, widthM, heightM, copies, skin.wallM, skin.bayM, airPa, warmthK, roomM2, personKg, demandW,
    outside.temperatureK, outside.radiusM, base.serviceYears].every(positive) || !Number.isSafeInteger(copies) ||
    ![outside.pressurePa, outside.gravityMS2, outside.lightWm2, outside.heatWm2, availableKg, availableW].every(n => Number.isFinite(n) && n >= 0) ||
    radiusM !== undefined && ![radiusM, spinMS2].every(positive))
    return refuse('dimensions', 'Supply finite physical measurements and positive deck and shell dimensions.');
  if (!outside.velocityMS.every(Number.isFinite) || !(Math.abs(len(outside.direction) - 1) <= 1e-6) ||
      !Number.isFinite(outside.heightM) || !(outside.radiusM + outside.heightM > 0))
    return refuse('position', 'Give a unit direction, finite velocity and a position above the centre.');
  if (deck.followsOrbit && (!outside.orbit || radiusM !== outside.orbit.axisM || carrier.kind !== 'orbit'))
    return refuse('orbit', 'Put the band at the orbital radius of its host.');
  if (base.illumination && (base.illumination !== outside.illumination || !(outside.lightWm2 > 0)))
    return refuse('light', 'Choose a host with measured ' + base.illumination + ' light.');
  const material = stuffById(skin.stuff);
  if (!material.ok) return missing(material.error.id);
  const { strength, stiffness, thermal, density } = material.value;
  if (thermal.meltingK.known && Math.max(warmthK, outside.temperatureK) >= thermal.meltingK.value)
    return refuse('melting', 'Keep the pressure shell below its melting point.');
  const areaM2 = runM(deck) * widthM * copies;
  const capacity = Math.floor(areaM2 / roomM2);
  if (!capacity) return refuse('room', 'Make room for at least one inhabitant.');
  // source: paired hemispherical pressure cells per projected bay, plus deck and occupants. Deck stock is one gauge thick.
  const shellKg = areaM2 * skin.wallM * density.value * 5;
  let grownKg = 0;
  if (base.grown) {
    const grown = stuffById(base.grown);
    if (!grown.ok) return missing(grown.error.id);
    const melting = grown.value.thermal.meltingK;
    if (melting.known && outside.temperatureK >= melting.value) return refuse('melting', 'Grow the shield below its melting point.');
    grownKg = areaM2 * skin.wallM * grown.value.density.value;
  }
  const payloadKg = shellKg + grownKg + capacity * personKg;
  const perCopyKg = payloadKg / copies;
  const held = supportOf(base, outside, colony, perCopyKg);
  if (!held.ok) return held;
  const support = held.value;
  const massKg = payloadKg + copies * (support.attachedKg ?? 0);
  if (!(massKg <= availableKg)) return refuse('stock', 'Supply the mass of the shell, carrier and occupants.');
  const deltaPa = airPa - outside.pressurePa;
  const pressureStressPa = shellStressPa(Math.abs(deltaPa), skin.bayM / 2, true, skin.wallM);
  const pressureLimitPa = deltaPa >= 0 ? strength.pullPa.value : strength.pushPa.value;
  if (pressureStressPa > pressureLimitPa) return refuse('pressure', 'Thicken the pressure cells or reduce the pressure difference.');
  if (deltaPa < 0) {
    // source: Zoelly spherical elastic buckling, applied to each pressure cell.
    const criticalPa = bucklingPa(stiffness.youngPa.value, stiffness.poisson.value, skin.wallM, skin.bayM / 2);
    if (-deltaPa > criticalPa) return refuse('buckling', 'Shorten the pressure cell span against external collapse.');
  }
  const gravityMS2 = radiusM !== undefined && !deck.followsOrbit ? spinMS2 : carrier.kind === 'orbit' ? 0 : support.gravityMS2 ?? outside.gravityMS2;
  const omegaRadS = radiusM === undefined ? 0 : spinRadS(gravityMS2, radiusM);
  const spinStressPa = radiusM === undefined ? 0 : ringStressPa(massKg / (areaM2 * skin.wallM), gravityMS2, radiusM);
  if (spinStressPa + Math.max(0, Math.sign(deltaPa)) * pressureStressPa > strength.pullPa.value)
    return refuse('spin', 'Reduce spin or radius for this loaded hoop.');
  // source: enclosure design, one deck area of two-sided cooling panels at 390 K and one tenth for daylight collection.
  const radiatorM2 = areaM2;
  const coolingW = 2 * radiatorM2 * faceFluxWm2(390, outside.temperatureK);
  const lightW = base.collector === 'lamps' ? 0 : outside.lightWm2 * areaM2 / 10;
  const supplyW = base.source === 'vent' ? outside.heatWm2 * areaM2 : base.source === 'light' ? lightW : availableW;
  const workW = copies * ((support.shaftW ?? 0) + (support.burnerW ?? 0));
  const inputW = capacity * demandW + workW;
  if (base.source === 'stored') {
    if (colony.storedJ === undefined) return missing('stored energy for the voyage');
    if (!(colony.storedJ >= inputW * base.serviceYears * YEAR_S)) return refuse('range', 'Carry enough energy for the entire passage.');
  }
  const passiveW = base.source === 'light' ? lightW - inputW : lightW;
  const power = powerBalance(workW, { inputW }, Math.min(availableW, supplyW), coolingW - passiveW);
  if (!power.ok) {
    const { kind, actualW, limitW } = power.error;
    return refuse(kind, kind === 'heat' ? 'Increase cooling for ' + actualW + ' W above a limit of ' + limitW + ' W.'
      : 'Supply ' + actualW + ' W for residents and support. Only ' + limitW + ' W available.');
  }
  const spanM = Math.max(lengthM, deckSpanM(deck, skin.wallM), heightM, 2 * (radiusM ?? 0), 2 * (support.radiusM ?? 0));
  const thermalMassJPerM2K = thermal.heatHeldJKgK.value * shellKg / areaM2;
  return succeeded({ ...power.value, thermalMassJPerM2K, heatW: power.value.heatW + passiveW, coolingW, lightW, radiatorM2,
    areaM2, capacity, spanM, massKg, support, gravityMS2, omegaRadS, pressureStressPa, spinStressPa });
}
