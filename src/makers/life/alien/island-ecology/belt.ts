// source: cloud/wild-worlds a1f5b459d alien-lands/views.ts
import { num, pixOf, sceneView } from '../living-ground/camera';
import { Scene, type Vector3, mix, sat, sub, unit } from '../living-ground/kit';
import { type Site, wood } from '../living-ground/place';
import { scene, type View } from '../living-ground/scenes';
import { planet } from '../living-ground/sites';
import { gliders } from './herd';
import { type Made, clouds, eyeOf, flora, settle, springs } from './isle';
import { body, frameOf, isles, site } from './islands';
import { kinds as peoplePlants, tread } from './sow';
import { type World, world } from './world';

type Options = Record<string, string>;
interface Shot { view: View['view']; build(): View }

export const under = (w: World, lon = 0, wetter = 0.18): Site => { const p = planet({ lon, lat: 0, find: true, seed: 21 }); return { ...p, cover: 0.93, at(x, y) { const s = p.at(x, y); return { ...s, T: w.T - 0.0065 * s.z, wet: sat(s.wet + wetter), soil: Math.min(1, 0.32 + 0.75 * s.soil) }; } }; }, holm = (o: Record<string, string> = {}) => world('holm', { imaginedLand: o.plain === undefined, imaginedLife: o.plain === undefined });
let islands: ReturnType<typeof isles> | undefined;
export function belt3(): ReturnType<typeof isles> {
  if (islands) return islands;
  const w = holm(), land = under(w);
  return islands = isles(w, -9000, -7000, 9000, 14000, 14, (x, y) => land.at(x, y).z);
}

const far = (S: Site, kinds: string[], eye: Vector3, az: number, fov: number, R: number, least: number) => { const a = az * Math.PI / 180, c = Math.cos(a), q = Math.sin(a), k = Math.tan(fov * Math.PI / 360 * 1.15); return wood(S, kinds, eye[0] - R, eye[1] - R, eye[0] + R, eye[1] + R, { about: [eye[0], eye[1], 30], least, seen: (x, y) => { const u = (x - eye[0]) * c + (y - eye[1]) * q, v = Math.abs((y - eye[1]) * c - (x - eye[0]) * q); return u > -60 && v < 70 + u * k && u * u + v * v < R * R; } }); };

function dawn(o: Options): Shot {
  const w = holm(), F = flora(w), size = 1920, fov = 54, S = under(w), ex = num(o, 'x', 3000), ey = num(o, 'y', -4500);
  const eye: Vector3 = [ex, ey, Math.max(S.at(ex, ey).z + num(o, 'up', 42), num(o, 'z', 0))];
  const az = num(o, 'az', 117), el = num(o, 'el', 9.5), a = az * Math.PI / 180;
  const look: Vector3 = [eye[0] + 1000 * Math.cos(a), eye[1] + 1000 * Math.sin(a), eye[2] + 1000 * Math.tan(el * Math.PI / 180)];
  const view = sceneView(eye, look, fov, 0, F.star, { size: [size, 1080], eye, look, fov, sun: [num(o, 'saz', 62), num(o, 'sel', 9)], haze: 0.07, thick: 1.15, cloud: 0.32, spp: 48, stops: -0.75 });
  return { view, build() {
    const E = eyeOf(eye, look, fov, size, num(o, 'err', 1)), I = belt3();
    const kinds = F.trees.slice(0, 4), stems = far(S, kinds, eye, az, fov, 2600, 6).filter(s => Math.hypot(s.x - eye[0], s.y - eye[1]) > 150);
    const r = scene({ site: S, stems, trees: kinds, herbs: [], eye: [eye[0], eye[1]], at: eye, high: 200, to: [az, el], reach: 2600, herb: 0, fov, near: [1, 60, 240, 700], stones: 0, litter: 0, look: { star: F.star }, place: { g: F.g }, view });
    const m = settle(r.scene, I, { w, F, eye: E, wind: [3, 1.5] });
    clouds(r.scene, m.map(x => x.i).filter(i => i.R > 90).slice(0, 26), 3, 0.8, [3, 1.5]);
    r.scene.fog.push({ kind: 2, c: [0, 4000, 60], r: [9000, 9000, 170], dens: 0.003, size: 900, seed: 4 });
    return { scene: r.scene, view: r.view };
  } };
}

type Nearby = View & { made: Made[]; w: World; F: ReturnType<typeof flora>; eye: Vector3; look: Vector3 };
function near(o: Options, k: number,
  place: (i: ReturnType<typeof isles>[number]) => { eye: Vector3; look: Vector3 },
  q: { fov: number; sun: [number, number]; view?: Record<string, number | number[]>; land?: boolean; clear?: number; gap?: { to: Vector3; r: number } },
  finish?: (made: Nearby) => void): Shot {
  const w = holm(), F = flora(w), I = belt3(), i = I[k]!, { eye, look } = place(i), size = 1920;
  const view = { size: [size, 1200], eye, look, fov: q.fov, sun: [num(o, 'saz', q.sun[0]), num(o, 'sel', q.sun[1])], haze: 0.07, thick: 1.15, cloud: 0.3, spp: 48, ...q.view };
  return { view, build() {
    const E = eyeOf(eye, look, q.fov, size, num(o, 'err', 1)), az = Math.atan2(look[1] - eye[1], look[0] - eye[0]) * 180 / Math.PI, S = under(w), down = q.land !== false;
    const r = down ? scene({ site: S, stems: far(S, F.trees.slice(0, 4), eye, az, q.fov * 1.3, 3000, 9), trees: F.trees.slice(0, 4), herbs: [], eye: [eye[0], eye[1]], at: eye, high: 300, to: [az, 0], reach: 3000, herb: 0, fov: q.fov, near: [1, 60, 240, 700], stones: 0, litter: 0, look: { star: F.star }, place: { g: F.g }, view: {} }) : { scene: new Scene(), view: {} };
    const made = settle(r.scene, I, { w, F, eye: E, wind: [3, 1.5], clear: q.clear, gap: q.gap });
    clouds(r.scene, made.map(x => x.i).filter(x => x.R > 90 && x !== i).slice(0, 20), 3, 0.8, [3, 1.5]);
    const result = { scene: r.scene, made, w, F, eye, look, view };
    finish?.(result);
    return result;
  } };
}

