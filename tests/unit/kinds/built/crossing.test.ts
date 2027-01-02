import { expect, it } from 'vitest';
import type { Bands } from '../../../../src/core/physics/light/emission/bands';
import { CONE_PARTS, EYE_BANDS, coneSamples } from '../../../../src/core/physics/light/filters/cones';
import { radiance } from '../../../../src/core/physics/light/planck';
import { lookMatrix, SUNLIGHT } from '../../../../src/engine/render/camera/graph/white';
import { crossing } from '../../../../src/kinds/built/ring-world/crossing';
import { SEEN } from '../../../../src/makers/built/made/bright';

const channels = [0, 1, 2].map(c => coneSamples(c, CONE_PARTS)) as unknown as Bands['channels'];
const eye: Bands = { channels, z: 0, filters: EYE_BANDS.map(id => ({ id, windows: [] })) };
const white = [0.61, 0.55, 0.465].map(um => radiance(SUNLIGHT, um));

// source: rust far.rs `Ring`, the light straight up in shares of white, and the haze over its horizon
it.each([[0.607, 0.914, 1.528], [2.0, 1.9, 1.5], [1, 1, 1]])('shows light of %f %f %f in the colours of the original', (...rgb) => {
  const rows = crossing(eye), cones = [0, 1, 2].map(c => rows.reduce((sum, row, k) => sum + row[c]! * rgb[k]! * white[k]!, 0));
  const screen = lookMatrix(SUNLIGHT).map(row => row.reduce((sum, v, c) => sum + v * cones[c]!, 0));
  screen.forEach((x, i) => expect(x / screen[1]!).toBeCloseTo(rgb[i]! / rgb[1]!, 5));
  expect(crossing(SEEN)).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
});
