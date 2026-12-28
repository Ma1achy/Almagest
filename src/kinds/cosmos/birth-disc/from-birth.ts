import { luminosityW } from '../../../core/physics/light/stellar';
import { solarLuminosityW } from '../../../core/physics/constants';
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
    ...(kind === 'main' ? { flow: 'trio' as const, blur: 4.5 } : kind === 'giants' ? { flow: 'giants' as const } : disc.infall.active ? { flow: 'fed' as const } : {}),
    streams,
    planets: disc.gaps.length > 0,
    lum,
    teff,
    rim: disc.infall.active ? 0.22 : 0.12,
    r0: Math.max(0.05, disc.innerEdgeAu),
    rmax: disc.infall.active ? Math.max(2500, disc.infall.envelopeRadiusAu * 2.5) : Math.max(600, disc.gasOuterAu * 3),
    wind: 1,
    ...(jet ? { jet } : {}),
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
