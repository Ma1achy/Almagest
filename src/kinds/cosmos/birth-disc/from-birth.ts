import { luminosityW, radiusMFromPower } from '../../../core/physics/light/stellar';
import { gravityM3KgS2, solarLuminosityW } from '../../../core/physics/constants';
import type { Belts } from '../../../universe/systems/discs/belts';
import type { FieldDisc } from '../../../universe/systems/discs/field';
import type { HostDiscState, SystemAtMoment } from '../../../universe/births/types';
import { BASE, streamer, type Birth, type BirthKind } from '../../../makers/cosmos/discs/planet-forming-disc';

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

// source: Hartmann 1998, gas that falls from some five radii keeps .8 of G M / R a kilogram
const KEPT = .8;
function windsOf({ jet, hostMassKg, stellarLuminosityWatts, effectiveTemperatureK }: HostDiscState): Pick<Birth, 'winds'> {
  if (!jet.active) return {};
  // source: births/infall.ts jetStateAt, a tenth of what the star takes in goes out by the jet
  const takenKgS = 10 * jet.massFluxKgPerS, radiusM = radiusMFromPower(stellarLuminosityWatts, effectiveTemperatureK), takenSuns = KEPT * gravityM3KgS2 * hostMassKg * takenKgS / radiusM / SUN_W;
  // source: arXiv:1608.06992 eq. 4 for [O I]; arXiv:2410.18033, .5 to 2 e-6 suns in H2 at 2.12 um from discs that take in some 1e-8 suns a year, here with its S(9) line
  return { winds: { oxygenSuns: 10 ** (.65 * Math.log10(Math.min(takenSuns, 1)) - 3.84), hydrogenSuns: 1.5e-6 } };
}

export function birthRecordFromHostDisc(disc: HostDiscState): Birth {
  const kind = birthKindOfHostDisc(disc);
  const lum = Math.max(disc.totalLuminosityWatts / SUN_W, 1e-3);
  const teff = Math.max(disc.effectiveTemperatureK, 2500);
  const streams = disc.infall.streamers.map(s =>
    streamer(s.landAu, s.phaseRad, s.tiltRad, s.widthShare, s.densityShare),
  );
  const jet = disc.jet.active
    ? { lum: disc.jet.lineLuminositySuns, unit: Math.max(10, Math.round(disc.scaleAu * 0.25)) }
    : undefined;
  return {
    kind,
    params: { ...BASE, ...disc.youngDiscParams },
    streams,
    planets: disc.gaps.length > 0,
    lum,
    teff,
    rim: disc.infall.active ? 0.22 : 0.12,
    r0: Math.max(0.05, disc.innerEdgeAu),
    rmax: disc.infall.active ? Math.max(2500, disc.infall.envelopeRadiusAu * 2.5) : Math.max(600, disc.gasOuterAu * 3),
    ...(jet ? { jet } : {}),
    ...windsOf(disc),
  };
}

export function fieldDiscFromHostDisc(disc: HostDiscState): FieldDisc {
  return disc.fieldDisc;
}

export function boiledRowFromHostDisc(disc: HostDiscState): readonly number[] | null {
  return disc.boiled ? disc.boiled.boiledRow : null;
}

export function beltsRecordFromSnapshot(snapshot: SystemAtMoment, hostId?: string): Belts | null {
  const rows = snapshot.debrisBelts
    .filter(eb => !hostId || eb.belt.about === hostId)
    .map(eb => eb.beltsRow);
  if (rows.length === 0) return null;
  const star = snapshot.system.bodies.find(b => b.kind === 'star' && (!hostId || b.id === hostId))
    ?? snapshot.system.bodies.find(b => b.kind === 'star');
  const lum = star
    ? luminosityW(star.radius, star.temperature) / SUN_W
    : 1;
  const teff = star ? Math.max(star.temperature, 2500) : 5772;
  return {
    belts: rows,
    lum,
    teff,
    steps: 64,
  };
}
