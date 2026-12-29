/** Named places of star life. They open always; out in the universe it is met only where the setting for imagined life is above 0. Astrophage and the Petrova line come from Andy Weir's novel Project Hail Mary. */
import { PC_PER_KM, childFrame } from '../core/frames';
import { galacticDirection, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../photometric/milky-way';
import { sceneFrame } from '../photometric/scene/frames';
import type { V3 } from '../photometric/body/light';
import type { BodyScene } from '../photometric/body/scene';
import { AU } from './old/cell';
import { KEPT_STAR, onOrbit, solAt } from './life';

/** The first pass's flight from a star to its carbon world (star-life/clips.py `fly`), 288 frames: where frame 148 stood, which the owner's picture of the line shows. Radii of the star, the study's axes. */
const EYE: V3 = [61.9159040913125, -28.13133688816295, 13.818132819102985], AHEAD: V3 = [0.7906298116958347, -0.5930582394657178, -0.15227089498532778], UP: V3 = [0.1218103646101899, -0.09137100488210313, 0.9883387954241034];
/** The camera there, at the size of the old film. */
export const APPROVED = { rows: [[-0.6000556106989933, -0.7999582889555293, 0] as V3, UP, AHEAD] as [V3, V3, V3], focal: 640 / Math.tan(22 * Math.PI / 180), width: 1280, height: 720 };
/** 44 degrees across a picture of 16 to 9. */
const FOV = 2 * Math.atan(Math.tan(22 * Math.PI / 180) * 9 / 16) * 180 / Math.PI;
const mirrored = (v: V3, k = 1): V3 => [v[0] * k, -v[1] * k, v[2] * k];
export const PETROVA_LINE = 'petrova-line';
export function petrovaLine(): BodyScene {
  const dir = galacticDirection(40, 12), k = 3.2 / (1e3 * MILKY_WAY_KPC_PER_UNIT), R = KEPT_STAR.radiusM, record = solAt('bloom', .36);
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: PETROVA_LINE, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU });
  return onOrbit({ frame, detailed: 1, time: 0n, look: { eye: mirrored(EYE, R), fwd: mirrored(AHEAD), up: mirrored(UP), fov: FOV },
    life: { star: 'star', world: 'world', cover: record.cover, arc: record.arc, seed: 1, strands: 1500, orbit: { angle: -.55, au: .7233, days: 224.7 }, field: 'kept', from: 0n },
    spheres: [{ id: 'star', position: [0, 0, 0], radiusM: R, temperatureK: KEPT_STAR.kelvin }, { id: 'world', position: [0, 0, 0], radiusM: 6.052e6, temperatureK: 0, albedo: .76, spin: { pole: [0, 0, 1], periodS: 4.4 * 86400 } }] });
}
