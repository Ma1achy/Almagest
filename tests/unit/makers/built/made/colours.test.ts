import { expect, it } from 'vitest';
import { radiance } from '../../../../../src/core/physics/light/planck';
import { rec709Luma } from '../../../../../src/core/physics/light/srgb.twin';
import { CONE_PARTS, coneSamples } from '../../../../../src/core/physics/light/filters/cones';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { lookMatrix, SUNLIGHT } from '../../../../../src/engine/render/camera/graph/white';
import { colour } from '../../../../../src/makers/built/made/things';

const eye: Bands = { channels: [0, 1, 2].map(c => coneSamples(c, CONE_PARTS)) as unknown as Bands['channels'], z: 0 };
const sun = eye.channels.map(channel => channel.reduce((sum, [um, w]) => sum + w * radiance(SUNLIGHT, um), 0) / channel.reduce((sum, [, w]) => sum + w, 0));
const onScreen = (cones: readonly number[]) => lookMatrix(SUNLIGHT).map(row => row.reduce((sum, v, c) => sum + v * cones[c]! * sun[c]!, 0));
const card = onScreen([1, 1, 1]);
const seen = (sent: readonly number[]) => onScreen(colour(eye, sent)).map((v, i) => v / card[i]!);

it('shows a white that is dark only to ultraviolet as white', () => {
  // source: titanium white of the maker's records, even over the light that is seen
  const [r, g, b] = seen([0.08, 0.78, 0.8, 0.8, 0.8, 0.7, 0.6, 0.1]);
  expect(b! / g!).toBeGreaterThan(0.94);
  expect(r! / g!).toBeCloseTo(1, 1);
  expect(rec709Luma([r!, g!, b!])).toBeCloseTo(0.8, 1);
});
