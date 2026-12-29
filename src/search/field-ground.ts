import { crustFields } from './field-crust';
import { CELLS, direction, faceOf, FINEST_TEXEL_M, nodeAt, texelM } from '../core/cube';
import { len, sat, scale } from '../makers/land/noise';
import { C } from '../makers/land/planet-surfaces/height.ts';
import { STEFAN } from '../universe/systems/record';
import { density } from '../kinds/planet/land/craters';
import { BRIGHT, onOld, painted, sortOf, type MadeSheet } from '../kinds/planet/land/made';
import { steep } from '../kinds/planet/land/page';
import { listOf, matter, sheet, type Matter } from '../kinds/planet/land/relief';
import {
  BIOMES, LIFE_LEVELS, biomeIndexAt, craterAgeAt, iceShareAt, lifeIndexAt,
  madeWarmthK, riverFlowAt, volcanicHeatAt, waterDepthAt,
} from '../kinds/planet/land/surface-fields';
import { growing, LIVE, type LivingSheet } from '../kinds/planet/living/relief';
import { wet } from '../kinds/planet/living/record';
import { causeLevel } from '../kinds/planet/living/causes';
import { slopeAt } from '../makers/flora/sites/grown';
import { entries, log, missing, share } from './field';
import type { FieldSite } from './field-site';

