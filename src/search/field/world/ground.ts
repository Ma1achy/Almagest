import { succeeded } from '../../../core/result';
import { atPlace } from '../../../engine/run/fields/addressed';
import { sayFault } from '../../../session/plug/register';
import { crustFields } from './crust';
import { CELLS, direction, faceOf, FINEST_TEXEL_M, nodeAt, texelM } from '../../../core/math/geometry/cube';
import { len } from '../../../makers/land/terrain/noise';
import { exitanceWm2 } from '../../../core/physics/light/stellar';
import { density } from '../../../makers/land/planet-sites/land/craters';
import { dryRockWarmthK, madeMatter } from '../../../kinds/land/planet/land/made/matter';
import { steep } from '../../../kinds/land/planet/land/page/index';
import { listOf, matter, sheet, type Matter } from '../../../makers/land/planet-sites/land/ground/relief';
import {
  BIOMES, LIFE_LEVELS, biomeIndexAt, craterAgeAt, iceShareAt, lifeIndexAt,
  volcanicHeatAt, waterDepthAt,
} from '../../../kinds/land/planet/land/ground/surface-fields';
import { growing, LIVE, type IncisedSheet, type LivingSheet } from '../../../makers/land/planet-sites/living/ground/relief';
import { wet } from '../../../makers/land/planet-sites/living/record';
import { causeLevel } from '../../../makers/land/planet-sites/living/ground/causes';
import { slopeAt } from '../../../makers/life/flora/sites/grown';
import { entries, log, missing, share, withScience } from '../../field.ts';
import type { FieldSite } from '../site';

const finest = 'terrain level down to ' + FINEST_TEXEL_M + ' m';
const surface = entries('ground', 'ground', finest, 'four nodes', 'groundOfCell → Fields.at → placement');
const node = entries('ground', 'ground', finest, 'one node and neighbours', 'sheet and steep → matter → ground page');
const roots = entries('ground', 'ground', 'root lattice, about 8 m', 'four nodes', 'Causes.at → growth and placement');
const at = (s: FieldSite) => s.ground(s.point.dir!, s.point.groundLevel);
type Material = Matter & {
  exposure?: number; fresh?: number; held?: number;
  incisionM?: number; slope: number; surfaceK: number; riverFlow?: number; volcanicHeat?: number;
  ice?: number; biome: string; life: string; waterDepth?: number; rain?: number; names: readonly string[];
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
    slope: tan, surfaceK: 215, biome: 'Bare rock', life: 'None', names,
  };
  let T = 215, R = 0, wood = 0, grass = 0, lavaShare = 0, wDepth = 0;
  let ch: Float64Array | undefined, chOff = 0;
  if (w.made) {
    const made = madeMatter(w, w.made, page, d, h, tan, texel, names, result);
    ({ warmthK: T, lavaShare, ch, chOff } = made);
    result.exposure = craterAgeAt(w, page, 4, ch, chOff);
    result.volcanicHeat = volcanicHeatAt(w, d, ch, chOff) ?? (made.lava ? exitanceWm2(T) : undefined);
  } else {
    matter(w, d, page, 4, rise, texel, result);
    if (!w.living) {
      result.exposure = page.age[4]!;
      result.fresh = page.fresh[4]!;
      result.held = page.held[4]!;
      T = dryRockWarmthK(d);
      result.volcanicHeat = volcanicHeatAt(w, d);
    } else {
      const climate = growing(w.living, d, page as LivingSheet, 4, rise, texel);
      T = climate.T; R = climate.R; wood = climate.wood; grass = climate.grass;
      if (wet(w.living.planet)) {
        result.rain = R;
        wDepth = result.waterDepth = waterDepthAt(h, (page as LivingSheet).water[4]!);
        result.incisionM = (page as IncisedSheet).incisionM[4]!;
        if (w.living.globe.rivers.length > 0) result.riverFlow = (page as IncisedSheet).flowM3S[4]!;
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
export const groundFields = withScience([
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
  node('physics', 'rain', 'Rain on the ground', 'm/yr', s => material(s)?.rain, ['planet.rain'], log),
  { ...node('chemistry', 'matter', 'Surface materials', 'share', s => {
    const m = material(s);
    return m && m.names[m.share.reduce((best, x, i) => x > m.share[best]! ? i : best, 0)];
  }), mix: (s: FieldSite) => material(s) },
  node('generation', 'incision', 'River incision', 'm', s => material(s)?.incisionM, ['ground.height'], log),
  node('physics', 'riverFlow', 'River discharge', 'm³/s', s => material(s)?.riverFlow, ['ground.water'], log),
  node('physics', 'volcanicHeat', 'Volcanic heat flux', 'W/m²', s => material(s)?.volcanicHeat, ['planet.gravity'], log),
  node('physics', 'ice', 'Surface ice and snow', 'share', s => material(s)?.ice, ['ground.surfaceWarmth'], share),
  {
    id: 'ground.lift', name: 'Floating land', unit: 'field strength', scale: 'ground', shape: 'ground',
    family: 'generation', science: 'geology', state: 'not in yet', range: null, colour: 'linear',
    source: 'Lift by gravity and field strength awaits dated map sampling', reads: [], faces: ['ground'], finest, cost: 'one body',
    async from(asked, take) {
      const ground = await atPlace(take, 'ground', asked);
      if (!ground.ok) return ground;
      const { land } = ground.value;
      return succeeded(() => land && (land.floats ?? 0));
    },
  },
  {
    id: 'ground.landform', name: 'Landform', unit: 'kind', scale: 'ground', shape: 'ground',
    family: 'generation', science: 'geology', state: 'used', range: 'sample', colour: 'linear',
    source: 'Landforms at the map date and ground cell size', reads: [], faces: ['landforms'], finest, cost: 'one ground sample',
    async from(asked, take) {
      const forms = await atPlace(take, 'landforms', asked);
      if (!forms.ok) return forms;
      return succeeded(({ point, body }: FieldSite) => {
        const world = body();
        if (!point.dir || !world || point.groundLevel === undefined) return;
        const answer = forms.value.at({ direction: [...point.dir], cellM: texelM(world.radius, point.groundLevel) });
        return answer.ok ? answer.value[0]?.id : sayFault(answer.error);
      });
    },
  },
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
  ...missing('ground', 'ground', 'physics', 'No local catalogue reading', { stress: 'Rock stress', pressure: 'Pore pressure' }),
], {
  geology: 'height incision broken exposure craters fresh held grain0 grain1 grain2 grain3 loose slope bank soil stress pressure',
  climate: 'level water warmth swing soaked wet snow rain',
  life: 'whole',
});
