// source: cloud/wild-worlds a1f5b459d living-ground/scenes.ts
import { clearing, type Setup as Planting } from '../../flora/places/setup';
import { sceneView } from './camera';
import type { Scene, Vector3 } from './kit';
import { type Stem, shade, wood } from './place';

export interface Setup extends Omit<Planting, 'extra' | 'keep'> {
  extra?: (sc: Scene, stems: Stem[]) => void;
  keep?: (stem: Stem, eye: Vector3) => boolean;
}

export function frame(o: Setup, last?: { eye: Vector3 }) {
  const { site } = o;
  if (o.at) o.eye = [o.at[0], o.at[1]];
  o.eye = o.open && !o.at ? clearing(site, o.eye, o.open) : o.eye;
  const z0 = site.at(o.eye[0], o.eye[1]).z, eye: Vector3 = o.at ?? [o.eye[0], o.eye[1], z0 + o.high];
  const a = o.to[0] * Math.PI / 180, e = o.to[1] * Math.PI / 180;
  const dir: Vector3 = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
  const fov = o.fov ?? 62, half = fov * Math.PI / 360 + 0.12;
  if (last) last.eye = eye;
  const all = (o.stems ?? wood(site, o.trees, eye[0] - o.reach, eye[1] - o.reach, eye[0] + o.reach, eye[1] + o.reach, { bushes: o.bushes, dense: o.dense, young: o.young, bushy: o.bushy, about: [eye[0], eye[1], 60] })).filter(s => {
    const x = s.x - eye[0], y = s.y - eye[1], r = Math.hypot(x, y);
    return (o.high > 40 || r > s.S.D * 0.9 + (s.bush ? 1.4 : 0.7) || s.bush && o.stems !== undefined) 
      && (o.stems !== undefined || o.high > 40 || r > 1.25 * s.R || (s.age > 0.55 && !s.bush && r > 0.45 * s.R + 0.8)) 
      && (r < 45 || (x * Math.cos(a) + y * Math.sin(a)) / r > Math.cos(half + 14 / r)) && (o.keep?.(s, eye) ?? true);
  });
  function lighting() {
    const reachM = 220;
    return shade(all, eye[0] - reachM, eye[1] - reachM, 2 * reachM);
  }
  function view(light: ReturnType<typeof shade>) {
    let op = 0;
    for (let k = 0; k < 40; k++) op += light(eye[0] + dir[0] * k * 0.6 + 3 * Math.cos(k), eye[1] + dir[1] * k * 0.6 + 3 * Math.sin(k)) / 40;
    return sceneView(eye, [eye[0] + dir[0], eye[1] + dir[1], eye[2] + dir[2]], fov, (o.stops ?? 0) + (o.high > 40 ? 0 : Math.min(2.6, -Math.log2(0.08 + 0.92 * op))), o.look?.star, o.view);
  }
  return { eye, a, half, stems: all, lighting, view };
}

export function camera(o: Setup) {
  const framed = frame(o);
  return { stems: framed.stems, view: framed.view(framed.lighting()) };
}
