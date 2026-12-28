import { broken } from '../../../core/result';
import { watersWorldOf } from '../../../kinds/land/planet/living/sea/waters-of';
import { smooth } from '../../../makers/land/terrain-processes/noise';
import { openWaters, type WaterReading, type WatersFace } from '../../../makers/land/waters/face';
import { sayWatersFault } from '../../../makers/land/waters/verb';
import { entries, log, share, withScience, type Field } from '../../field.ts';
import type { FieldSite } from '../site';

const waterGlobe = entries(
  'planet',
  'globe',
  'closed-form sphere + 3D wave lattice',
  'one local waters evaluation',
  'openWaters → level, tides, currents, waves and depth',
);

const faceCache = new WeakMap<object, WatersFace | null>();

function buildWatersFace(s: FieldSite): WatersFace | null {
  const living = s.living();
  if (!living) return null;
  const cached = faceCache.get(living);
  if (cached !== undefined) return cached;

  if (living.planet.giant) {
    faceCache.set(living, null);
    return null;
  }
  const body = s.body(), system = s.system(), solution = s.mix()?.solution;
  const world = watersWorldOf({ planet: solution ? { ...living.planet, solution } : living.planet, globe: living.globe, radiusM: living.radiusM, system, bodyId: body?.id });

  const opened = openWaters(world);
  if (!opened.ok) {
    broken('field-waters failed to open world: ' + sayWatersFault(opened.error));
  }
  faceCache.set(living, opened.value);
  return opened.value;
}

const siteReadingCache = new WeakMap<object, WaterReading | null>();

function sampleWaters(s: FieldSite): WaterReading | null {
  const cached = siteReadingCache.get(s);
  if (cached !== undefined) return cached;
  const dir = s.point.dir;
  if (!dir) return null;
  const face = buildWatersFace(s);
  if (!face) {
    siteReadingCache.set(s, null);
    return null;
  }
  const res = face.at(
    { dir: [dir[0], dir[1], dir[2]], footprintM: 250 },
    s.time ?? 0n,
  );
  if (!res.ok) {
    broken('field-waters query failed: ' + sayWatersFault(res.error));
  }
  const r = res.value;
  const out = r.liquidRecord || face.world.waterShare > 0 ? r : null;
  siteReadingCache.set(s, out);
  return out;
}

export const waterFields: readonly Field[] = withScience([
  {
    ...waterGlobe(
      'physics',
      'currents',
      'Sea velocity',
      'm/s',
      s => {
        const r = sampleWaters(s);
        return r ? (r.surfacePresent ? r.flowSpeedMS : 0) : null;
      },
      ['planet.east', 'planet.north', 'planet.flows', 'planet.height'],
    ),
    flow: s => {
      const r = sampleWaters(s);
      return r ? (r.surfacePresent ? r.flowVectorBodyMS : [0, 0, 0]) : null;
    },
  },
  waterGlobe(
    'physics',
    'tides',
    'Tide height',
    'm',
    s => sampleWaters(s)?.level.tide.heightM ?? null,
    ['planet.mass', 'planet.radius', 'planet.day'],
  ),
  waterGlobe(
    'physics',
    'iceSheet',
    'Ice thickness',
    'm',
    s => {
      const r = sampleWaters(s);
      return r ? (r.surfacePresent ? r.iceThicknessM : 0) : null;
    },
    ['planet.warmth', 'planet.height'],
  ),
  waterGlobe(
    'physics',
    'seaLevel',
    'Water surface level',
    'm',
    s => {
      const r = sampleWaters(s);
      return r ? r.level.seaStillLevelM + (r.surfacePresent ? r.wave.heightM : 0) : null;
    },
    ['planet.tides', 'planet.height'],
  ),
  waterGlobe(
    'physics',
    'waveHeight',
    'Significant wave height',
    'm',
    s => {
      const r = sampleWaters(s);
      return r ? (r.surfacePresent ? r.wave.significantHeightM : 0) : null;
    },
    ['planet.east', 'planet.north', 'planet.height'],
  ),
  waterGlobe(
    'physics',
    'foamShare',
    'Wave foam cover',
    'share',
    s => {
      const r = sampleWaters(s);
      return r ? (r.surfacePresent ? r.wave.foamShare : 0) : null;
    },
    ['planet.waveHeight'],
    share,
  ),
  waterGlobe(
    'physics',
    'clearness',
    'Underwater visibility',
    'm',
    s => {
      const r = sampleWaters(s);
      if (!r) return null;
      const depthFade = smooth(0, 0.5, r.surfacePresent ? r.depthM : 0);
      return r.column.optics.clearnessM * depthFade;
    },
    ['planet.chl', 'planet.cdom', 'planet.silt', 'planet.height'],
    log,
  ),
  waterGlobe(
    'physics',
    'waterTable',
    'Ground water table',
    'm',
    s => sampleWaters(s)?.waterTableM ?? null,
    ['planet.rain', 'planet.height'],
  ),
  {
    ...waterGlobe(
      'generation',
      'seaZone',
      'Ocean depth zone',
      'kind',
      s => sampleWaters(s)?.column.zone ?? null,
      ['planet.height', 'planet.clearness'],
    ),
    kinds: true,
  },
], { geology: 'tides', climate: 'currents iceSheet' });