const below = (o: Options) => near(o, num(o, 'k', 3), i => {
  const a = num(o, 'a', 235) * Math.PI / 180, d = i.R * num(o, 'd', 1.35), eye: Vector3 = [i.c[0] + d * Math.cos(a), i.c[1] + d * Math.sin(a), i.c[2] - i.T * num(o, 'h', 0.85)];
  return { eye, look: [i.c[0] - 0.1 * i.R, i.c[1], i.c[2] - i.T * num(o, 'l', 0.12)] };
}, { fov: 62, sun: [205, 34] });

function stand(o: Options): Shot {
  const w = holm(), I = belt3(), k = num(o, 'k', 5), i = I[k]!, b = body(i), G = site(w, i, b), fr = frameOf(i);
  let best = -1e9, pick = { a: 0, e: 0.8, az: 0 };
  for (let n = 0; n < 240; n++) {
    const a = n * 2.39996, e = 0.70 + 0.22 * ((n * 0.618) % 1), r = b.rim(a) * e;
    const x = r * Math.cos(a), y = r * Math.sin(a), p = G.at(x, y), z = G.real(x, y);
    const out = unit(sub(fr.to([2 * x, 2 * y, 0]), fr.to([x, y, 0]))), here = fr.to([x, y, z]);
    if (z < p.z - 0.8 || I.some(q => q !== i && Math.hypot(q.c[0] - here[0], q.c[1] - here[1]) < q.R + 30)) continue;
    let s = -9 * Math.hypot(p.gx, p.gy) - 3 * Math.max(0, b.top(x * 1.06, y * 1.06) - z) - 2 * Math.max(0, G.at(x * 1.12, y * 1.12).z - z);
    let az = Math.atan2(out[1], out[0]), top = 0;
    for (const q of I.slice(0, 40)) {
      if (q === i) continue;
      const d = sub(q.c, here), D = Math.hypot(d[0], d[1]), c = (d[0] * out[0] + d[1] * out[1]) / D, v = q.R / D * Math.max(0, c - 0.6) * 6;
      if (v > top) { top = v; az = Math.atan2(d[1], d[0]) - 0.16; }
    }
    s += Math.min(2.5, top * 2.2);
    if (s > best) { best = s; pick = { a, e, az }; }
  }
  const a = pick.a, r = b.rim(a) * pick.e, lx = r * Math.cos(a), ly = r * Math.sin(a);
  const lz = G.real(lx, ly) + num(o, 'up', 1.75), eye = fr.to([lx, ly, lz]), az = pick.az + num(o, 'turn', -9) * Math.PI / 180;
  const look: Vector3 = [eye[0] + 10 * Math.cos(az), eye[1] + 10 * Math.sin(az), eye[2] + num(o, 'tilt', -0.5)];
  return near(o, k, () => ({ eye, look }), { fov: 68, sun: [az * 180 / Math.PI + 58, 22], clear: 4, gap: { to: [Math.cos(az), Math.sin(az), 0], r: 70 } }, v => {
    const m = v.made.find(x => x.i.seed === i.seed)!;
    tread(v.scene, G, m.m, [lx, ly, lz], fr, v.look, v.eye, { w: v.w, F: v.F, R: 60, plants: peoplePlants(v.w, 7, g => g.size < 2.5), pix: pixOf(68), glow: null });
    gliders(v.scene, v.w, { eye, pix: pixOf(68), centre: [eye[0] + 95 * Math.cos(az - 0.22), eye[1] + 95 * Math.sin(az - 0.22), eye[2] + 9], n: 5, spread: 48, size: 5, t: 2 });
  });
}

function falls(o: Options): Shot {
  const w = holm(), I = belt3(), k = num(o, 'k', 4), i = I[k]!, q = springs(w, i, body(i), { wind: [3, 1.5] })[num(o, 'f', 0)]!;
  const s = num(o, 'side', 0.75), d = num(o, 'd', 150), c = Math.cos(s), n = Math.sin(s), dir: Vector3 = [q.out[0] * c - q.out[1] * n, q.out[0] * n + q.out[1] * c, 0];
  const eye: Vector3 = [q.lip[0] + d * dir[0], q.lip[1] + d * dir[1], q.lip[2] - num(o, 'h', 45)], look: Vector3 = [q.lip[0] + 6, q.lip[1], q.lip[2] - num(o, 'l', 62)];
  const az = Math.atan2(look[1] - eye[1], look[0] - eye[0]) * 180 / Math.PI;
  return near(o, k, () => ({ eye, look }), { fov: 62, sun: [az + num(o, 'turn', 68), 33], view: { stops: -0.5 } }, v => {
    gliders(v.scene, v.w, { eye, pix: pixOf(62), centre: [mix(eye[0], q.lip[0], 0.72), mix(eye[1], q.lip[1], 0.72), q.lip[2] - 60], n: 4, spread: 46, size: 4.2, t: 1 });
  });
}

export const beltShots: Record<string, (o: Options) => Shot> = { dawn, below, stand, falls };
