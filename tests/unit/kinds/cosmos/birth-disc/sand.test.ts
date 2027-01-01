import { expect, it } from 'vitest';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { radiance } from '../../../../../src/core/physics/light/planck';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import { youngDisc } from '../../../../../src/engine/simulate/worlds/scene';
import { sand } from '../../../../../src/kinds/cosmos/birth-disc/optics';
import { gridSteps, wholeOf } from '../../../../../src/kinds/cosmos/birth-disc/volume/grid';
import { birthHost, birthPart, type DiscSpace } from '../../../../../src/kinds/cosmos/birth-disc/volume/part';
import { discRows } from '../../../../../src/kinds/cosmos/birth-disc/volume/rows';
import { birthParameter, type Birth } from '../../../../../src/makers/cosmos/discs/planet-forming-disc';
import { laidByLaw, middleK } from '../../../../../src/universe/births/grains';
import { AU, SUN_KG } from '../../../../../src/universe/systems/record';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';
import { drawSplit } from '../../../engine/render/picture/split';

const MM = 1300, bands: Bands = { channels: [[[MM, 1]], [[MM, 1]], [[MM, 1]]], z: 0 }, W = 96, WIDE_AU = 300, AWAY_AU = 20000;
const named = youngDisc('main') as Birth, disc: Birth = { ...named, flow: undefined, winds: undefined };

async function lightFrom(lean: number): Promise<number> {
  const channels = valueOf(channelsOf(bands)), made = valueOf(await wholeOf(gridSteps(disc))), grid = { ...made, block: { key: 'dust', revision: 1, data: made.data } };
  const flat = new FlatScene(), space = flat.spaces[flat.space(childFrame(universeFrame(), { id: 'sand', kind: 'system', unitPc: PC_PER_KM / 1000 }))]! as DiscSpace;
  flat.volumes.hold(grid.block);
  space.birthDiscs = [{ address: 'disc', centre: [0, 0, 0], halfUnits: disc.rmax * AU, rows: { key: 'rows', revision: 1, ...discRows({ birth: disc, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], centre: [0, 0, 0], bands, grid }) } }];
  const scene = new LightScene({ width: W, height: W, focalPx: W * AWAY_AU / WIDE_AU }, bands, channels);
  valueOf(birthHost().giveLight!({ scene: flat } as never, scene, channels));
  const row = Float32Array.from(defaultViewRows(scene.view)), s = Math.sin(lean), c = Math.cos(lean), eye = [s * AWAY_AU * AU, 0, c * AWAY_AU * AU] as [number, number, number];
  row.set(eye); row.set([0, 1, 0], 8); row.set([c, 0, -s], 12); row.set([s, 0, c], 16);
  const out = drawSplit(scene, { rows: { floats: row, count: 1, stride: 24 }, eye: () => eye } as never, { deep: [], body: [birthPart], runs: 2 });
  let sum = 0;
  for (let p = 0; p < W * W; p++) sum += out[12 * p]!;
  return sum * (WIDE_AU / W) ** 2 * channels.wm2PerNmgy[0] ** -1;
}

it.runIf(able)('shines at a millimetre with all of its largest grains, though their sheet is thinner than a step', async () => {
  // source: photoreal/tools/objects/planet-discs-2/sand.py: R^-.8 to .85 of the reach of the gas, warm as the middle of the disc
  const at = (name: string) => birthParameter(disc, name), [takes, shines] = sand(MM, at('mostmm')), out = .85 * at('rd'), all = at('sand') * SUN_KG * 1000 / (2 * Math.PI * at('rs') ** .8 * out ** 1.2 / 1.2 * (AU * 100) ** 2);
  let told = 0;
  for (let au = .5; au < 2 * out; au += .5) {
    const depth = takes * all * (au / at('rs')) ** -.8 / (1 + (au / out) ** 9);
    told += 2 * Math.PI * au * .5 * shines * -Math.expm1(-depth) * radiance((middleK(disc.lum * (1 + disc.rim!.share), au) ** 4 + 11 ** 4) ** .25, MM);
  }
  const above = await lightFrom(0), leant = await lightFrom(Math.PI / 6);
  expect(above / told).toBeGreaterThan(.9);
  expect(above / told).toBeLessThan(1.15);
  expect(leant / above).toBeGreaterThan(.8);
  expect(leant / above).toBeLessThan(1.02);
});

it('shares all the dust of a disc out between its fine grains and its sheet', () => {
  for (const mostGrainMm of [.02, 2, 50]) {
    const laid = laidByLaw({ hostKg: SUN_KG, kelvinAt: au => middleK(1, au), dustKg: 1e26, gasKg: 1e28, mostGrainMm, scaleAu: 40, bendAu: 40, taper: 1, alpha: 1e-3, years: 1e6 });
    // source: Lynden-Bell & Pringle 1974, a column of S (r / R)^-1 exp(-r / R) weighs 2 pi S R^2
    const fineKg = 2 * Math.PI * (40 * AU) ** 2 * 10 * (laid.sig_s + laid.sig_m);
    expect((fineKg + laid.sand * SUN_KG) / 1e26).toBeCloseTo(1, 2);
  }
});
