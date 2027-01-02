import { expect, it, vi } from 'vitest';
import { placing, settingsOf, type PlaceAsk, type Placed } from '../../../../../src/engine/run/things/place';
import { herb } from '../../../../../src/kinds/life/herb/world';
import { tree } from '../../../../../src/kinds/life/tree/world';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { charterSteps, globeSteps, groundClimateSteps } from '../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { Ground } from '../../../../../src/makers/life/flora/sites/grown';
import { digest } from '../../../names/digits';

const radiusM = 6.2e6, kinds = { herb, tree };
// source: placement records to ten digits from the two seeded land transects, as 526f84c98 makes them: the line before the blocks and the kept samples of causes.ts came to it; the lowland of seed 20261 has hazels where its clipped hedges stood before c52742222.
const cells = [
  [11, 'coast', 'herb', 2, 22, [1, 3458980, 3031942], 'b036b2e9f1d9f71939a6f2c99dce943c0a102e449971ae3bd02912c1f7ff23cb'],
  [11, 'coast', 'herb', 4, 19, [1, 432372, 378992], 'f0b6a763cae4b672601246d1c60db37b9450ad6bf82a8b89f72b6b86af85db5e'],
  [11, 'coast', 'tree', 0, 19, [1, 432372, 378992], '315cf13b2b2d71dd4e63b2dce1cbe7737acd8e2b383e76ef2413392085194f54'],
  [11, 'lowland', 'herb', 2, 22, [0, 2970422, 2035417], '0586ad9e1935b61f65ba4b86bc95c2c381c2f3bfce34060535185e29109d6b4f'],
  [11, 'lowland', 'tree', 0, 19, [0, 371302, 254427], '351d9d91ff07050bf29e85f8d1892466f3aa61f6df29b65a1e3f67ad8a87570d'],
  [11, 'upland', 'herb', 2, 22, [0, 522659, 1911948], 'a5612834fe254fdfd992fda59f15a7f5bed488309f2e3c6edcdfa7d7c2ac2615'],
  [11, 'upland', 'tree', 0, 19, [0, 65332, 238993], 'f99087cd19a571766e35900e1dd6fae4cfc06a74fdd57bfa0f0968756214e344'],
  [20261, 'coast', 'herb', 2, 22, [2, 2736682, 3351206], 'b696311fc9fc41c0e2f4b6551865b66496fbd45d3a0ce934bbb627f97a6f855c'],
  [20261, 'coast', 'tree', 0, 19, [2, 342085, 418900], '2216015cb30a9a7461d79e024806dfc4104f3c14b0106d01931c6c16284ebab3'],
  [20261, 'lowland', 'herb', 2, 22, [0, 2970422, 2035417], '4e86bef6c8f45a78a02f73e3a0aafe682adbecc9b2aaa2e537aaea936db576ff'],
  [20261, 'lowland', 'tree', 0, 19, [0, 371302, 254427], '42ee745310a38dae0344f6b3bf630b75ac008f6a2f87f736aac95c081b71d010'],
  [20261, 'upland', 'herb', 2, 22, [3, 1134600, 894240], '01bc179561bcc378034a34944acb80d62ffdab9b685caf509eee4f06591d8ca5'],
  [20261, 'upland', 'tree', 0, 19, [3, 141825, 111780], '6c4b5a417efb9ba675cd952c045702b00cf1db591f805490b9948f88c17eff67'],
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

it('keeps the exact herb and tree records on the coast, lowland and upland of two seeds', () => {
  const job = placing(Object.values(kinds)).jobs!.cell!;
  for (const seed of [11, 20261]) for (const { area, expected, ask } of requests(seed)) {
    expect(digest(job.run(ask)), `${seed} ${area} ${ask.kind} layer ${ask.cell.layer}`).toBe(expected);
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
