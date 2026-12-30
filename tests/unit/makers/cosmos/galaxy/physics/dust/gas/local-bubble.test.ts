import { expect, it } from 'vitest';
import { findScenario } from '../../../../../../../../src/makers/cosmos/galaxy/presets/index';
import { buildGalaxyStructureContext } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { emitGasFieldDust } from '../../../../../../../../src/makers/cosmos/galaxy/subsystems/dust/gas';
import { localBubble, localDust } from '../../../../../../../../src/makers/cosmos/galaxy/physics/gas/structure/layers';
import { galacticDirection, SUN_POSITION } from '../../../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';

// The Sun sits in the Local Bubble (Zucker+2022 arXiv:2201.05124: radius
// 165 pc; open to the north, O'Neill+2024 arXiv:2403.04961). SFD give
// E(B-V) 0.015-0.018 at the Galactic poles, A_V ~0.05 (research T10).
it('keeps the uneven arm field when the local cavity is enabled', () => {
  const params = { ...findScenario('milky_way')!.params, uneven: 1 };
  const withoutCavity = buildGalaxyStructureContext({ ...params, localBubble: 0 }, false);
  const withCavity = buildGalaxyStructureContext(params);
  expect(withCavity.arms).toEqual(withoutCavity.arms);
  expect(withCavity.uneven).toBeDefined();
});

it('carves the Local Bubble out of the Milky Way dust packets and density', () => {
  const params = findScenario('milky_way')!.params;
  const ctx = buildGalaxyStructureContext(params), gas = ctx.gas!, k = gas.kpcPerUnit;
  const sun = SUN_POSITION;
  expect(localDust(ctx, sun[0], sun[1], sun[2])).toBe(0);
  const bubble = localBubble(ctx, k);
  for (const pc of [-350, -165, -30, 0, 140, 165, 200, 400]) {
    const x = sun[0] + pc / (1000 * k);
    expect(localDust(ctx, x, sun[1], sun[2], bubble)).toBe(gas.dustRho(x, sun[1], sun[2]));
  }
  const { cloudRows } = emitGasFieldDust(gas, 4600, 1);
  const column = (l: number, b: number) => {
    const d = galacticDirection(l, b), step = .002 / k;
    let tau = 0;
    for (const s of cloudRows) {
      const [x, y, z, w] = s.orientation as [number, number, number, number];
      const m = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
      const rel = [sun[0] - s.x, sun[1] - s.y, sun[2] - s.z];
      if (Math.hypot(...rel) > 3 / k) continue;
      const peak = s.tau / (Math.sqrt(2 * Math.PI) * s.sz);
      for (let t = 0; t < 3 / k; t += step) {
        const p = rel.map((v, i) => v + t * d[i]!);
        const u = [0, 1, 2].map(j => (p[0]! * m[0]![j]! + p[1]! * m[1]![j]! + p[2]! * m[2]![j]!) / [s.sx, s.sy, s.sz][j]!);
        tau += peak * Math.exp(-.5 * (u[0]! ** 2 + u[1]! ** 2 + u[2]! ** 2)) * step;
      }
    }
    return 1.086 * tau;
  };
  const north = column(0, 90), south = column(0, -90);
  console.log({ north, south });
  expect(north).toBeLessThan(.06);
  expect(south).toBeLessThan(.06);
});
