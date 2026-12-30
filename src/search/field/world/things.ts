import { BLOCKS, BODIES, CELL, WIDTHS, cellLevel, chanceOf, covered } from '../../../engine/run/things/ground/strewn';
import { faceOf } from '../../../core/math/geometry/cube';
import { inCell } from '../../../engine/run/things/place';
import { causeOf } from '../../../makers/land/planet-sites/living/ground/causes';
import { closure } from '../../../makers/life/flora/sites/causes/cause';
import { craftAt } from '../../catalogue/craft';
import { succeeded } from '../../../core/result';
import { LIFE_KEYS, LIFE_WORDS, lifeOn } from '../../catalogue/lives';
import { entries, missing, share, withScience } from '../../field.ts';
import type { FieldSite } from '../site';

const wood = entries('things', 'ground', 'root lattice, about 8 m', 'one cause', 'Growth → tree and herb sites');
const leaf = entries('things', 'body', 'one flora', 'one record', 'leafOf → leaf optics');
const life = entries('things', 'body', 'one body', 'one life query', 'lifeOn → catalogue search');
const stones = entries('things', 'ground', 'one placement block', 'one block centre', 'covered → chanceOf → loose stones');
function stoneChance(s: FieldSite, widthM: number) {
  const { face, u, v } = faceOf(s.point.dir!), b = s.body()!;
  const level = cellLevel(b.radius, CELL * widthM), side = 2 ** level;
  const block = (x: number) => Math.min(side * BLOCKS - 1, Math.floor((x + 1) * side * BLOCKS / 2));
  const x = block(u), y = block(v);
  const cell = { frame: b.id, level, at: [face, Math.floor(x / BLOCKS), Math.floor(y / BLOCKS)] as const };
  const centre = inCell(cell, (x % BLOCKS + .5) / BLOCKS, (y % BLOCKS + .5) / BLOCKS);
  const { fields, point } = s.ground([...centre], level);
  return chanceOf(widthM, covered(fields.at('land.matter', point).broken));
}
export const thingFields = withScience([
  wood('physics', 'light', 'Sky left open by trees', 'share', s => {
    const f = s.forest();
    return f && f.plants.light(f.face, f.x, f.y);
  }, [], share),
  wood('generation', 'age', 'Years since trees fell', 'yr', s => s.forest()?.here.age),
  wood('generation', 'trees', 'Ground open to trees before competition', 'weight', s => {
    const f = s.forest();
    return f && f.plants.open(f.here);
  }, ['ground.whole', 'ground.snow', 'ground.slope', 'ground.soil', 'ground.salt'], share),
  wood('generation', 'closure', 'Crown cover allowed', 'share', s => {
    const f = s.forest();
    return f && closure(causeOf(f.here));
  }, ['ground.warmth', 'ground.swing', 'ground.wet', 'ground.soil'], share),
  wood('generation', 'herbs', 'Low growth on open ground', 'share', s => s.forest()?.here.grass, ['ground.snow', 'ground.slope'], share),
  ...(['chl', 'car', 'ant'] as const).map((k, i) =>
    leaf('chemistry', k, ['Chlorophyll', 'Carotenoids', 'Anthocyanins'][i]!, 'µg/cm²',
      s => s.planet() && s.land()?.grown ? s.planet()!.leaf?.[k] : null, ['planet.plants'])),
  ...WIDTHS.slice(0, BODIES).map((width, i) =>
    stones('generation', 'stone' + i, 'Stone chance before water check, up to ' + width + ' m', 'share',
      s => stoneChance(s, width), [], share)),
  {
    ...life('generation', 'stations', LIFE_WORDS.stations.label, 'status', () => undefined),
    source: 'works → standing orbital stations',
    faces: ['works'] as const,
    async from(asked, take) {
      const craft = await craftAt(take, asked);
      return craft.ok ? succeeded(() => craft.value.length ? 'yes' : 'no') : craft;
    },
  },
  ...LIFE_KEYS.filter(k => k !== 'stations').flatMap(k => LIFE_WORDS[k].answered.length ? [
    life('generation', k, LIFE_WORDS[k].label, 'status', s => {
      const found = lifeOn(s.system()!, s.body()!, s.source.how);
      if (found?.may?.includes(k)) return 'may';
      return LIFE_WORDS[k].answered.some(g => found?.[g]?.includes(k)) ? 'yes' : 'no';
    }),
  ] : missing('things', 'body', 'generation', k === 'ships' ? 'A catalogue of ships in flight is not in yet' : 'No generated world answer in LIFE_WORDS', { [k]: LIFE_WORDS[k].label })),
  ...missing('things', 'ground', 'generation', 'No placement on catalogue ground', {
    buildings: 'Building sites', animalSites: 'Animal sites',
  }),
], { geology: 'stone0 stone1 stone2 stone3 stone4 stone5' }, 'life');
