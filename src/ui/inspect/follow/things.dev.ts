import { len, scale, sub, type Vector3 } from '../../../core/math/vec';
import { cameraFocalPx } from '../../../engine/render/camera/flight/state';
import { FramesNow } from '../../../engine/render/camera/flight/frames-now';
import { INSTANCE_WORDS } from '../../../engine/render/crowds/types';
import type { SolidScene } from '../../../engine/render/things/scene';
import type { Crossing } from '../../../session/inquiry/follow/told';
import type { BareSession } from '../../../session/index';

// source: OURS, the nearest things under a pixel hide the rest
const MOST = 5;
// source: crowds/pack.ts putInstance
const AT = { radius: 3, low: 4, form: 16, emitter: 18, centre: 24 } as const;

export function thingMet(solids: SolidScene, emitter: number): string | undefined {
  if (!emitter) return;
  for (const { key, placed } of solids.items.values()) {
    const words = new Uint32Array(placed.buffer, placed.byteOffset, placed.length);
    for (let at = AT.emitter; at < words.length; at += INSTANCE_WORDS) if (words[at] === emitter) return key;
  }
  return undefined;
}

export function thingsCrossing(session: BareSession, solids: SolidScene, [x, y]: readonly [number, number], here?: readonly number[]): Crossing[] {
  const { camera } = session, now = new FramesNow(camera, session.flightFrames()), focalPx = cameraFocalPx(camera), found: Crossing[] = [];
  for (const { key, frame, placed } of solids.items.values()) {
    const seen = now.in(frame);
    if (!seen) continue;
    const [right, down, back] = seen.axes as [Vector3, Vector3, Vector3], words = new Uint32Array(placed.buffer, placed.byteOffset, placed.length);
    const way: Vector3 = [0, 1, 2].map(k => right[k]! * (x + .5 - camera.width / 2) / focalPx + down[k]! * (y + .5 - camera.height / 2) / focalPx - back[k]!) as Vector3, long = len(way);
    for (let at = 0; at < placed.length; at += INSTANCE_WORDS) {
      const middle = [0, 1, 2].map(k => placed[at + k]! + placed[at + AT.low + k]! + placed[at + AT.centre + k]! - seen.eye[k]!) as Vector3;
      const along = (middle[0] * way[0] + middle[1] * way[1] + middle[2] * way[2]) / long;
      const offM = len(sub(middle, scale(way, along / long))) * seen.metres;
      if (along <= 0 || offM > placed[at + AT.radius]!) continue;
      const form = solids.forms[words[at + AT.form]!];
      found.push({ key, program: solids.programs[form?.program ?? -1]?.id ?? 'no program', frame, distanceM: along * seen.metres, radiusM: placed[at + AT.radius]!, resident: here?.includes(words[at + AT.form]!), levels: form?.levels.map(({ level }) => level) ?? [] });
    }
  }
  return found.sort((a, b) => a.distanceM - b.distanceM).filter((one, i, all) => all.findIndex(({ key }) => key === one.key) === i).slice(0, MOST);
}
