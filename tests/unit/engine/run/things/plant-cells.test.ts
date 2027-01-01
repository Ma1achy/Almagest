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
// source: exact placement records from the two seeded land transects, as 526f84c98 makes them: the line before the blocks and the kept samples of causes.ts came to it.
const cells = [
  [11, 'coast', 'herb', 2, 22, [1, 3458980, 3031942], '6828bad51f038dcdc6ffd897d692631354ad5e087e3bfc3b41017f411f38d4c5'],
  [11, 'coast', 'herb', 4, 19, [1, 432372, 378992], 'ede5b1083d1a7c2e3a9c76b3cf7a6495fc492ac569c31044040b2f852387f1e8'],
  [11, 'coast', 'tree', 0, 19, [1, 432372, 378992], '4c2758de399e286be73141ce1dd426523f07db108ca335f62a6662783f04d97a'],
  [11, 'lowland', 'herb', 2, 22, [0, 2970422, 2035417], 'cd11774cd11499ee1503db77992ba6dc48d3b49e03ad18765d3fd7549d4dc6ab'],
  [11, 'lowland', 'tree', 0, 19, [0, 371302, 254427], '1e5455af56ca232dbb7a5c119397062f39de0265b830eac24c551163149419d0'],
  [11, 'upland', 'herb', 2, 22, [0, 522659, 1911948], '612a6429fac4c75ab4aab05d5f83efebcb9db994e4838ae46fc71acc8b45b6c1'],
  [11, 'upland', 'tree', 0, 19, [0, 65332, 238993], '90e1563b162745428e69c71542c190a0436413486d649db4d7ce874ba0655c67'],
  [20261, 'coast', 'herb', 2, 22, [2, 2736682, 3351206], '660eba49cae9cbd0068e9f4f353f9555ea64e7ae988eca3c77619fbeeb920079'],
  [20261, 'coast', 'tree', 0, 19, [2, 342085, 418900], 'ccaaf137e039d44f4a92b321449fb64f7458468d8e3038e95940beb8814c8ad9'],
  [20261, 'lowland', 'herb', 2, 22, [0, 2970422, 2035417], '6523458fa3a71d0a4d1437be4e6209201b15c5e9a02d961bc7f600789948d297'],
  [20261, 'lowland', 'tree', 0, 19, [0, 371302, 254427], '68ebc66e1775661b560c041b477ea61e56a9d2dc25c5ec6ceba069c41da79bcd'],
  [20261, 'upland', 'herb', 2, 22, [3, 1134600, 894240], '22e7eb4c04fb2604627e68fba35d35ec5678e802c0948e5a582fede68aabded2'],
  [20261, 'upland', 'tree', 0, 19, [3, 141825, 111780], '69dab31b86b273195fa4b226fb2bb46b7831b2e78066d39c1cdaa2766a7a0f37'],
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
