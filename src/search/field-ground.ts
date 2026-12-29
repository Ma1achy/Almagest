import { CELLS, direction, faceOf, FINEST_TEXEL_M, nodeAt, texelM } from '../core/cube';
import { density } from '../kinds/planet/land/craters';
import { steep } from '../kinds/planet/land/page';
import { listOf, matter, sheet, type Matter } from '../kinds/planet/land/relief';
import { LIVE } from '../kinds/planet/living/relief';
import { causeLevel } from '../kinds/planet/living/causes';
import { slopeAt } from '../makers/flora/sites/grown';
import { entries, log, missing, share } from './field';
import type { FieldSite } from './field-site';

const finest = 'terrain level down to ' + FINEST_TEXEL_M + ' m';
const surface = entries('ground', 'ground', finest, 'four nodes', 'groundOfCell → Fields.at → placement');
const node = entries('ground', 'ground', finest, 'one node and neighbours', 'sheet and steep → matter → ground page');
const roots = entries('ground', 'ground', 'root lattice, about 8 m', 'four nodes', 'Causes.at → growth and placement');
const at = (s: FieldSite) => s.ground(s.point.dir!, s.point.groundLevel);
type Material = Matter & { exposure?: number; fresh?: number; held?: number };
const made = new WeakMap<FieldSite, Material>();
function material(s: FieldSite) {
  const w = s.world();
  if (!w || w.made) return;
  const old = made.get(s);
  if (old) return old;
  const { face, u, v } = faceOf(s.point.dir!), level = s.point.groundLevel ?? causeLevel(w.radiusM);
  const n = CELLS / 2 * 2 ** level, x = Math.round((u + 1) * n), y = Math.round((v + 1) * n);
  const d = direction(face, nodeAt(level, x), nodeAt(level, y));
  const page = sheet(w, face, level, x - 1, y - 1, 3, 3);
  const result: Material = { share: new Float64Array(listOf(w).length), loose: 0, cover: [0, 0, 0, 0] };
  matter(w, d, page, 4, steep(w, face, level, page, 1, 1), texelM(w.radiusM, level), result);
  if (!w.living) {
    result.exposure = page.age[4]!;
    result.fresh = page.fresh[4]!;
    result.held = page.held[4]!;
  }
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
    const exposure = material(s)?.exposure;
    return exposure === undefined ? null : density(1000, exposure, s.world()!.law);
  }, ['ground.exposure'], log),
  node('generation', 'fresh', 'Fresh rock thrown out', 'share', s => material(s)?.fresh, ['ground.exposure'], share),
  node('generation', 'held', 'Sand held by crater floors', 'share', s => material(s)?.held, [], share),
  node('physics', 'loose', 'Loose cover', 'share', s => material(s)?.loose, [], share),
  node('physics', 'soaked', 'Surface wetness', 'share', s => material(s)?.wet, [], share),
  ...LIVE.map((name, i) => node('chemistry', 'matter' + i, name, 'surface share', s => material(s)?.share[i], [], share)),
  ...['over 2 m', '0.5–2 m', '0.125–0.5 m', 'under 0.125 m'].map((width, i) =>
    node('generation', 'grain' + i, 'Loose pieces ' + width, 'cover', s => material(s)?.cover[i], [], share)),
  roots('physics', 'slope', 'Slope at roots', 'rise/run', s => s.plants() && slopeAt(s.plants()!, s.point.dir!)),
  roots('physics', 'warmth', 'Temperature at roots', '°C', s => s.forest()?.here.T, ['planet.warmth']),
  roots('physics', 'swing', 'Seasonal temperature range', 'K', s => s.forest()?.here.swing, ['planet.inland', 'planet.pressure']),
  roots('physics', 'bank', 'Distance to bank', 'm', s => s.forest()?.here.bank),
  roots('chemistry', 'salt', 'Sea salt near roots', 'index', s => s.forest()?.here.salt, ['ground.bank'], share),
  roots('generation', 'wet', 'Water for roots', 'index', s => s.forest()?.here.wet, ['ground.warmth', 'ground.slope'], share),
  roots('generation', 'soil', 'Soil depth', 'index', s => s.forest()?.here.soil, ['ground.warmth', 'ground.swing', 'ground.slope'], share),
  roots('generation', 'snow', 'Snow cover', 'share', s => s.forest()?.here.snow, ['ground.warmth', 'ground.slope'], share),
  roots('generation', 'whole', 'Unbroken wood and daylight', 'weight', s => s.forest()?.here.whole, [], share),
  ...missing('ground', 'ground', 'chemistry', 'Surface materials and mineral spectra carry no elemental inventory', {
    minerals: 'Mineral mass shares', elements: 'Soil elements', nutrients: 'Available nutrients',
  }),
  ...missing('ground', 'ground', 'physics', 'No local catalogue reading', { stress: 'Rock stress', pressure: 'Pore pressure' }),
];
