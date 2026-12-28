import { elements } from '../../../universe/elements';
import { starBodyAtAge } from '../../../universe/ages/stellar-track';
import { elapsedGyr } from '../../../universe/time/now';
import { granule, spotted, boilS, spotsAt } from '../../../makers/cosmos/magnetism/star/spots';
import { sunLike, sunSpots } from '../../../kinds/cosmos/star/sun/sunspots';
import { surfaceFieldSampleAt } from '../../../makers/cosmos/magnetism/face';
import { insideAtDepth, insideInputFromBody, solveInside } from '../../../makers/cosmos/interiors/face';
import { placed, systemFrame } from '../../../session/star-systems/scene';
import { sceneFrame } from '../../../universe/time/scene-frames';
import { starKind } from '../../../names/place/where';
import { gravity, luminosity } from '../../../universe/systems/record';
import { entries, log, missing, share } from '../../field.ts';
import type { FieldSite } from '../site';

const star = entries('star', 'sun', 'one star', 'one record', 'StarField.star → formSystem and placed');
const surface = entries('star', 'sun', 'one star', 'one surface law', 'Stellar surface → spots and granules');
const groups = entries('star', 'sun', 'one star', 'one spot list', 'sunSpots and spotsAt → flares');
const interior = entries('star', 'sun', 'radial depth', 'one interior profile', 'solveInside → insideAtDepth');
const magnetism = entries('star', 'sun', 'surface point', 'one multipole and spot field', 'buildFieldModel → fieldAtPoint');
const inputs = ['star.temperature', 'star.gravity'];
const live = (s: FieldSite) => !s.sun()!.gone && s.sun()!.temperature > 0;
const trackAt = (s: FieldSite) => {
  const ageTodayGyr = s.system()?.spec.age ?? s.star()?.age;
  return ageTodayGyr === undefined ? null : starBodyAtAge(s.sun()!, ageTodayGyr, s.system()?.spec.metals ?? s.star()?.metals ?? 0, ageTodayGyr + elapsedGyr(s.time));
};

function starProfileOf(s: FieldSite) {
  const sun = s.sun();
  const sys = s.system();
  if (!sun || !sys) return null;
  const solved = solveInside(insideInputFromBody(sys, sun));
  return solved.ok ? solved.value : null;
}

function starDepthReadingOf(s: FieldSite) {
  const profile = starProfileOf(s);
  if (!profile) return null;
  const maxR = profile.shape.meanRadiusM;
  const requestedDepthM = s.point.depthM !== undefined
    ? Math.min(maxR, Math.max(0, s.point.depthM))
    : maxR * 0.98;
  const reading = insideAtDepth(profile, requestedDepthM, { direction: s.point.dir, moment: s.time });
  return reading.ok ? reading.value : null;
}

function starSurfaceMagneticOf(s: FieldSite) {
  const sun = s.sun();
  if (!sun || sun.make === 'hole') return null;
  const profile = starProfileOf(s);
  return profile ? surfaceFieldSampleAt(profile, s.time, s.point.dir) : null;
}

export const starFields = [
  star('generation', 'kind', 'Star kind', 'kind', s => starKind(s.sun()!), ['star.temperature', 'star.radius']),
  star('physics', 'mass', 'Star mass', 'kg', s => s.sun()!.mass, [], log),
  star('physics', 'radius', 'Star radius', 'm', s => s.sun()!.radius, [], log),
  star('physics', 'temperature', 'Surface temperature', 'K', s => s.sun()!.temperature, [], log),
  star('physics', 'day', 'Spin period', 's', s => Math.abs(s.sun()!.day), [], log),
  star('physics', 'gravity', 'Surface gravity', 'm/s²', s => gravity(s.sun()!), ['star.mass', 'star.radius'], log),
  star('physics', 'light', 'Luminosity', 'W', s => luminosity(s.sun()!), ['star.radius', 'star.temperature'], log),
  star('chemistry', 'metals', 'Birth iron over solar', 'dex', s => s.star()!.metals, ['star.Fe', 'star.H']),
  star('chemistry', 'elements', 'Birth mass in heavy elements', 'mass share', s => {
    const mix = s.star()!.elements;
    return mix && 1 - mix.H - mix.He;
  }, ['star.H', 'star.He'], log, true),
  ...elements.map(e => star('chemistry', e, e + ' at birth', 'mass share', s => s.star()!.elements?.[e],
    ['galaxy.' + e, 'system.age', 'galaxy.gradient', 'galaxy.yields', 'galaxy.winds'], log)),
  surface('physics', 'granule', 'Granule size', 'stellar radii', s => live(s)
    ? granule(s.sun()!.temperature, gravity(s.sun()!), s.sun()!.radius) : null, [...inputs, 'star.radius']),
  surface('physics', 'boil', 'Cell turnover time', 's', s => live(s) ? boilS(s.sun()!.temperature, gravity(s.sun()!)) : null, inputs),
  surface('generation', 'spots', 'Spot cover before gravity correction', 'share',
    s => live(s) ? spotted(s.sun()!.temperature, Math.abs(s.sun()!.day)) : null, ['star.temperature', 'star.day'], share),
  groups('generation', 'groups', 'Spots used for flares now', 'count', s => {
    const system = s.system()!, frame = systemFrame(system, sceneFrame(s.disc()!.units.kpcPerUnit), s.star()!.at);
    const sphere = placed(system, frame, s.time, null).spheres.find(b => b.id === s.sun()!.id);
    if (!sphere?.star) return null;
    return sunLike(sphere) ? sunSpots(sphere, s.time).length : spotsAt(sphere.star, sphere.temperatureK, s.time).spots.length;
  }, ['star.spots', 'star.gravity']),
  star('physics', 'age', 'Stellar age at moment', 'Gyr', s => trackAt(s)?.ageGyr ?? null, ['system.age'], [0, 300]),
  star('generation', 'stage', 'Evolutionary stage', 'kind', s => trackAt(s)?.stage ?? null, ['star.age', 'star.mass', 'star.metals']),
  star('physics', 'massLoss', 'Mass loss rate', 'Msun/yr', s => trackAt(s)?.massLossSunsPerYr ?? null, ['star.age', 'star.mass', 'star.metals'], [0, 1]),
  {
    ...interior('chemistry', 'burning', 'Elements by depth and age', 'mass share', s => {
      const reading = starDepthReadingOf(s);
      if (!reading) return null;
      return elements.reduce((best, e) => (reading.elements[e] > reading.elements[best] ? e : best), elements[0]);
    }, ['star.mass', 'star.radius', 'system.age']),
    mix: (s: FieldSite) => {
      const reading = starDepthReadingOf(s);
      return reading ? { names: elements, share: elements.map(e => reading.elements[e]) } : undefined;
    },
  },
  interior('physics', 'pressure', 'Surface gas pressure', 'Pa', s => {
    if (s.sun()!.make === 'hole') return null;
    return starProfileOf(s)?.surfacePressurePa ?? null;
  }, ['star.temperature', 'star.gravity'], log),
  {
    ...magnetism('physics', 'magnetic', 'Surface magnetic map', 'T', s => starSurfaceMagneticOf(s)?.magnitudeT ?? null,
      ['star.mass', 'star.radius', 'star.day', 'star.temperature'], log),
    flow: (s: FieldSite) => starSurfaceMagneticOf(s)?.vectorT ?? null,
  },
  ...missing('star', 'sun', 'physics', 'No local catalogue reading', {
    rays: 'Cosmic rays', ionising: 'Ionising spectrum by surface point',
  }),
];
