import { valueOf } from '../names/value';
import { beforeAll } from 'vitest';
import { failed } from '../../../src/core/result';
import { draw } from '../../../src/core/random/chain';
import { sights } from '../../../src/names/place/sights';
import { type StarAt, type Vector3 } from '../../../src/names/place/where';
import type { Galaxy } from '../../../src/universe/census/galaxy';
import { generateProceduralSplats } from '../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { Finder, type Look } from '../../../src/search/find/match';
import { Tagged, type Asked, type Found, type Reach } from '../../../src/search/tagged';
import { galaxyScene } from '../../../src/session/galaxy/scene';
import { HOME } from '../../../src/session/universe';
import { drawnSeed } from '../../../src/universe/address/index';
import { openCatalogue } from '../../../src/universe/catalogue/index';
import { nowIn } from '../../../src/universe/time/now';
import { BORN } from '../../../src/universe/systems/stars/remnant';

export const ALL = { imagined: 1, peoples: 1 }, sky = openCatalogue({ seed: 1 });
export const stars: StarAt[] = Array.from({ length: 4000 }, (_, i) => { const u = (k: string) => draw(i + 1, `t.${k}`); return { in: [9, i, 3, 0, 5] as const, seed: 9e6 + i, at: [0, 1, 2].map(k => (draw(i, 't.at', k) - .5) * .02) as Vector3, light: 10 ** (-2.5 + 5 * u('l') ** 2), age: .3 + 10 * u('a'), metals: -.2, crowd: 8, ...i % 40 === 0 && { dead: BORN[Math.floor(255 * u('dead'))]! } }; });
export let look: Look, finder: Finder, tagged: Tagged;
beforeAll(() => {
  const { place, galaxy } = valueOf(sky.recordNow(HOME, nowIn(ALL).eta)), data = generateProceduralSplats(galaxyScene(galaxy as Galaxy, drawnSeed(1, HOME), 'laptop_32k'));
  look = { galaxy: HOME, place, at: [0, 0, 0], unitPc: 4700, stars, how: ALL, sights: sights(data.structureCtx, 4700) }; finder = new Finder(sky); finder.move(look); tagged = new Tagged(finder);
});
export const run = async (q: Asked, most = Infinity) => {
  const found: Found[] = [];
  let reach: Reach | undefined;
  for await (const x of tagged.find(q)) {
    if (x && 'fault' in x) valueOf(failed(x.fault));
    else if (x && 'id' in x) { found.push(x); if (found.length >= most) break; }
    else if (x) reach = x;
  }
  return { found, reach };
};
export const on = (...ids: string[]): Asked => ({ tags: ids.map(id => id[0] === '!' ? { id: id.slice(1), not: true } : { id }) });
