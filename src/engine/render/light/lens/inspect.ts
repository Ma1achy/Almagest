import { positionAt, universeFrame, type FramePosition } from '../../../../core/physics/frames/coordinates';
import { failed, type Result } from '../../../../core/result';
import type { AnswerFault, PlaceAsked, Take } from '../../../../universe/address/faces';
import type { LensRay } from '../../../simulate/light/lens/gives';

type LensVerbFault = AnswerFault | { kind: 'usage'; say: string };

export async function lensAsked(
  asked: PlaceAsked, from: FramePosition | undefined, args: readonly string[], flags: Readonly<Record<string, string>>, take: Take,
): Promise<Result<LensRay, LensVerbFault>> {
  const origin = flags['lens-origin']?.split(',');
  const velocity = flags['lens-velocity']?.split(',') ?? ['0', '0', '0'];
  const words = [...args, ...velocity, ...(origin ?? [])];
  if (args.length !== 6 || velocity.length !== 3 || origin && origin.length !== 3 ||
    words.some(word => !word.trim() || !Number.isFinite(Number(word)))) {
    return failed({ kind: 'usage', say: 'Give a direction, reach in metres, angle in radians, mass budget and optional velocity in metres per second.' });
  }
  const [x, y, z, farthestM, wideRad, most, vx, vy, vz, eyeX, eyeY, eyeZ] = words.map(Number);
  const eye = origin ? positionAt(universeFrame(), [eyeX!, eyeY!, eyeZ!]) : from;
  if (!eye) return failed({ kind: 'usage', say: 'Give --lens-origin X,Y,Z in universe parsecs.' });
  const lens = await take('lens');
  if (!lens.ok) return lens;
  const at = await lens.value.of(asked);
  return at.ok ? at.value.trace({ from: eye, direction: [x!, y!, z!], wideRad: wideRad!, farthestM: farthestM! }, most!, [vx!, vy!, vz!]) : at;
}
