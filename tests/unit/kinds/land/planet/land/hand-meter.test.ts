import { describe, expect, it } from 'vitest';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';
import { handMetered } from '../../../../../../src/kinds/land/planet/land/hand-meter';
import { LAND_VIEWS, landScene } from '../../../../../../src/kinds/land/planet/land/views';

const at = (deg: number): Vector3 => [Math.sin(deg * Math.PI / 180), Math.cos(deg * Math.PI / 180), 0];
const UP: Vector3 = [6371e3, 0, 0];
describe('the light meter held at a recorded place', () => {
  // source: cloud/land-kinds whiteCard with its own sky, white over the light above the air
  it.each([[8, 18.46], [15, 13.21], [30, 10.68], [45, 7.26], [90, 5]] as const)('reads the original card with the Sun at %i degrees', (deg, card) => {
    const stops = handMetered('kind-stone-circles', 'earth', UP, at(deg))!;
    expect(2 ** stops / 1.09 / card).toBeGreaterThan(.96);
    expect(2 ** stops / 1.09 / card).toBeLessThan(1.04);
  });
  it('gives no reading at night', () => expect(handMetered('kind-stone-circles', 'earth', UP, at(-1))).toBeUndefined());
  it('opens the slot canyon nine times wider than the sunlit ground above it', () => {
    expect(2 ** (handMetered('kind-slot-canyon', 'earth', UP, at(71))! - handMetered('kind-star-dunes', 'earth', UP, at(71))!)).toBeCloseTo(9, 6);
  });
  it('exposes a recorded place by its own sun, not by the picture', () => {
    const scene = (id: string) => landScene(LAND_VIEWS.find(v => v.id === id)!);
    expect(scene('kind-stone-circles').exposed).toBeCloseTo(Math.log2(1.09 * 13.21), 1);
    expect(scene('land-delta').exposed).toBeCloseTo(Math.log2(7.5), 9);
    for (const { id } of LAND_VIEWS.filter(v => v.id.startsWith('dry-'))) expect(scene(id).exposed, id).toBeUndefined();
    expect(scene('fault-io').exposed).toBeUndefined();
    // source: cloud/land-kinds whiteCard, a Sun 21 degrees high over Europa is read on a card tilted half-way to it
    expect(scene('kind-w-europa-ridges').exposed).toBeCloseTo(Math.log2(1.09 * 1.5 * Math.PI / .5), 2);
  });
});
