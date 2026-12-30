import { expect, it } from 'vitest';
import { octDecode, octWrap } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/octa';
import { rnd } from '../../../../../../src/makers/cosmos/galaxy/physics/planetary/shape';
import { f32ToF16Bits } from '../../../../../../src/makers/cosmos/galaxy/types';
import { packShell, walkShell, type ShellMap } from '../../../../../../src/kinds/cosmos/remnant/reference';
import type { SheetMap } from '../../../../../../src/engine/render/volume/nebulae/contract';
import { marchSheet } from '../../../../../../src/engine/render/volume/nebulae/sheet';
import { lightRow, lightWords, shapeRow, shapeWords } from '../../../../../../src/engine/render/volume/nebulae/sheet-job';
import { shellsLeftBy } from '../../../../../../src/makers/cosmos/galaxy/physics/remnant/left';
import { runGpuPicture } from '../../picture/wgsl-run';
import { traceReference } from '../../../../../../src/engine/render/picture/reference';
import { giver, sceneOf, whole } from './scene';

const N = 128, SLOPE = .05;
const waves = Array.from({ length: 24 }, (_, i) => ({ d: octDecode((i * .618) % 1, (i * .755) % 1), k: 1.5 * 1.1 ** i, p: 2.4 * i }));
const folded = (d: readonly number[], share: (k: number) => number, s: number) => waves.reduce((sum, w) => sum + share(w.k) * Math.sin(w.k * (d[0]! * w.d[0] + d[1]! * w.d[1] + d[2]! * w.d[2]) + s * w.p), 0);
const shell = packShell(N, d => ({ r: 1 + folded(d, k => .06 / k, 1), ha: Math.max(0, folded(d, k => k ** -.5, 3) + .3), o3: Math.max(0, folded(d, k => k ** -.5, 5) + .2) }), SLOPE);

function packed({ levels, min, max }: ShellMap): SheetMap {
  const halves = new Uint16Array(2 * (shapeWords(N) + lightWords(N))), light = 2 * shapeWords(N);
  let down = 0;
  for (const [l, { n, data }] of levels.entries()) {
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) {
      const [a, b] = octWrap(i, j, n), from = 4 * (a + n * b), x = (l ? N + 2 : 0) + i + 1, y = down + j + 1;
      halves[4 * (x + shapeRow(N) * y)] = f32ToF16Bits(data[from]!);
      [2, 3, 1, 1].forEach((channel, c) => { halves[light + 4 * (x + lightRow(N) * y) + c] = f32ToF16Bits(data[from + channel]!); });
    }
    if (l) down += n + 2;
  }
  return { form: 1, texels: new Uint32Array(halves.buffer), n: N, shapeN: N, least: min, most: max, behind: .002, strands: 0 };
}
const map = packed(shell), [first] = shellsLeftBy({ seed: 1, form: 'supernova-remnant', massMsun: 15, ageKyr: 30, densityHCm3: 1, oxygenOh12: 8.69, zPc: 20 });
const nebula = giver(map, { sheet: { shell: { ...first!, slope: SLOPE }, around: () => Promise.reject(new Error('not asked for')) } });

it('gives each line of sight through a folded shell the light that the old march gave it', () => {
  const far = 1e4, across = 40, off: number[] = [];
  let before = 0, now = 0;
  for (let i = 0; i < 400; i++) {
    const x = 2.3 * (rnd(3, 2 * i) - .5), y = 2.3 * (rnd(3, 2 * i + 1) - .5);
    const old = walkShell(shell, 1, [x, y, -far], [0, 0, 1], 1 / across).reduce((sum, side) => sum + side.ha, 0);
    const lit = marchSheet(nebula, [x, y, -far], [0, 0, 1], far * across), long = lit ? (lit.toM - lit.fromM) / lit.emission.length : 0;
    const made = lit?.emission.reduce((sum, e) => sum + e[1]! * long, 0) ?? 0;
    before += old; now += made; off.push(Math.abs(old - made));
  }
  const mean = before / off.length, middle = off.sort((a, b) => a - b)[off.length >> 1]!;
  console.info('sheet, old against new: whole', now / before, 'middle ray', middle / mean, 'largest', off.at(-1)! / mean);
  expect(now / before).toBeCloseTo(1, 1.7);
  expect(middle / mean).toBeLessThan(.02);
});

it('draws the same shell on the chip and on the processor', () => {
  const scene = sceneOf(nebula, 8, 9), chip = runGpuPicture(scene).radianceWm2Sr, hand = traceReference(scene).radianceWm2Sr, most = Math.max(...hand);
  expect(most).toBeGreaterThan(0);
  expect(whole(chip) / whole(hand)).toBeCloseTo(1, 1.7);
  chip.forEach((x, i) => expect(Math.abs(x - hand[i]!) / most).toBeLessThan(.01));
}, 60000);
