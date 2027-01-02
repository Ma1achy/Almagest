import { expect, it } from 'vitest';
import { solarLuminosityW, stefanWm2K4 } from '../../../../../src/core/physics/constants';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { radiance } from '../../../../../src/core/physics/light/planck';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import { youngDisc } from '../../../../../src/engine/simulate/worlds/scene';
import { birthHost, birthPart, type DiscSpace } from '../../../../../src/kinds/cosmos/birth-disc/volume/part';
import { discRows } from '../../../../../src/kinds/cosmos/birth-disc/volume/rows';
import { gasShareOf, type Birth } from '../../../../../src/makers/cosmos/discs/planet-forming-disc';
import { RIM_K, rimOf } from '../../../../../src/universe/births/grains';
import { AU, SUN_KG } from '../../../../../src/universe/systems/record';
import { drawSplit } from '../../../engine/render/picture/split';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

// source: planck.ts radiance is by frequency, and a frequency's share of a step in the logarithm of the wavelength goes as 1 / um
const nearInfraredShare = (kelvin: number) => {
  const sum = (from: number, to: number) => Array.from({ length: 2000 }, (_, i) => { const um = from * (to / from) ** ((i + .5) / 2000); return radiance(kelvin, um) / um; }).reduce((a, x) => a + x, 0) * Math.log(to / from) / 2000;
  return sum(1.2, 4.6) / sum(.1, 1000);
};

it('gives HD 163296 the near infrared that is measured of it, from where its grains would melt', () => {
  // source: arXiv:1812.04040 (Andrews et al. 2018, table 1), 17 suns of light and 2.04 suns of mass; arXiv:1703.01512 (Garufi et al. 2017, table A.1), 13.8 parts in a hundred of the star's light from 1.2 to 4.6 um
  const { au, share } = rimOf({ light: 17, hostKg: 2.04 * SUN_KG, gasKg: gasShareOf('main') * 2.04 * SUN_KG, bendAu: 90 }), seen = share * nearInfraredShare(RIM_K);
  console.log('HD 163296: rim at', au.toFixed(3), 'au, all', share.toFixed(3), 'near infrared', seen.toFixed(3), 'measured .138');
  expect(seen / .138).toBeGreaterThan(.7);
  expect(seen / .138).toBeLessThan(1.3);
});

const UM = 2.2, bands: Bands = { channels: [[[UM, 1]], [[UM, 1]], [[UM, 1]]], z: 0 }, W = 64, AWAY_AU = 20000;
const disc: Birth = { ...youngDisc('snow') as Birth, winds: undefined };
/** What the rim alone sends into a steradian, where nothing else is there; radiance times square au. */
function rimLight(lean: number, wideAu: number): number {
  const channels = valueOf(channelsOf(bands)), shape: [number, number, number] = [2, 2, 2], data = new Float32Array(16), flat = new FlatScene();
  const space = flat.spaces[flat.space(childFrame(universeFrame(), { id: 'rim', kind: 'system', unitPc: PC_PER_KM / 1000 }))]! as DiscSpace, grid = { shape, sand: false, data, block: { key: 'dust', revision: 1, data } };
  flat.volumes.hold(grid.block);
  space.birthDiscs = [{ address: 'disc', centre: [0, 0, 0], halfUnits: disc.rmax * AU, rows: { key: 'rows', revision: 1, ...discRows({ birth: disc, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], centre: [0, 0, 0], bands, grid }) } }];
  const scene = new LightScene({ width: W, height: W, focalPx: W * AWAY_AU / wideAu }, bands, channels);
  valueOf(birthHost().giveLight!({ scene: flat } as never, scene, channels));
  const row = Float32Array.from(defaultViewRows(scene.view)), s = Math.sin(lean), c = Math.cos(lean), eye = [s * AWAY_AU * AU, 0, c * AWAY_AU * AU] as [number, number, number];
  row.set(eye); row.set([0, 1, 0], 8); row.set([c, 0, -s], 12); row.set([s, 0, c], 16);
  const out = drawSplit(scene, { rows: { floats: row, count: 1, stride: 24 }, eye: () => eye } as never, { deep: [], body: [birthPart], runs: 1 });
  let sum = 0;
  for (let p = 0; p < W * W; p++) sum += out[12 * p]!;
  return sum * (wideAu / W) ** 2 / channels.wm2PerNmgy[0];
}

it.runIf(able)('shows all the light of the rim, whether it is less than a pixel or fills the picture, and from every side', () => {
  const { au, share } = disc.rim!, faceAu2 = share * disc.lum * solarLuminosityW / (stefanWm2K4 * RIM_K ** 4) / AU ** 2, told = radiance(RIM_K, UM) * faceAu2 / 4;
  for (const lean of [0, 1.2]) for (const wideAu of [4 * au, 20 * au, 100 * au, 3000 * au]) {
    const seen = rimLight(lean, wideAu) / told;
    console.log('lean', lean, 'wide', (wideAu / au).toFixed(0), 'rims: seen over told', seen.toFixed(3));
    expect(seen).toBeCloseTo(1, 1);
  }
});
