import { failed, succeeded, type Result } from '../../../core/result';
import type { MotionFrame } from '../../../makers/shared/motion/gives';
import type { AnswerFault, PlaceAsked, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';
import { poseBodyOn, type MotionPose } from './pose';

type AddressedPose = MotionPose & { readonly frame: MotionFrame };
type PoseFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function addressedPose(asked: PlaceAsked, args: readonly string[], take: Take): Promise<Result<AddressedPose, PoseFault>> {
  const [action, id, ...rest] = args;
  if (!asked.address || !id) return failed({ kind: 'usage', say: 'Give a world address and an individual or species ID.' });
  const motion = await atPlace(take, 'motion', asked);
  if (!motion.ok) return motion;
  const tell = (motionPose: Awaited<ReturnType<typeof motion.value.posed>>): Result<AddressedPose, PoseFault> => {
    if (!motionPose.ok) return motionPose;
    const { body, way, environment, wind, heightAt, frame } = motionPose.value;
    const posed = poseBodyOn(body, way, environment, asked.moment, heightAt, { wind });
    return posed.ok ? succeeded({ ...posed.value, frame }) : posed;
  };
  if (action === 'individual') return tell(await motion.value.posed(id));
  const [individual, ageShare, east, north, up, cellM] = rest.map(Number);
  if (rest.length !== 6 || !Number.isSafeInteger(individual) || !Number.isFinite(ageShare) || !Number.isFinite(cellM) ||
      !Number.isFinite(east! + north! + up!) || Math.abs(Math.hypot(east!, north!, up!) - 1) > 1e-6) {
    return failed({ kind: 'usage', say: 'Give a whole individual number, age share, unit direction and cell size in metres.' });
  }
  return tell(await motion.value.at({ species: id, individual: individual!, ageShare: ageShare!,
    spot: { direction: [east!, north!, up!], cellM: cellM! } }, { kind: 'still', atM: [0, 0], yawRad: 0 }));
}
