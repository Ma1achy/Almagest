import {
  solveBodyEnvironment,
  surfaceFieldSampleAt,
} from '../../../makers/cosmos/magnetism/face';
import {
  insideAtDepth,
  insideInputFromBody,
  solveInside,
} from '../../../makers/cosmos/interiors/face';
import { entries, log, share } from '../../field.ts';
import type { FieldSite } from '../site';

const deep = entries('planet', 'body', 'radial depth', 'one interior profile', 'solveInside → insideAtDepth');
const spaceWeather = entries('planet', 'body', 'one body at clock', 'one field and wind solve', 'solveBodyEnvironment → bubble, oval, belts and loss');
const surfaceMag = entries('planet', 'body', 'surface point', 'one multipole and patch evaluation', 'buildFieldModel → fieldAtPoint');

function worldInsideOf(s: FieldSite) {
  const b = s.body();
  const sys = s.system();
  if (!b || !sys) return null;
  const solved = solveInside(insideInputFromBody(sys, b));
  return solved.ok ? solved.value : null;
}

function worldDepthOf(s: FieldSite) {
  const profile = worldInsideOf(s);
  if (!profile) return null;
  const rM = profile.shape.meanRadiusM;
  const depthM = s.point.depthM !== undefined
    ? Math.min(rM, Math.max(0, s.point.depthM))
    : 0.5 * rM;
  const reading = insideAtDepth(profile, depthM, { direction: s.point.dir, moment: s.time });
  return reading.ok ? reading.value : null;
}

function worldEnvOf(s: FieldSite) {
  const b = s.body();
  const sys = s.system();
  if (!b || !sys) return null;
  const env = solveBodyEnvironment(sys, b.id, s.time);
  return env.ok && env.value.kind === 'world' ? env.value : null;
}

function localSurfaceFieldOf(s: FieldSite) {
  const profile = worldInsideOf(s);
  return profile ? surfaceFieldSampleAt(profile, s.time, s.point.dir) : null;
}

export const insideFields = [
  { ...deep('chemistry', 'depthMatter', 'Interior matter at depth', 'kind', s => worldDepthOf(s)?.matter ?? null,
    ['planet.mass', 'planet.radius', 'system.age'], null, true), kinds: true },
  { ...deep('physics', 'depthPhase', 'Interior phase at depth', 'kind', s => worldDepthOf(s)?.phase ?? null,
    ['planet.depthPressure', 'planet.depthWarmth'], null, true), kinds: true },
  deep('physics', 'depthPressure', 'Interior pressure at depth', 'Pa', s => worldDepthOf(s)?.pressurePa ?? null,
    ['planet.mass', 'planet.radius'], log, true),
  deep('physics', 'depthWarmth', 'Interior warmth at depth', 'K', s => worldDepthOf(s)?.warmthK ?? null,
    ['planet.mass', 'system.age'], log, true),
  deep('physics', 'depthDensity', 'Interior density at depth', 'kg/m³', s => worldDepthOf(s)?.densityKgM3 ?? null,
    ['planet.depthPressure'], log, true),
  deep('physics', 'depthPull', 'Interior gravity at depth', 'm/s²', s => worldDepthOf(s)?.pullMs2 ?? null,
    ['planet.mass', 'planet.radius'], null, true),
  deep('physics', 'depthFlow', 'Interior convective flow speed at depth', 'm/s', s => worldDepthOf(s)?.flowMs ?? null,
    ['planet.depthWarmth', 'planet.day'], null, true),
  deep('physics', 'flattening', 'Hydrostatic spin flattening', 'share', s => worldInsideOf(s)?.shape.flattening ?? null,
    ['planet.mass', 'planet.radius', 'planet.day'], share, true),
  {
    ...surfaceMag('physics', 'surfaceMagnetic', 'Surface magnetic map', 'T', s => localSurfaceFieldOf(s)?.magnitudeT ?? null,
      ['planet.mass', 'planet.day', 'system.age'], log, true),
    flow: (s: FieldSite) => localSurfaceFieldOf(s)?.vectorT ?? null,
  },
  spaceWeather('physics', 'magnetopause', 'Magnetopause standoff distance', 'planetary radii',
    s => worldEnvOf(s)?.bubble.magnetopauseRadii ?? null, ['planet.surfaceMagnetic', 'planet.windPressure'], log, true),
  spaceWeather('physics', 'ovalColatitude', 'Auroral oval colatitude', 'deg', s => {
    const env = worldEnvOf(s);
    return env?.oval.present && env.oval.kind === 'global-oval' ? env.oval.centerColatitudeDeg : null;
  }, ['planet.magnetopause'], [0, 90], true),
  spaceWeather('physics', 'beltDose', 'Peak trapped radiation belt dose', 'Sv/yr', s => {
    const env = worldEnvOf(s);
    if (!env || !env.belts.present) return 0;
    return env.belts.zones.reduce((m, z) => Math.max(m, z.peakDoseSvYr), 0);
  }, ['planet.magnetopause'], log, true),
  spaceWeather('physics', 'windLoss', 'Atmospheric escape rate to stellar wind', 'kg/s',
    s => worldEnvOf(s)?.loss.totalLossKgS ?? null, ['planet.pressure', 'planet.magnetopause', 'planet.windPressure'], log, true),
];
