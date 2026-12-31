import { expect, it } from 'vitest';
import { octDecode, octWrap } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/octa';
import { rnd } from '../../../../../../src/makers/cosmos/galaxy/physics/planetary/shape';
import { f32ToF16Bits } from '../../../../../../src/makers/cosmos/galaxy/types';
import { packShell, walkShell, type ShellMap } from '../../../../../../src/kinds/cosmos/remnant/reference';
import type { MadeMap } from '../../../../../../src/engine/render/volume/nebulae/maps.gpu';
import type { SheetShape } from '../../../../../../src/engine/render/volume/nebulae/contract';
import { lightRow, lightWords, shapeRow, shapeWords } from '../../../../../../src/engine/render/volume/nebulae/sheet-job';
import { shellsLeftBy } from '../../../../../../src/makers/cosmos/galaxy/physics/remnant/left';
import { able } from '../../../../helpers/native';
import { drawn, walkRays, wholeLight } from './run';

const N = 128, SLOPE = .05;
const waves = Array.from({ length: 24 }, (_, i) => ({ d: octDecode((i * .618) % 1, (i * .755) % 1), k: 1.5 * 1.1 ** i, p: 2.4 * i }));
const folded = (d: readonly number[], share: (k: number) => number, s: number) => waves.reduce((sum, w) => sum + share(w.k) * Math.sin(w.k * (d[0]! * w.d[0] + d[1]! * w.d[1] + d[2]! * w.d[2]) + s * w.p), 0);
const shell = packShell(N, d => ({ r: 1 + folded(d, k => .06 / k, 1), ha: Math.max(0, folded(d, k => k ** -.5, 3) + .3), o3: Math.max(0, folded(d, k => k ** -.5, 5) + .2) }), SLOPE);

function packed({ levels, min, max }: ShellMap): MadeMap {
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
  const shape: SheetShape = { form: 1, n: N, shapeN: N, least: min, most: max, behind: .002, strands: 0 };
  return { shape, block: { key: 'sheet', revision: 0, data: new Float32Array(halves.buffer) } };
}
const sheet = packed(shell), [first] = shellsLeftBy({ seed: 1, form: 'supernova-remnant', massMsun: 15, ageKyr: 30, densityHCm3: 1, oxygenOh12: 8.69, zPc: 20 });
const nebula = drawn(sheet.shape, { sheet: { shell: { ...first!, slope: SLOPE } } }), texels = new Uint32Array(sheet.block.data.buffer as ArrayBuffer);

it.runIf(able)('gives each line of sight through a folded shell the light that the old march gave it', () => {
  const far = 1e3, across = 40, off: number[] = [], at = Array.from({ length: 400 }, (_, i) => [2.3 * (rnd(3, 2 * i) - .5), 2.3 * (rnd(3, 2 * i + 1) - .5)] as const);
  const was = at.map(([x, y]) => walkShell(shell, 1, [x, y, -far], [0, 0, 1], 1 / across).reduce((sum, side) => sum + side.ha, 0));
  const now = walkRays(nebula, texels, at.map(([x, y]) => ({ eye: [x, y, -far], way: [0, 0, 1] })), 1 / across / far, { sheet }).map(({ light }) => light[1]);
  was.forEach((x, i) => off.push(Math.abs(x - now[i]!)));
  const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0), mean = sum(was) / off.length, middle = off.sort((a, b) => a - b)[off.length >> 1]!;
  expect(sum(now) / sum(was)).toBeCloseTo(1, 1.7);
  expect(middle / mean).toBeLessThan(.02);
}, 60000);

it.runIf(able)('gives off the whole light of a shell, before its map is made and after', () => {
  expect(wholeLight(nebula, texels, 80, 1.6, sheet)[1]).toBeCloseTo(1, 1);
  expect(wholeLight(nebula, texels, 80, 1.6)[1]).toBeCloseTo(1, 1.5);
}, 60000);

it.runIf(able)('fills a pulsar shell with an even glow to its edge, and keeps the whole of it', () => {
  const glow = { ...nebula, groupsW: [0, 0, 0, 0, 0, 1].map(w => [w, w, w]) as never }, far = 1e3;
  expect(wholeLight(glow, texels, 60, 1.6, sheet)[1]).toBeGreaterThan(.75);
  expect(wholeLight(glow, texels, 60, 1.6, sheet)[1]).toBeLessThan(1.25);
  const [middle, half] = [0, .5].map(from => walkRays(glow, texels, Array.from({ length: 24 }, (_, i) => ({ eye: [from * Math.cos(i * Math.PI / 12), from * Math.sin(i * Math.PI / 12), -far] as [number, number, number], way: [0, 0, 1] as [number, number, number] })), 1e-5, { sheet }).reduce((sum, { light }) => sum + light[1], 0));
  expect(half! / middle!).toBeGreaterThan(.5);
});
