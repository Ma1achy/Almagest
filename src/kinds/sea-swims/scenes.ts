import { onSite, type KindScene } from '../../engine/scene';
import type { Copy, Thing } from '../../craft/laid/kind';
import { SEAS, seaScene, type SeaPlace } from '../../alien-seas/seas';
import { swimmersOf } from '../../alien-seas/swimmers';
import { swimItem } from './index';

/** Without their water and without what stands there. */
const view = (sea: SeaPlace): KindScene<Thing, Copy> => { const eyeAt = () => { const { life } = seaScene(sea), a = life.azimuthDeg * Math.PI / 180, p = life.pitchDeg * Math.PI / 180; return { eye: life.eye, to: [life.eye[0] + 10 * Math.cos(a) * Math.cos(p), life.eye[1] + 10 * Math.sin(a) * Math.cos(p), life.eye[2] + 10 * Math.sin(p)] as const, fov: life.fovDeg }; }; return {
  name: `${sea} swimming`, heavy: true, like: [`alien-seas-2-images/${sea}`], sun: { heightDeg: 60, azimuthDeg: 60 }, get items() { return swimmersOf(sea).map((s, n) => swimItem(n, onSite(n, [0, 0, 0], 0).place as never, s, [0, 0, 0])); },
  get eye() { return eyeAt().eye; }, get to() { return eyeAt().to; }, get fovDeg() { return 360 / Math.PI * Math.atan(Math.tan(eyeAt().fov * Math.PI / 360) * 9 / 16); },
}; };
export const scenes: readonly KindScene<Thing, Copy>[] = SEAS.filter(s => !s.startsWith('study')).map(view);
