import { luminosityW } from '../../../core/physics/light/stellar';
import { solarLuminosityW } from '../../../core/physics/constants';
import type { Belts } from '../../../universe/systems/discs/belts';
import type { FieldDisc } from '../../../universe/systems/discs/field';
import type { EvolvedBelt, HostDiscState } from '../../../universe/births/types';
import type { Body } from '../../../universe/systems/record';
import { BASE, streamer, type Birth, type BirthKind, type BoiledFront } from '../../../makers/cosmos/discs/planet-forming-disc';
import { WITHIN_300_AU } from '../../../makers/cosmos/jets/pulses';
import { rimOf } from '../../../universe/births/grains';
import { slowWinds } from '../../../makers/cosmos/discs/slow-winds';

const SUN_W = solarLuminosityW;

export function birthKindOfHostDisc(disc: HostDiscState): BirthKind {
  if (disc.infall.active) {
    return disc.ysoClass === 'class-0' ? 'young' : 'infall';
  }
  if (disc.companionCutAu !== null && disc.companionCutAu < 95) return 'companion';
  const giantGaps = disc.gaps.filter(g => g.depthShare > 0.45).length;
  if (giantGaps >= 2) return 'giants';
  if (disc.gaps.length >= 1) return 'main';
  return 'snow';
}

const frontOf = ({ frontRadiusAu, tailLengthAu, discCutRadiusAu, awayFromHotStar, ionizingFluxM2S, seed }: NonNullable<HostDiscState['boiled']>): BoiledFront =>
  ({ frontAu: frontRadiusAu, tailAu: tailLengthAu, discAu: discCutRadiusAu, toHotStar: awayFromHotStar.map(x => -x), photonsM2S: ionizingFluxM2S, seed });

export function birthRecordFromHostDisc(disc: HostDiscState): Birth {
  const kind = birthKindOfHostDisc(disc);
  const lum = Math.max(disc.totalLuminosityWatts / SUN_W, 1e-3);
  const teff = Math.max(disc.effectiveTemperatureK, 2500);
  const rim = rimOf({ light: lum, hostKg: disc.hostMassKg, gasKg: disc.gasMassKg, bendAu: disc.scaleAu });
  const streams = disc.infall.streamers.map(s =>
    streamer(s.landAu, s.phaseRad, s.tiltRad, s.widthShare, s.densityShare),
  );
  const jet = disc.jet.active
    ? { within300AuSuns: WITHIN_300_AU * disc.jet.lineLuminositySuns, speedKmPerS: disc.jet.launchSpeedKmPerS, lengthAu: disc.jet.lengthAu }
    : undefined;
  return {
    kind,
    params: { ...BASE, ...disc.youngDiscParams },
    streams,
    lum,
    teff,
    r0: Math.max(0.05, disc.innerEdgeAu),
    rmax: disc.infall.active ? Math.max(2500, disc.infall.envelopeRadiusAu * 2.5) : Math.max(600, disc.gasOuterAu * 3),
    // source: OURS, where the gas is gone from the middle of a disc no rim is left at the star
    ...(disc.innerEdgeAu <= 1.01 * rim.au ? { rim } : {}),
    ...(disc.boiled ? { front: frontOf(disc.boiled) } : {}),
    ...(jet ? { jet, winds: slowWinds(disc.jet.lineLuminositySuns) } : {}),
  };
}

export function fieldDiscFromHostDisc(disc: HostDiscState): FieldDisc {
  return disc.fieldDisc;
}

// source: OURS, a hundredth of the zodiacal light a sun's width away from it: a belt of ../../../universe/systems/discs/belts.ts sends on its depth times the light of its star over the square of its distance, and the zodiacal light is 2e-7 deep at one au
const LEAST_GLOW = 2e-9, DEPTH = 7;
/** The belts about one star, where there is enough of them to be seen. */
export function beltsAbout(star: Pick<Body, 'id' | 'radius' | 'temperature'>, belts: readonly EvolvedBelt[]): Belts | null {
  const lum = luminosityW(star.radius, star.temperature) / SUN_W, seen = belts.filter(({ belt, opticalDepth, beltsRow }) => belt.about === star.id && opticalDepth * lum >= LEAST_GLOW * beltsRow[0]! ** 2);
  // source: OURS, two digits: a belt is laid anew when it or its star has changed by a hundredth, not with every second that goes by
  const held = (x: number) => Number(x.toPrecision(2));
  return seen.length ? { belts: seen.map(({ beltsRow }) => beltsRow.map((x, i) => i === DEPTH ? held(x) : x)), lum: held(lum), teff: held(star.temperature), steps: 64 } : null;
}