const finest = 'terrain level down to ' + FINEST_TEXEL_M + ' m';
const surface = entries('ground', 'ground', finest, 'four nodes', 'groundOfCell → Fields.at → placement');
const node = entries('ground', 'ground', finest, 'one node and neighbours', 'sheet and steep → matter → ground page');
const roots = entries('ground', 'ground', 'root lattice, about 8 m', 'four nodes', 'Causes.at → growth and placement');
const at = (s: FieldSite) => s.ground(s.point.dir!, s.point.groundLevel);
type Material = Matter & {
  exposure?: number; fresh?: number; held?: number;
  slope: number; surfaceK: number; riverFlow?: number; volcanicHeat?: number;
  ice?: number; biome: string; life: string; waterDepth?: number;
};
const made = new WeakMap<FieldSite, Material>();
function material(s: FieldSite) {
  const w = s.world();
  if (!w) return;
  const old = made.get(s);
  if (old) return old;
  const { face, u, v } = faceOf(s.point.dir!), level = s.point.groundLevel ?? causeLevel(w.radiusM);
  const n = CELLS / 2 * 2 ** level, x = Math.round((u + 1) * n), y = Math.round((v + 1) * n);
  const d = direction(face, nodeAt(level, x), nodeAt(level, y));
  const page = sheet(w, face, level, x - 1, y - 1, 3, 3);
  const rise = steep(w, face, level, page, 1, 1), tan = len(rise), texel = texelM(w.radiusM, level);
  const h = page.h[4]!;
  const names = listOf(w);
  const result: Material = {
    share: new Float64Array(names.length), loose: 0, cover: [0, 0, 0, 0],
    slope: tan, surfaceK: 215, biome: 'Bare rock', life: 'None',
  };
  let T = 215, R = 0, wood = 0, grass = 0, lavaShare = 0, wDepth = 0;
  let ch: Float64Array | undefined, chOff = 0;
  if (w.made) {
    const isMadeLava = ['lava', 'io', 'magma'].includes(String(sortOf(w.made.kind)));
    if (w.made.colour && 'c' in page && !painted(w.made)) {
      const ms = page as MadeSheet;
      ch = ms.c; chOff = 4 * w.made.channels;
      const alb = new Float64Array(Math.max(1, names.length - 1)), dOld = onOld(d);
      const g = w.made.colour.ground(scale(dOld, w.radiusM + h), dOld, h, tan, ch.subarray(chOff, chOff + w.made.channels), texel, alb);
      let dark = 1;
      for (let q = 0; q < names.length - 1; q++) { const val = Math.max(alb[q]!, 0) / BRIGHT; result.share[q] = val; dark -= val; }
      result.share[names.length - 1] = Math.max(dark, 0);
      result.loose = sat(1 - Math.min(1, tan * 0.8 + (g.rough > 0.35 ? 0.3 : 0)));
      T = madeWarmthK(w.made, dOld, ch, chOff);
      if (isMadeLava) lavaShare = sat(ch[chOff + C.b]!);
    } else {
      const pWarm = (page as { warm?: Float32Array }).warm;
      T = pWarm?.[4] ?? (isMadeLava ? 1200 : 200);
      lavaShare = isMadeLava ? sat((T - 700) / 900) : 0;
      result.share[0] = 1;
      result.loose = sat(1 - Math.min(1, tan));
    }
    result.exposure = craterAgeAt(w, page, 4, ch, chOff);
    result.volcanicHeat = volcanicHeatAt(w, d, ch, chOff) ?? (isMadeLava ? STEFAN * T ** 4 : undefined);
  } else {
    matter(w, d, page, 4, rise, texel, result);
    if (!w.living) {
      result.exposure = page.age[4]!;
      result.fresh = page.fresh[4]!;
      result.held = page.held[4]!;
      const cosLat = Math.sqrt(Math.max(0, 1 - d[2] * d[2]));
      T = 150 + 100 * cosLat ** 0.5;
      result.volcanicHeat = volcanicHeatAt(w, d);
    } else {
      const climate = growing(w.living, d, page as LivingSheet, 4, rise, texel);
      T = climate.T; R = climate.R; wood = climate.wood; grass = climate.grass;
      if (wet(w.living.planet)) {
        wDepth = result.waterDepth = waterDepthAt(h, (page as LivingSheet).water[4]!);
        if (w.living.globe.rivers.length > 0) result.riverFlow = riverFlowAt(w.living.globe, w.radiusM, d);
      }
      result.volcanicHeat = volcanicHeatAt(w, d);
    }
  }
  result.surfaceK = T;
  result.ice = iceShareAt(w, result, ch, chOff);
  result.biome = BIOMES[biomeIndexAt(w, h, T, wDepth, result.ice ?? 0, wood, grass, result.loose, lavaShare)]!;
  result.life = LIFE_LEVELS[lifeIndexAt(w.living?.planet, d, T, wDepth, R, wood, grass)]!;
  made.set(s, result);
  return result;
}
export const groundFields = [
  surface('physics', 'height', 'Ground height', 'm', s => {
    const { fields, point } = at(s);
    return fields.at('land.height', point);
  }),
  surface('physics', 'level', 'Water level', 'm', s => {
    const { fields, point } = at(s);
    return fields.who('water.level') === 'stub' ? null : fields.at('water.level', point);
  }, ['ground.height']),
  surface('physics', 'water', 'Water depth', 'm', s => {
    const { fields, point } = at(s);
    return fields.who('water.depth') === 'stub' ? null : fields.at('water.depth', point);
  }, ['ground.height'], log),
  surface('generation', 'broken', 'Broken rock', 'share', s => {
    const { fields, point } = at(s);
    return fields.at('land.matter', point).broken;
  }, [], share),
  node('generation', 'exposure', 'Exposure to craters wider than 1 km', 'per km²', s => material(s)?.exposure, [], log),
  node('generation', 'craters', 'Expected craters 1 to 2 km across', 'per m²', s => {
    const exposure = material(s)?.exposure, law = s.world()?.law;
    return exposure === undefined || !law ? null : density(1000, exposure, law);
  }, ['ground.exposure'], log),
  node('generation', 'fresh', 'Fresh rock thrown out', 'share', s => material(s)?.fresh, ['ground.exposure'], share),
  node('generation', 'held', 'Sand held by crater floors', 'share', s => material(s)?.held, [], share),
  node('physics', 'loose', 'Loose cover', 'share', s => material(s)?.loose, [], share),
  node('physics', 'soaked', 'Surface wetness', 'share', s => material(s)?.wet, [], share),
  ...LIVE.map((name, i) => node('chemistry', 'matter' + i, name, 'surface share', s => material(s)?.share[i], [], share)),
  ...['over 2 m', '0.5–2 m', '0.125–0.5 m', 'under 0.125 m'].map((width, i) =>
    node('generation', 'grain' + i, 'Loose pieces ' + width, 'cover', s => material(s)?.cover[i], [], share)),
  node('physics', 'surfaceWarmth', 'Surface temperature', 'K', s => material(s)?.surfaceK, ['planet.mean']),
  node('physics', 'riverFlow', 'River discharge', 'm³/s', s => material(s)?.riverFlow, ['ground.water'], log),
  node('physics', 'volcanicHeat', 'Volcanic heat flux', 'W/m²', s => material(s)?.volcanicHeat, ['planet.gravity'], log),
  node('physics', 'ice', 'Surface ice and snow', 'share', s => material(s)?.ice, ['ground.surfaceWarmth'], share),
  node('generation', 'biome', 'Surface biome', 'kind', s => material(s)?.biome, ['ground.surfaceWarmth', 'ground.loose']),
  node('generation', 'life', 'Habitability', 'kind', s => material(s)?.life, ['ground.surfaceWarmth', 'planet.pressure']),
  roots('physics', 'slope', 'Slope', 'rise/run', s => s.plants() ? slopeAt(s.plants()!, s.point.dir!) : material(s)?.slope),
  roots('physics', 'warmth', 'Temperature at roots', '°C', s => s.forest()?.here.T, ['planet.warmth']),
  roots('physics', 'swing', 'Seasonal temperature range', 'K', s => s.forest()?.here.swing, ['planet.inland', 'planet.pressure']),
  roots('physics', 'bank', 'Distance to bank', 'm', s => s.forest()?.here.bank),
  roots('chemistry', 'salt', 'Sea salt near roots', 'index', s => s.forest()?.here.salt, ['ground.bank', 'planet.salt'], share),
  roots('generation', 'wet', 'Water for roots', 'index', s => s.forest()?.here.wet, ['ground.warmth', 'ground.slope'], share),
  roots('generation', 'soil', 'Soil depth', 'index', s => s.forest()?.here.soil, ['ground.warmth', 'ground.swing', 'ground.slope'], share),
  roots('generation', 'snow', 'Snow cover', 'share', s => s.forest()?.here.snow, ['ground.warmth', 'ground.slope'], share),
  roots('generation', 'whole', 'Unbroken wood and daylight', 'weight', s => s.forest()?.here.whole, [], share),
  ...crustFields,
  ...missing('ground', 'ground', 'chemistry', 'Weathered soil has no local balance yet', {
    elements: 'Soil elements',
  }),
  ...missing('ground', 'ground', 'physics', 'No local catalogue reading', { stress: 'Rock stress', pressure: 'Pore pressure' }),
];
