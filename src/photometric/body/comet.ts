/**
 * Comets as scenes. `comet-head`: the old picture of cloud/planet-air (draw.py, 'comet'; air.py, comet): a round nucleus 4 km wide, 1.25 AU from its star, from 26 km over its night side, with dust
 * .11 deep that thins with the square of the way (thrown.wgsl, coma_along) and the nucleus' shadow in it. Its nucleus had a grain of a stand-in ground, which is left out: here it is the bare ball.
 */
import { PC_PER_KM, childFrame } from '../../core/frames';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION, galacticDirection } from '../milky-way';
import { sceneFrame } from '../scene/frames';
import { AU_M, SUN_RADIUS_M, type BodyScene } from './scene';
import type { V3 } from './light';

/** The old dust: .11 deep straight up from the ground to where it ends, 120 km up; and light sent back by the nucleus, by wavelength in um. */
export const OLD_DUST = { dust: .11 / (1 - 1 / 61), reach: 61 },  NUCLEUS = [[.4, .04], [.55, .05], [.7, .065], [2.2, .08], [5, .04]] as const;
export function cometHead(): BodyScene {
  const dir = galacticDirection(60, 25), k = 3.7 / (1e3 * MILKY_WAY_KPC_PER_UNIT), radiusM = 2000, at: V3 = [1.25 * AU_M, 0, 0], deg = Math.PI / 180;
  // The eye's upright, and the level way toward the star, which stands 25 degrees under the horizon; it looks 86 degrees down, that way.
  const mix = (a: number, p: V3, b: number, q: V3) => p.map((x, i) => a * x + b * q[i]!) as V3, sun: V3 = [-1, 0, 0], up = mix(Math.sin(-25 * deg), sun, Math.cos(25 * deg), [0, 1, 0]), level = mix(1 / Math.cos(25 * deg), sun, Math.tan(25 * deg), up), look = mix(Math.cos(86 * deg), level, -Math.sin(86 * deg), up);
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: 'comet-head', kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M });
  return { frame, detailed: 1, time: 0n, look: { eye: mix(1, at, radiusM + 26e3, up), fwd: look, up: mix(Math.sin(86 * deg), level, Math.cos(86 * deg), up), fov: 2 * Math.atan(900 / 1600 * Math.tan(30 * deg)) / deg }, spheres: [
    { id: 'sun a', position: [0, 0, 0], radiusM: SUN_RADIUS_M, temperatureK: 5772 },
    { id: 'world', position: at, radiusM, temperatureK: 0, albedo: .05, reflects: NUCLEUS, gravity: 6e-4, thrown: OLD_DUST },
  ] };
}
