import { expect, it } from 'vitest';
import { frontOf, octDirection, type FrontAsk } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/front/ask';
import { paces } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/surroundings';
import { shellsLeftBy, type DeathAsk } from '../../../../../../src/makers/cosmos/galaxy/physics/remnant/left';
import { drawNebula, fbm, nebulaMap, rnd } from '../../../../../../src/makers/cosmos/galaxy/physics/planetary/shape';

const SEEDS = 100;
function likest(shapes: readonly ArrayLike<number>[]): number {
  const even = shapes.map(shape => {
    const mean = Array.from(shape).reduce((a, x) => a + x, 0) / shape.length, off = Array.from(shape, x => x - mean), size = Math.hypot(...off) || 1;
    return off.map(x => x / size);
  });
  let most = -1;
  even.forEach((a, i) => { for (let j = 0; j < i; j++) most = Math.max(most, a.reduce((sum, x, k) => sum + x * even[j]![k]!, 0)); });
  return most;
}

it('draws no two of a hundred planetary nebulae alike', () => {
  const shapes = Array.from({ length: SEEDS }, (_, seed) => { const { light } = nebulaMap(drawNebula(seed), 8, 8); return Array.from({ length: 512 }, (_, i) => Math.log(1e-4 + light[4 * i + 1]!)); });
  const most = likest(shapes);
  console.info('planetary, likest pair', most);
  expect(most).toBeLessThan(.995);
}, 60000);

it('leaves no two of a hundred remnants or bubbles alike', () => {
  for (const [form, massMsun, ageKyr] of [['supernova-remnant', 15, 30], ['wind-bubble', 45, 200]] as const) {
    const shapes: number[][] = [];
    for (let seed = 1; shapes.length < SEEDS; seed++) {
      const death: DeathAsk = { seed, form, massMsun, ageKyr, densityHCm3: 1, oxygenOh12: 8.69, zPc: 20 }, shell = shellsLeftBy(death).at(-1);
      if (shell) shapes.push([...paces(shell.around, shell.radiusPc, 24, shell.stretch, shell.axis).r].map(r => r / shell.radiusPc));
    }
    const most = likest(shapes);
    console.info(form + ', likest pair', most);
    expect(most).toBeLessThan(.995);
  }
}, 60000);

it('opens no two of a hundred ionised regions alike', () => {
  const D = 8, RADII = 12, far = 40, least = .05;
  const shapes = Array.from({ length: SEEDS }, (_, seed) => {
    const ln = Float32Array.from({ length: D * D * RADII }, (_, i) => {
      const d = octDirection(i % D, Math.floor(i / D) % D, D), r = least * (far / least) ** ((Math.floor(i / D ** 2) + .5) / RADII);
      return 4 + 2 * fbm(d[0] * 1.5 + r / 20, d[1] * 1.5, d[2] * 1.5, seed, 3);
    });
    const ask: FrontAsk = { photonsPerS: 1e49 * (1 + 9 * rnd(seed, 1)), ageMyr: .5 + 3 * rnd(seed, 2), farPc: far, leastPc: least, dustToGas: 1, directions: D, radii: RADII, edge: .4, mean: .6, meanLow: .3, ln };
    return frontOf(ask, 8).R;
  });
  const most = likest(shapes);
  console.info('ionised, likest pair', most);
  expect(most).toBeLessThan(.995);
}, 60000);
