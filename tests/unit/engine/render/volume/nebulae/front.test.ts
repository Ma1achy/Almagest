import { expect, it } from 'vitest';
import { packFrontMap } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/front-map';
import { frontOf, octDirection, type FrontAsk } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/front-ask';
import { fbm, rnd } from '../../../../../../src/makers/cosmos/galaxy/physics/planetary/shape';
import { marchFront } from '../../../../../../src/engine/render/volume/nebulae/front';
import { makeFront } from '../../../../../../src/engine/render/volume/nebulae/jobs';
import { runGpuPicture } from '../../picture/wgsl-run';
import { traceReference } from '../../../../../../src/engine/render/picture/reference';
import { walkHii } from './old-front';
import { giver, sceneOf, whole } from './scene';

const D = 24, RADII = 24, FAR_PC = 60, LEAST_PC = .05;
const ln = Float32Array.from({ length: D * D * RADII }, (_, i) => {
  const d = octDirection(i % D, Math.floor(i / D) % D, D), r = LEAST_PC * (FAR_PC / LEAST_PC) ** ((Math.floor(i / D ** 2) + .5) / RADII);
  return 4 + 2.2 * fbm(d[0] * 1.5 + r / 30, d[1] * 1.5, d[2] * 1.5, 7, 3) - 1.2 * Math.max(0, d[2]);
});
const ask: FrontAsk = { photonsPerS: 1e50, ageMyr: 1.5, farPc: FAR_PC, leastPc: LEAST_PC, dustToGas: 1, directions: D, radii: RADII, edge: .4, mean: .6, meanLow: .3, ln };
const map = makeFront({ ask, n: 64 }), old = packFrontMap(frontOf(ask, 64)), nebula = giver(map);

it('gives each line of sight through an ionised region the hydrogen light that the old walk gave it', () => {
  const far = 1e4, across = 40, off: number[] = [];
  let before = 0, now = 0;
  for (let i = 0; i < 300; i++) {
    const x = 1.6 * (rnd(5, 2 * i) - .5), y = 1.6 * (rnd(5, 2 * i + 1) - .5), R = old.meanR;
    const was = walkHii({ map: old }, [x * R, y * R, -far * R], [0, 0, 1], 0, Infinity, () => R / across, .35).pieces.reduce((sum, piece) => sum + piece.glow, 0) / old.qH * R * R;
    const lit = marchFront(nebula, [x, y, -far], [0, 0, 1], far * across), long = lit ? (lit.toM - lit.fromM) / lit.emission.length : 0;
    const made = lit?.emission.reduce((sum, e) => sum + e[1]! * long, 0) ?? 0;
    before += was; now += made; off.push(Math.abs(was - made));
  }
  const mean = before / off.length, middle = off.sort((a, b) => a - b)[off.length >> 1]!;
  console.info('front, old against new: whole', now / before, 'middle ray', middle / mean, 'largest', off.at(-1)! / mean);
  expect(now / before).toBeGreaterThan(.85);
  expect(now / before).toBeLessThan(1.15);
  expect(middle / mean).toBeLessThan(.12);
}, 60000);

it('draws the same region on the chip and on the processor', () => {
  const grains = { depthPerColumn: [3e-22, 5e-22, 6e-22] as [number, number, number], albedo: [.6, .6, .6] as [number, number, number], asymmetryG: .5 };
  const scene = sceneOf({ ...nebula, grains }, 8, 9), chip = runGpuPicture(scene), hand = traceReference(scene), most = Math.max(...hand.radianceWm2Sr);
  expect(most).toBeGreaterThan(0);
  expect(Math.min(...hand.transmission)).toBeLessThan(.95);
  expect(whole(chip.radianceWm2Sr) / whole(hand.radianceWm2Sr)).toBeCloseTo(1, 1.5);
  chip.transmission.forEach((x, i) => expect(x).toBeCloseTo(hand.transmission[i]!, 1));
}, 60000);
