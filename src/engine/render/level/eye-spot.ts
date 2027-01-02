import { dot, len, unit, type Vector3 } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import { convert, type Frame } from '../../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../../core/result';
import { cameraPlace } from '../camera/flight/state';
import type { BareRequest } from '../frame/choice';
import type { FrameReading } from './world';

export interface EyeSpot {
  readonly frame: Frame;
  readonly direction: [number, number, number];
  readonly distanceM: number;
  readonly cellM: number;
}

export type EyeSpotFault =
  | { readonly kind: 'no-body-address'; readonly message: string }
  | { readonly kind: 'no-ground-frame'; readonly bodyAddress: string; readonly hasUnturnedFrame: boolean; readonly message: string }
  | { readonly kind: 'no-eye-position'; readonly bodyAddress: string; readonly message: string };

export function bodyFrameOf(
  frames: readonly Frame[],
  bodyAddress: string,
): Result<Frame, Extract<EyeSpotFault, { kind: 'no-ground-frame' }>> {
  const bodyId = bodyAddress.split('>').pop();
  const ground = frames.find(frame => frame.kind === 'body' && (
    frame.id === bodyAddress + '/ground'
    || (!!bodyId && (frame.id.endsWith('/' + bodyId + '/ground') || frame.id.endsWith('>' + bodyId + '/ground')))
  ));
  if (ground) return succeeded(ground);
  const hasUnturnedFrame = frames.some(frame => frame.kind === 'body' && (
    frame.id === bodyAddress
    || (!!bodyId && (frame.id.endsWith('>' + bodyId) || frame.id.endsWith('/' + bodyId)))
  ));
  return failed({
    kind: 'no-ground-frame',
    bodyAddress,
    hasUnturnedFrame,
    message: hasUnturnedFrame
      ? `No turned /ground frame for ${bodyAddress}; refusing the unturned body frame`
      : `No /ground frame for ${bodyAddress}`,
  });
}

function hasCameraPosition(camera: BareRequest['camera'] | undefined): boolean {
  if (!camera) return false;
  return camera.mode === 'fly' && Array.isArray(camera.flyPos) || Array.isArray(camera.panGal);
}

export function eyeSpotOnBody(
  request: BareRequest,
  bodyAddress: string | undefined,
  reading?: FrameReading,
  cellM = 1000,
): Result<EyeSpot, EyeSpotFault> {
  if (!bodyAddress) {
    return failed({ kind: 'no-body-address', message: 'No body address at the eye' });
  }
  const frameResult = bodyFrameOf(request.frames?.known ?? [], bodyAddress);
  if (!frameResult.ok) return frameResult;
  const frame = frameResult.value;
  const eyeAt = reading?.eye.at ?? (request.frames?.scene && hasCameraPosition(request.camera)
    ? cameraPlace(request.camera, request.frames)
    : undefined);
  if (!eyeAt) {
    return failed({ kind: 'no-eye-position', bodyAddress, message: `No eye position for ${bodyAddress}` });
  }
  const local = convert(eyeAt, frame);
  const offset: Vector3 = frame.cellSize > 0
    ? [
      local.cell[0] * frame.cellSize + local.offset[0],
      local.cell[1] * frame.cellSize + local.offset[1],
      local.cell[2] * frame.cellSize + local.offset[2],
    ]
    : [...local.offset];
  const lengthUnits = len(offset);
  if (!Number.isFinite(lengthUnits) || !(lengthUnits > 0)) {
    return failed({ kind: 'no-eye-position', bodyAddress, message: `Eye is at the centre of ${bodyAddress}` });
  }
  const direction = unit(offset, lengthUnits) as [number, number, number];
  const distanceM = lengthUnits * frame.unitPc * parsecM;
  return succeeded({ frame, direction, distanceM, cellM });
}

export function sameSpotDirection(
  first: readonly [number, number, number] | undefined,
  second: readonly [number, number, number] | undefined,
): boolean {
  if (!first || !second) return first === second;
  return dot(first, second) > 0.999999;
}

export function quantizedDirectionKey(direction: readonly [number, number, number]): string {
  return direction.map(component => Math.round(component * 1000)).join(',');
}
