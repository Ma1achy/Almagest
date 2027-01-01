import { expect, it } from 'vitest';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { linesSeen } from '../../../../../src/core/physics/light/emission/seen-lines';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import { youngDisc } from '../../../../../src/engine/simulate/worlds/scene';
import { caseBPerPhoton } from '../../../../../src/core/physics/light/gas/recombination';
import { boiledPart } from '../../../../../src/kinds/cosmos/birth-disc/boiled/part';
import { frontReachAu, frontRows } from '../../../../../src/kinds/cosmos/birth-disc/boiled/rows';
import { birthHost, type DiscSpace } from '../../../../../src/kinds/cosmos/birth-disc/volume/part';
import type { Birth } from '../../../../../src/makers/cosmos/discs/planet-forming-disc';
import { AU } from '../../../../../src/universe/systems/record';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';
import { drawSplit } from '../../../engine/render/picture/split';

const bands: Bands = { channels: [[[.65628, 1]], [[.50068, 1]], [[1.3, 1]]], z: 0 }, W = 48;
const disc = youngDisc('boiled') as Birth, front = disc.front!;

/** The front as seen with the hot star behind the eye, or from its side. */
function seen(way: readonly number[]): { at: (x: number, y: number) => number[]; perNmgy: readonly number[] } {
  const channels = valueOf(channelsOf(bands)), flat = new FlatScene(), space = flat.spaces[flat.space(childFrame(universeFrame(), { id: 'front', kind: 'system', unitPc: PC_PER_KM / 1000 }))]! as DiscSpace, wideAu = 2.4 * front.frontAu, awayAu = 4e4;
  space.boiledFronts = [{ address: 'front', centre: [0, 0, 0], halfUnits: frontReachAu(front) * AU, rows: { key: 'rows', revision: 1, ...frontRows(disc, front, [1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0], bands) } }];
  const scene = new LightScene({ width: W, height: W, focalPx: W * awayAu / wideAu }, bands, channels);
  valueOf(birthHost().giveLight!({ scene: flat } as never, scene, channels));
  const row = Float32Array.from(defaultViewRows(scene.view)), back = way, right = [0, 1, 0], down = [back[1]! * right[2]! - back[2]! * right[1]!, back[2]! * right[0]! - back[0]! * right[2]!, back[0]! * right[1]! - back[1]! * right[0]!], eye = back.map(x => x * awayAu * AU) as [number, number, number];
  row.set(eye); row.set(right, 8); row.set(down.map(x => -x), 12); row.set(back, 16);
  const out = drawSplit(scene, { rows: { floats: row, count: 1, stride: 24 }, eye: () => eye } as never, { deep: [], body: [boiledPart], runs: 4 });
  return { at: (x, y) => [...out.slice(12 * (y * W + x), 12 * (y * W + x) + 3)], perNmgy: channels.wm2PerNmgy };
}

it.runIf(able)('shines where a disc is boiled off by as much as the photons of the hot star can give', () => {
  const face = seen(front.toHotStar), near: number[] = [], [told] = linesSeen(bands, [[.65628, 1]], front.photonsM2S * caseBPerPhoton('Ha') * 1e-7 / (4 * Math.PI));
  for (let y = 20; y < 28; y++) for (let x = 20; x < 28; x++) near.push(face.at(x, y)[0]! / face.perNmgy[0]!);
  const mean = near.reduce((a, b) => a + b, 0) / near.length;
  expect(mean / told).toBeGreaterThan(.6);
  expect(mean / told).toBeLessThan(2);
  const corner = face.at(1, 1)[0]! / face.perNmgy[0]!;
  expect(corner).toBeLessThan(.2 * mean);
});
