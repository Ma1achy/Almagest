import { onSite, type KindScene } from '../../../engine/run/things/scene';
import { ISLES, isleLamps, isleScene, isleSky, type IsleView } from '../../../makers/life/alien-seas/isles';
import { item, type Thing } from '../../../engine/simulate/things/laid-kind';
import type { Copy } from '../../../makers/built/craft/laid/shapes';
import { isleLaid } from './index';

const lookAt = (isle: IsleView) => { const { life } = isleScene(isle), a = life.azimuthDeg * Math.PI / 180, p = life.pitchDeg * Math.PI / 180; return { eye: life.eye, to: [life.eye[0] + 10 * Math.cos(a) * Math.cos(p), life.eye[1] + 10 * Math.sin(a) * Math.cos(p), life.eye[2] + 10 * Math.sin(p)] as const, fov: life.fovDeg }; };
export const scenes: readonly KindScene<Thing, Copy>[] = ISLES.map(isle => ({
  name: isle, heavy: true, like: ['sea-islands-images/rounds/round-4'], sun: { heightDeg: isleSky(isle).el, azimuthDeg: isleSky(isle).az },
  get items() { return isleLaid(isle).map((l, n) => item(n, onSite(n, [0, 0, 0], 0).place as never, l, [], n ? [] : isleLamps(isleScene(isle).life))); },
  get eye() { return lookAt(isle).eye; }, get to() { return lookAt(isle).to; }, get fovDeg() { return 360 / Math.PI * Math.atan(Math.tan(lookAt(isle).fov * Math.PI / 360) * 9 / 16); },
}));
