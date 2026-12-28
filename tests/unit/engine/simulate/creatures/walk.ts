import type { MotionWay } from '../../../../../src/makers/shared/motion/way';
import type { CompiledBody } from '../../../../../src/makers/shared/motion/record';
import type { Moment } from '../../../../../src/universe/time/clock';
import { poseBodyAt } from '../../../../../src/engine/simulate/motion/pose';

const goingOn = (speedMps: number): MotionWay => ({ kind: 'pieces', originMoment: 0n, waypoints: [{ atS: 0, posM: [0, 0] }, { atS: 20, posM: [20 * speedMps, 0] }] });
export const posed = (body: CompiledBody, at: Moment, speedMps = 1, gravityMps2 = 9.81) => poseBodyAt(body, goingOn(speedMps), { gravityMps2 }, at);
