import { pixOf } from '../living-ground/camera';
export { pixOf };
import { failed, succeeded, type Result } from '../../../../core/result';
// source: cloud/wild-worlds a1f5b459d wild-worlds/views.ts
import { LOOK, Scene, type Vector3 } from '../living-ground/kit.ts';
import { type Cam, type Opt, PLACES, type View, num } from './places.ts';
import { type Light, wild } from './record.ts';
import { type PlantFrame, SubjectSearch } from './subject';
export const suns = (l: Light[]): number[] => l.flatMap(s => [s.az, s.el, s.teff, s.half, s.flux, s.seen === false ? 0 : 1]);
function stand(L: { h(x: number, y: number, fp: number): number }, c: Cam): [number, number] { let best = -1e9, at: [number, number] = [c.at[0], c.at[1]]; const a = c.az * Math.PI / 180, q = c.seek!; for (let i = 0; i < 900; i++) { const r = q.r * Math.sqrt(i / 900), t = i * 2.39996, x = c.at[0] + r * Math.cos(t), y = c.at[1] + r * Math.sin(t), z = L.h(x, y, 0.3), g = Math.hypot(L.h(x + 2, y, 0.3) - L.h(x - 2, y, 0.3), L.h(x, y + 2, 0.3) - L.h(x, y - 2, 0.3)) / 4; if (z < q.low || z > q.high) continue; let s = -3 * g; for (const [d, b, k] of q.want) s += k * q.fit(x + d * Math.cos(a + b), y + d * Math.sin(a + b), L.h(x + d * Math.cos(a + b), y + d * Math.sin(a + b), 0.5)); if (s > best) { best = s; at = [x, y]; } } console.log('stands at', at.map(v => v.toFixed(0)).join(' '), 'score', best.toFixed(2)); return at; }
export type ViewFault = { kind: 'place'; name: string } | { kind: 'camera'; place: string; camera: string }
  | { kind: 'subject'; place: string; subject: string } | import('./record').MissingWorld;

export function cameraName(id: string, cam?: string): string {
  return `${id}-${!cam || cam === 'orbit' ? 'wide' : cam}`;
}

export function view(name: string, o: Opt = {}): Result<View, ViewFault> {
  const scene = new Scene();
  const result = camera(name, o, scene);
  return result.ok ? succeeded({ scene, view: result.value }) : result;
}

export function camera(name: string, o: Opt = {}, scene?: Scene): Result<View['view'], ViewFault> {
  const [n, c0 = 'wide'] = name.split('-') as [string, string?], P = Object.hasOwn(PLACES, n) && PLACES[n];
  if (!P) return failed({ kind: 'place', name: n });
  if (!Object.hasOwn(P.cams, c0)) return failed({ kind: 'camera', place: n, camera: c0 });
  const c: Cam = { ...P.cams[c0]! }; if (c0 === 'dark') o = { ...o, dark: '1' }; if (c0 === 'flood') o = { ...o, flood: '1' };
  const foundWorld = wild(P.world, { imaginedLife: o.bare === undefined, imaginedLand: true });
  if (!foundWorld.ok) return foundWorld;
  const w = foundWorld.value, size = o.size ? o.size.split('x').map(Number) as [number, number] : c.size ?? [1920, 1080], fov = num(o, 'fov', c.fov), found = c.seek && o.x === undefined ? stand(P.ground(w, o), c) : null, cam = { ...c, az: num(o, 'az', c.az), el: num(o, 'el', c.el), fov, at: [num(o, 'x', found?.[0] ?? c.at[0]), num(o, 'y', found?.[1] ?? c.at[1]), num(o, 'up', c.at[2])] as [number, number, number] }, L = P.ground(w, o), z = cam.abs ?? Math.max(L.h(cam.at[0], cam.at[1], 0.1), 0) + cam.at[2], eye: Vector3 = [cam.at[0], cam.at[1], z], pix = pixOf(fov, Math.max(1920, size[0]!));
  const s = c.subject;
  let focus: PlantFrame['focus'];
  if (s && o.x === undefined) {
    const search = new SubjectSearch(s.kind, eye);
    P.build(new Scene(), w, { ...cam, fov: 340, eye, pix: pix * 4, search }, o);
    const subject = search.pick(s.skip ?? num(o, 'skip', 0));
    if (!subject) return failed({ kind: 'subject', place: n, subject: s.kind });
    const { positionM, heightM } = subject;
    const az = cam.az * Math.PI / 180, distanceM = s.dist * heightM;
    eye[0] = positionM[0] - distanceM * Math.cos(az);
    eye[1] = positionM[1] - distanceM * Math.sin(az);
    eye[2] = Math.max(positionM[2] + s.up * heightM, L.h(eye[0], eye[1], 0.02) + 0.12);
    focus = { kind: s.kind, distanceM };
    cam.el = Math.atan2(positionM[2] + s.aim * heightM - eye[2], distanceM) * 180 / Math.PI;
    o = { ...o, focus: String(distanceM), lens: String(num(o, 'lens', s.sharp ? 0 : 0.0022 * distanceM)) };
  }
  if (scene) P.build(scene, w, { ...cam, ...LOOK.around && { fov: 340 }, eye, pix, focus }, o);
  const r = P.settings(w, cam, o);
  const a = cam.az * Math.PI / 180, e = cam.el * Math.PI / 180, l = r.lights ?? w.lights; if (o.saz !== undefined || o.sel !== undefined) l[0] = { ...l[0]!, az: num(o, 'saz', l[0]!.az), el: num(o, 'sel', l[0]!.el) };
  return succeeded<View['view']>({ size, eye, look: [eye[0] + Math.cos(a) * Math.cos(e), eye[1] + Math.sin(a) * Math.cos(e), eye[2] + Math.sin(e)], fov, spp: 48, cloud: 0, even: 1, air: w.air0, suns: suns(l), ...(o.focus ? { focus: +o.focus, lens: +o.lens! } : {}), ...r.view });
}
