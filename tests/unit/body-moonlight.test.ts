import { expect, it } from 'vitest';
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/makers/galaxy/milky-way';
import { ballPhase } from '../../src/engine/body/moonlight';
import { bodyFrame } from '../../src/engine/body/frame';
import { lightAtPoint } from '../../src/engine/body/light-at-point';
import type { Bands } from '../../src/core/bands';
import { livingScene } from '../../src/kinds/planet/living/example';
import { systemFrames, type BodyScene } from '../../src/engine/body/scene';
import type { V3 } from '../../src/core/sunlight';
import { flightFrames } from '../../src/universe/scene-frames';
import { place, sphere, unit } from '../body/poses';

const bands: Bands = { channels: [0.63, 0.53, 0.45].map(x => [[x, 1]]), z: 0 }, rad = Math.PI / 180;
/** The wet world with its moon at Earth's distance, `turn` degrees from full; the eye stands with the sun `sun` degrees under the ground, on the moon's side. */
function night(sun: number, turn = 0, upKm = 0.002) {
  const s: BodyScene = livingScene('wet'), w = sphere(s, 'world'), m = sphere(s, 'moon'), at = w.position, a = turn * rad, D = 3.844e8;
  m.position = [at[0] + D * Math.cos(a), at[1] + D * Math.sin(a), at[2] + 4e7];
  const b = (90 + sun) * rad, up: V3 = [-Math.cos(b), Math.sin(b) * (Math.sin(a) < 0 ? -1 : 1), 0], R = w.radiusM + upKm * 1e3 + 9e3, eye = at.map((x, i) => x + up[i]! * R) as V3;
  const cam = Object.assign(defaultCamera(800, 500), place(s, K, eye, unit([-up[1], up[0], 0]), [0, 0, 1], 50)) as CameraState, f = bodyFrame(s, cam, flightFrames(K, systemFrames(s)), bands);
  return { s, f, up: f.view(up), names: f.sourceRow.map(r => f.order[r]!.id), row: f.order.findIndex(x => x.id === 'world') };
}
const green = (n: ReturnType<typeof night>, id: string) => lightAtPoint(n.f, n.row, n.up, n.names.indexOf(id)).light[1]!;

it('a full moon gives the ground some 400,000th of the light of the sun, a half moon a third of that by the law of a dull ball', () => {
  const full = night(40), noon = full.f.sources[8 * full.names.indexOf('sun a') + 1]!, m = 8 * full.names.indexOf('moon'), D = Math.hypot(3.844e8, 4e7) / 1.495978707e11, share = full.f.sources[m + 1]! / D ** 2 / noon;
  // Our moon sends back 0.12 by Lambert's law, two thirds of it straight back; the Moon's own soil sends back more at full.
  expect(1 / share).toBeGreaterThan(3e5); expect(1 / share).toBeLessThan(8e5);
  const half = night(20, 90); expect(half.names).toContain('moon'); expect(half.f.sources[8 * half.names.indexOf('moon') + 1]! / full.f.sources[m + 1]!).toBeCloseTo(1 / Math.PI, 1);
  expect(ballPhase(1)).toBeCloseTo(2 / 3, 9); expect(ballPhase(-1)).toBeCloseTo(0, 9);
});
it('leads the suns by night, follows them at dusk, and is no light by day, from space or below the ground', () => {
  expect(night(40).names).toEqual(['moon', 'sun a']); expect(green(night(40), 'moon')).toBeGreaterThan(0); expect(green(night(40), 'sun a')).toBe(0);
  expect(night(4).names).toEqual(['sun a', 'moon']); expect(night(-10).names).toEqual(['sun a']);
  expect(night(40, 0, 2000).names).toEqual(['sun a']); expect(night(40, 180).names).toEqual(['sun a']);
});
it('comes on without a step: at both changes it is weak beside the dusk', () => {
  // Light of dusk on level ground, lux: some 400 with the sun a degree down, 0.3 at nine degrees; a full moon overhead gives 0.27 at most.
  const { names } = night(1.05); expect(names).toEqual(['sun a']); expect(night(1.3).names).toEqual(['sun a', 'moon']);
});
it('the ground keeps its heat from the sun alone', () => { const n = night(40); expect(n.names).toContain('moon'); for (const d of n.f.days) expect(d.day.suns.length).toBe(1); });
