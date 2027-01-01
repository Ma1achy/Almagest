import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { placing, settingsOf, type PlaceAsk, type Placed } from '../../../../../src/engine/run/things/place';
import { herb } from '../../../../../src/kinds/life/herb/world';
import { tree } from '../../../../../src/kinds/life/tree/world';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { charterSteps, globeSteps, groundClimateSteps } from '../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { Ground } from '../../../../../src/makers/life/flora/sites/grown';

const radiusM = 6.2e6, kinds = { herb, tree };
// source: baseline 9501190d7, exact placement records from the two seeded land transects.
const cells = [
  [11, 'coast', 'herb', 2, 22, [1, 3458980, 3031942], 'eef46741adfc3a9f76294d3b78f37a45f113092ac9d44ee77c7a038a88ff09a1'],
  [11, 'coast', 'herb', 4, 19, [1, 432372, 378992], '04c620e43849d47c6df662ed4bcd1fb49af09a53671d31be30f18379ef05975c'],
  [11, 'coast', 'tree', 0, 19, [1, 432372, 378992], 'bf7c9eee8e5aea4addb96c854a58a27fa763d5a77bc0f46b1d988b33ac227214'],
  [11, 'lowland', 'herb', 2, 22, [0, 2970422, 2035417], '4ba72f1b7d78972ac0258780605277fcfed10ff7429041d06221b7703d2db3c3'],
  [11, 'lowland', 'tree', 0, 19, [0, 371302, 254427], 'd9200ebb9c63b9fdff212cf7f6efb3e9ee8defded4a11236484182cec4a55078'],
  [11, 'upland', 'herb', 2, 22, [0, 522659, 1911948], 'bfbe4d09ae15450872a692a616ad8124035f99db18315743ece3a0655bfb08ee'],
  [11, 'upland', 'tree', 0, 19, [0, 65332, 238993], '6022dab42bb95b7d245e3a4dc845dfdeeead4001d93fc8b9e73cf922057f23d9'],
  [20261, 'coast', 'herb', 2, 22, [2, 2736682, 3351206], 'f50ffbca766bc1cb0cecd3850cf3e8f95b06eb7a959ec9bd10046c3e86f7d4a4'],
  [20261, 'coast', 'tree', 0, 19, [2, 342085, 418900], 'd6bb45b6319ff20e52a704d97907a0c9983ccee611d6febb40e1a1854f235578'],
  [20261, 'lowland', 'herb', 2, 22, [0, 2970422, 2035417], 'f6febc2f8bab567c353e009d337143e6c637761b85a82146bc90231e63f6cad1'],
  [20261, 'lowland', 'tree', 0, 19, [0, 371302, 254427], 'cc1fb3025ee73605caf08cbe2595c11de5ef712db87d182ae17bf824457dfbda'],
  [20261, 'upland', 'herb', 2, 22, [3, 1134600, 894240], 'a6149e5bd024d8bfe4e8a9e1e4d33bdb7869d4bc76257173b3f51606640b8ee1'],
  [20261, 'upland', 'tree', 0, 19, [3, 141825, 111780], 'b29e97337e1088fd0b5b9e84f02b0e54158b96f32b15aa511573554c585fce0a'],
] as const;

function requests(seed: number) {
  const planet = { ...WORLDS.wet, seed, rivers: false };
  const land = { seed, gravity: planet.gravity, oldestGyr: planet.age, planet, grown: true };
  const charter = atOnce(charterSteps(planet, radiusM));
  const climate = atOnce(groundClimateSteps(planet, radiusM, charter));
  const map = atOnce(globeSteps(planet, radiusM, { ...charter, ...climate }));
  return cells.filter(row => row[0] === seed).map(([, area, kind, layer, level, [face, i, j], expected]) => {
    const cell = { frame: 'ground', level, at: [face, i, j] as [number, number, number], layer };
    const ask: PlaceAsk = { kind, cell, ground: { body: 'world', frame: cell.frame, radiusM, gravity: planet.gravity, seed, eyeM: [0, 0, 0], land },
      settings: settingsOf(kinds[kind], { amount: 1 }), on: [], terrain: { ...map } };
    return { area, expected, ask };
  });
}

function digest(made: Placed): string {
  const records = JSON.stringify(made, (_, value: unknown) => Object.is(value, -0) ? '~negative-zero' : value);
  return createHash('sha256').update(records).digest('hex');
}

it('keeps the exact herb and tree records on the coast, lowland and upland of two seeds', () => {
  const job = placing(Object.values(kinds)).jobs!.cell!;
  for (const seed of [11, 20261]) for (const { area, expected, ask } of requests(seed)) {
    expect(digest(job.run(ask) as Placed), `${seed} ${area} ${ask.kind} layer ${ask.cell.layer}`).toBe(expected);
  }
}, 30_000);

it('delivers the ground herbs before preparing tree-borne plants and keeps every delivered record', () => {
  const { ask, expected } = requests(11).find(({ ask }) => ask.cell.layer === 4)!;
  let now = 0;
  const job = placing(Object.values(kinds), () => now += 100).jobs!.cell!;
  const trees = vi.spyOn(Ground.prototype, 'trees');
  try {
    const work = job.steps!(ask) as Generator<Placed | undefined, Placed>;
    let step = work.next();
    while (!step.done && !step.value?.items.length) step = work.next();
    expect(step.done).toBe(false);
    expect(trees).not.toHaveBeenCalled();
    const first = step.value!.items;
    while (!step.done) step = work.next();
    expect(trees).toHaveBeenCalled();
    expect(step.value.items.slice(0, first.length)).toEqual(first);
    expect(digest(step.value)).toBe(expected);
  } finally {
    trees.mockRestore();
  }
}, 30_000);
