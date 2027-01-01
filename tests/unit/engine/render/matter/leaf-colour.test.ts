import { expect, it } from 'vitest';
import paints from '../../../../../src/core/physics/light/colour/paints.json';
import { interpolateAt, mean3 } from '../../../../../src/core/physics/light/emission/bands';
import { radiance } from '../../../../../src/core/physics/light/planck';
import { LEAF_M, back, through } from '../../../../../src/core/physics/matter/substances/leaves';
import { SUBSTANCES, substance } from '../../../../../src/core/physics/matter/substances/index';
import { makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';
import { installLook } from '../../../../../src/engine/render/camera/graph/ideal';
import { lookMatrix } from '../../../../../src/engine/render/camera/graph/white';
import { observedBands } from '../../../../../src/engine/render/debug-picture/light/bands';
import { substanceFloats } from '../../../../../src/engine/render/matter/table';

const obs = makeDefaultObs();
installLook(obs, 'signature');
const bands = observedBands(obs), rows = lookMatrix(5772), sun = bands.channels.map(c => c.reduce((sum, [um, weight]) => sum + weight * radiance(5772, um, 0), 0));
const seen = (light: readonly number[]) => rows.map(row => row.reduce((sum, k, c) => sum + k * light[c]! * sun[c]!, 0) / row.reduce((sum, k, c) => sum + k * sun[c]!, 0));
const drawn = (id: string) => {
  const floats = substanceFloats(SUBSTANCES[substance(id)]!, bands), S = floats[11]! * LEAF_M;
  return [back, through].map(law => seen([0, 1, 2].map(c => law(S, floats[8 + c]! * LEAF_M))));
};

it('shows a leaf green, and green light through it, in the bands of the page', () => {
  for (const id of ['oak leaf', 'fern leaf', 'tree mahogany leaf', 'tree kapok leaf', 'tree birch leaf', 'plant grass', 'plant fern']) {
    const s = SUBSTANCES[substance(id)]!, exact = [back, through].map(law => seen(mean3(bands, um => law(s.scatterPerM! * LEAF_M, interpolateAt(s.um, s.lossPerM!, um) * LEAF_M))));
    for (const [side, [red, green, blue]] of drawn(id).entries()) {
      expect(green, id).toBeGreaterThan(1.25 * red!);
      expect(green, id).toBeGreaterThan(3 * blue!);
      for (const [c, light] of [red!, green!, blue!].entries()) expect(Math.abs(light - exact[side]![c]!), id).toBeLessThan(0.03);
    }
  }
});

it('gives the colours of plants back', () => {
  const thin = (paints.substances as { id: string; refl: number[]; tran?: number[] }[]).filter(({ tran }) => tran);
  const off = thin.map(({ id, refl }) => Math.hypot(...drawn(id)[0]!.map((x, i) => x - refl[i]!)) / Math.sqrt(3));
  expect(off.reduce((a, b) => a + b, 0) / off.length).toBeLessThan(0.01);
  const [red, green] = drawn('plant petalheliconia')[0]!;
  expect(green! / red!).toBeLessThan(0.15);
});
