import * as det from '../../../../core/math/det';
import { each } from '../../../../core/math/geometry/components';
import { placedAnimal } from './placement';
import { onSite, type KindScene } from '../../../run/things/scene';
import type { Vector3 } from '../../../../makers/life/fauna/plans/kit';
import { after, sizeTurn, type Animal, type Part } from './kind';
import { CLIPS, type InAir, inClip, inPicture } from '../../../../makers/life/fauna/aloft/picture';
import { PICTURES, SKY_SUN } from '../../../../makers/life/fauna/aloft/pictures.ts';

const rad = Math.PI / 180, HERE = onSite(0, [0, 0, 0], 0).place;
export { inPicture } from '../../../../makers/life/fauna/aloft/picture';
export function airScene(name: string): KindScene<Animal, Part> { return seen(name, name, `cloud-life-images/final/${name}`, () => inPicture(name)); }
export const airClip = (clip: string): KindScene<Animal, Part> => seen(
  `${clip} moving`,
  CLIPS[clip]!.picture,
  `cloud-life-images/clips/${clip}.mp4`,
  () => {
    const last = inClip(clip, CLIPS[clip]!.secs);
    return inClip(clip).map((x, n) => x.moves ? { ...x, body: { ...x.body, film: { clip, n } } } : {
      ...x,
      body: { ...x.body, film: { clip } },
      go: each(i => x.axes[i]!.reduce((q, v, k) => q + v * (last[n]!.at[k]! - x.at[k]!), 0) / x.size) });
  },
  CLIPS[clip]!.pan
);
function seen(called: string, name: string, like: string, who: () => (InAir & { go?: Vector3 })[], pan?: readonly [number, number, number]): KindScene<Animal, Part> {
  const p = PICTURES[name]!, [, , , az, el, fov] = p.cam, [sunEl, sunAz] = SKY_SUN[p.sky]!, a = az * rad, e = el * rad;
  let made: KindScene<Animal, Part>['items'] | undefined;
  return {
    name: called, heavy: true, like: [like], eye: [0, 0, 0], to: [100 * det.sin(a) * det.cos(e), 100 * det.cos(a) * det.cos(e), 100 * det.sin(e)],
      fovDeg: 2 / rad * det.atan(det.tan(fov * rad / 2) * 9 / 16), sun: { heightDeg: sunEl, azimuthDeg: sunAz }, ...pan && { pan: { rightDeg: pan[0], upM: pan[1], upDeg: pan[2] } },
    get items() {
      return made ??= who().flatMap((x, n) => {
        const [f, l, u] = x.axes, { turn } = sizeTurn([f[0], l[0], u[0], 0, f[1], l[1], u[1], 0, f[2], l[2], u[2], 0]);
        return placedAnimal(n, { frame: HERE.frame, offset: [...x.at], turn: after(HERE.turn, turn) }, { design: x.body.kind, pose: '', aloft: x.body }, { size: x.size, seenM: 4e5, go: x.go });
      });
    },
  };
}
