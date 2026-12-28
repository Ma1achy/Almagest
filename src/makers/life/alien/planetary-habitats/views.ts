import { failed, succeeded, type Result } from '../../../../core/result';
// source: cloud/wild-worlds a1f5b459d wild-worlds/views.ts
import { LOOK, Scene, type Vector3 } from '../living-ground/kit.ts';
import { type Cam, type Opt, PLACES, type View, num } from './places.ts';
import { type Light, wild } from './record.ts';
import { WATCH } from './grow.ts';
export const suns = (l: Light[]): number[] => l.flatMap(s => [s.az, s.el, s.teff, s.half, s.flux, s.seen === false ? 0 : 1]);
export const pixOf = (fov: number, size = 1920): number => 2 * Math.tan(fov * Math.PI / 360) / size;
function stand(L: { h(x: number, y: number, fp: number): number }, c: Cam): [number, number] { let best = -1e9, at: [number, number] = [c.at[0], c.at[1]]; const a = c.az * Math.PI / 180, q = c.seek!; for (let i = 0; i < 900; i++) { const r = q.r * Math.sqrt(i / 900), t = i * 2.39996, x = c.at[0] + r * Math.cos(t), y = c.at[1] + r * Math.sin(t), z = L.h(x, y, 0.3), g = Math.hypot(L.h(x + 2, y, 0.3) - L.h(x - 2, y, 0.3), L.h(x, y + 2, 0.3) - L.h(x, y - 2, 0.3)) / 4; if (z < q.low || z > q.high) continue; let s = -3 * g; for (const [d, b, k] of q.want) s += k * q.fit(x + d * Math.cos(a + b), y + d * Math.sin(a + b), L.h(x + d * Math.cos(a + b), y + d * Math.sin(a + b), 0.5)); if (s > best) { best = s; at = [x, y]; } } console.log('stands at', at.map(v => v.toFixed(0)).join(' '), 'score', best.toFixed(2)); return at; }
export type ViewFault = { kind: 'place'; name: string } | { kind: 'camera'; place: string; camera: string }
  | { kind: 'subject'; place: string; subject: string } | import('./record').MissingWorld;

export function view(name: string, o: Opt = {}): Result<View, ViewFault> {
  const [n, c0 = 'wide'] = name.split('-') as [string, string?], P = Object.hasOwn(PLACES, n) && PLACES[n];
  if (!P) return failed({ kind: 'place', name: n });
  if (!Object.hasOwn(P.cams, c0)) return failed({ kind: 'camera', place: n, camera: c0 });
  const c: Cam = { ...P.cams[c0]! }; if (c0 === 'dark') o = { ...o, dark: '1' }; if (c0 === 'flood') o = { ...o, flood: '1' };
  const foundWorld = wild(P.world, { imaginedLife: o.bare === undefined, imaginedLand: true });
  if (!foundWorld.ok) return foundWorld;
  const w = foundWorld.value, size = o.size ? o.size.split('x').map(Number) as [number, number] : c.size ?? [1920, 1080], fov = num(o, 'fov', c.fov), found = c.seek && o.x === undefined ? stand(P.ground(w, o), c) : null, cam = { ...c, az: num(o, 'az', c.az), el: num(o, 'el', c.el), fov, at: [num(o, 'x', found?.[0] ?? c.at[0]), num(o, 'y', found?.[1] ?? c.at[1]), num(o, 'up', c.at[2])] as [number, number, number] }, L = P.ground(w, o), z = cam.abs ?? Math.max(L.h(cam.at[0], cam.at[1], 0.1), 0) + cam.at[2], eye: Vector3 = [cam.at[0], cam.at[1], z], sc = new Scene(), pix = pixOf(fov, Math.max(1920, size[0]!));
  const s = c.subject; if (s && o.x === undefined) {   const near: { p: Vector3; H: number; d: number }[] = []; WATCH.f = (g, m) => { if (g.id.split('|')[0] === s.kind) near.push({ p: [m[3]!, m[7]!, m[11]!], H: g.size * Math.hypot(m[0]!, m[4]!, m[8]!), d: Math.hypot(m[3]! - eye[0], m[7]! - eye[1]) }); }; P.build(new Scene(), w, { ...cam, fov: 340, eye, pix: pix * 4 }, o); WATCH.f = null; near.sort((p, q) => p.d / p.H - q.d / q.H); const t = near.filter(q => q.H > 0.6 * Math.max(...near.map(v => v.H)))[s.skip ?? num(o, 'skip', 0)] ?? near[0]; if (!t) return failed({ kind: 'subject', place: n, subject: s.kind }); const a = cam.az * Math.PI / 180, D = s.dist * t.H; eye[0] = t.p[0] - D * Math.cos(a); eye[1] = t.p[1] - D * Math.sin(a); eye[2] = Math.max(t.p[2] + s.up * t.H, L.h(eye[0], eye[1], 0.02) + 0.12); WATCH.kind = s.kind; WATCH.near = D; cam.el = Math.atan2(t.p[2] + s.aim * t.H - eye[2], D) * 180 / Math.PI; o = { ...o, focus: String(D), lens: String(num(o, 'lens', s.sharp ? 0 : 0.0022 * D)) }; console.log('subject', s.kind, t.H.toFixed(2), 'm, from', D.toFixed(2), 'm'); }
  const r = P.build(sc, w, { ...cam, ...LOOK.around && { fov: 340 }, eye, pix }, o); WATCH.near = undefined; const a = cam.az * Math.PI / 180, e = cam.el * Math.PI / 180, l = r.lights ?? w.lights; if (o.saz !== undefined || o.sel !== undefined) l[0] = { ...l[0]!, az: num(o, 'saz', l[0]!.az), el: num(o, 'sel', l[0]!.el) };
  return succeeded<View>({ scene: sc, view: { size, eye, look: [eye[0] + Math.cos(a) * Math.cos(e), eye[1] + Math.sin(a) * Math.cos(e), eye[2] + Math.sin(e)], fov, spp: 48, cloud: 0, even: 1, air: w.air0, suns: suns(l), ...(o.focus ? { focus: +o.focus, lens: +o.lens! } : {}), ...r.view } });
}
