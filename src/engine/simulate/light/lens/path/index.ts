// source: lensing study path.py; GPU twin: engine/render/light/lens/shaders/path.wgsl
import { blFromIso, gaussPsi, horner, isoFromBl, kerrPlace, kerrStart, kerrTaylor, type State, type Vector3 } from './kerr';
import { kerrHorizonU } from './horizon.twin';
import { mediumThrough, type Hole4 } from './medium';
import { termsBend, termsBendPart, type Terms } from './terms';
import type { PathField } from './field';

export type { Vector3 } from './kerr';
export interface PathHole { kind: 'hole'; at: Vector3; m: number; spin?: Vector3; sphere: number; near: number; group?: { id: number; radius: number; centre: Vector3 } }
export interface PathWide { kind: 'wide'; at: Vector3; terms: Terms; q: number; axis: Vector3; plane: number }
export type PathMass = PathHole | PathWide | PathField;
export interface Leg { x: Vector3; d: Vector3; curve?: Vector3[] }
export type PathEnd = 'escaped' | 'captured' | 'undecided';
export interface Traced { legs: Leg[]; captured: boolean; end: PathEnd; steps: number }
type KerrTraversal =
  | { end: 'escaped'; x: Vector3; d: Vector3; steps: number }
  | { end: 'captured' | 'undecided'; steps: number };
export interface PathOptions { tolerance: number; medium: number; dense?: number }
export const FAST: PathOptions = { tolerance: 1e-7, medium: .12 }, DENSE: PathOptions = { tolerance: 1e-8, medium: .08, dense: .06 }, TRUE: PathOptions = { tolerance: 1e-13, medium: .02 };

export const pathHole = (at: Vector3, m: number, spin?: Vector3, spheres = 600): PathHole => ({ kind: 'hole', at, m, spin, sphere: spheres * m, near: spheres * m / 4 });
export function pathGroup(holes: PathHole[], factor = 600, id = 0): PathHole[] {
  const all = holes.reduce((a, h) => a + h.m, 0), centre = [0, 1, 2].map(i => holes.reduce((a, h) => a + h.at[i]! * h.m, 0) / all) as Vector3;
  const radius = Math.max(factor * all, 20 * Math.max(...holes.map(h => len(sub(h.at, centre)))));
  return holes.map(h => ({ ...h, group: { id, radius, centre } }));
}
const sub = (a: Vector3, b: Vector3): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a: Vector3) => Math.sqrt(dot(a, a)),
  on = (a: Vector3, b: Vector3, k: number): Vector3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const unit = (a: Vector3): Vector3 => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function spinAxes(spin?: Vector3): { M: [Vector3, Vector3, Vector3]; a: number } {
  const a = spin ? len(spin) : 0;
  if (a < 1e-12) return { M: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], a: 0 };
  const z = [spin![0] / a, spin![1] / a, spin![2] / a] as Vector3, x = unit(cross(Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], z));
  return { M: [x, cross(z, x), z], a };
}
export function bendRule(m: number, spin: Vector3 | undefined, c: Vector3, x: Vector3, d: Vector3): { k: Vector3; ahead: number } {
  const r = sub(c, x), S = dot(r, d), p = on(r, d, -S), b2 = Math.max(dot(p, p), 1e-300), b = Math.sqrt(b2), r0 = Math.sqrt(b2 + S * S), f = S > 0 ? 1 + S / r0 : b2 / (r0 * (r0 - S));
  const al = 2 * m / b * f + 0.5 * f * (3.75 * Math.PI) * (m / b) ** 2; let k: Vector3 = [p[0] * (al / b), p[1] * (al / b), p[2] * (al / b)];
  if (spin && (spin[0] || spin[1] || spin[2])) { const w = cross(spin, d), wp = dot(w, p) / b2, g = 2 * f * m * m / b2;
  k = [0, 1, 2].map(i => k[i]! - g * (w[i]! - 2 * wp * p[i]!)) as Vector3; }
  return { k, ahead: r0 };
}
export function curveTo(m: number, c: Vector3, x: Vector3, d: Vector3, s1: number): { x: Vector3; d: Vector3 } {
  const r = sub(c, x), S = dot(r, d), p = on(r, d, -S), b2 = dot(p, p), r0 = Math.sqrt(b2 + S * S), t = s1 - S, r1 = Math.sqrt(b2 + t * t), before = t < 0 && S > 0;
  const sl = before ? 2 * m * (S * S - t * t) / (r0 * r1 * (S * r1 - t * r0)) : 2 * m * (t / r1 + S / r0) / Math.max(b2, 1e-300);
  const y = before ? 2 * m * s1 * s1 / (r0 * r0 * r1 + r0 * (r0 * r0 - s1 * S)) : 2 * m / Math.max(b2, 1e-300) * (r1 - r0 + s1 * S / r0);
  return { x: on(on(x, d, s1), p, y), d: unit(on(d, p, sl)) };
}
export function kerrThrough(x: Vector3, d: Vector3, h: PathHole, opt: PathOptions, each?: (at: Vector3) => void): KerrTraversal {
  const { M, a: spin } = spinAxes(h.spin),
    a = -spin,
    turn = (v: Vector3) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)] as Vector3,
    back = (v: Vector3): Vector3 => [0, 1, 2].map(i => M[0][i]! * v[0] + M[1][i]! * v[1] + M[2][i]! * v[2]) as Vector3;
  const X = turn(sub(x, h.at)).map(v => v / h.m) as Vector3,
    D = turn(d),
    rho = len(X),
    r = blFromIso(rho, a),
    s = kerrStart(X.map(v => v * (r / rho)) as Vector3, D, a),
    { lam, eta } = s,
    uo = 1 / blFromIso(h.sphere / h.m, a),
    uh = kerrHorizonU(a);
  const world = (y: State): Vector3 => { const u = 1 / Math.max(y[0]!, 1e-9), p = kerrPlace(y, a, lam, 1e-9).x, l = len(p), k = isoFromBl(u, a) * h.m / l;
  return on(h.at, back(p), k); };
  let y = s.y; each?.(world(y));
  for (let steps = 1; steps <= 600; steps++) {
    const { C, h: interval } = kerrTaylor(y, a, lam, eta, opt.tolerance);
    const at = (hh: number) => horner(C, hh, y);
    let step = interval, o = at(step);
    while (o[0]! > uh * 1.02 && y[0]! < uh * 0.9) { step *= 0.6; o = at(step); }
    if (o[0]! >= uh && o[1]! > 0) return { end: 'captured', steps };
    const out = o[0]! <= uo && o[1]! < 0;
    if (out) { let hh = step * Math.min(1, (y[0]! - uo) / Math.max(y[0]! - o[0]!, 1e-300));
    for (let i = 0; i < 5; i++) { o = at(hh);
    hh -= (o[0]! - uo) / o[1]!; }
    step = hh;
    o = at(hh); }
    o[8] = y[8]! + gaussPsi(C, step, a, lam);
    if (opt.dense && each) {
      const n = Math.ceil(step / opt.dense);
      for (let j = 1; j < n; j++) { const z = horner(C, step * j / n, y); z[8] = y[8]! + gaussPsi(C, step * j / n, a, lam); each(world(z)); }
    }
    y = o; each?.(world(y));
    if (out) { const p = kerrPlace(y, a, lam, uo * 0.5), rr = 1 / Math.max(y[0]!, 1e-300), k = isoFromBl(rr, a) / rr * h.m;
    return { end: 'escaped', x: on(h.at, back(p.x), k), d: unit(back(p.d)), steps }; }
  }
  return { end: 'undecided', steps: 600 };
}
function pull(x: Vector3, d: Vector3, s: number, L: readonly PathMass[], done: readonly number[], bi: number): { x: Vector3; d: Vector3 } {
  let ex: Vector3 = [0, 0, 0], ed: Vector3 = [0, 0, 0], any = false; const own = L[bi]!;
  L.forEach((l, k) => {
    if (l.kind !== 'hole' || done[k] === 1 || k === bi || l.group && own.kind === 'hole' && own.group?.id === l.group.id) return;
    const c = curveTo(l.m, l.at, x, d, s),
      f = dot(c.d, d);
    ex = [0, 1, 2].map(i => ex[i]! + c.x[i]! - x[i]! - d[i]! * s) as Vector3;
    ed = [0, 1, 2].map(i => ed[i]! + c.d[i]! / f - d[i]!) as Vector3;
    any = true;
  });
  return any ? { x: on(on(x, ex, 1), ed, -s), d: unit(on(d, ed, 1)) } : { x, d };
}
const memberBend = (px: number, py: number, l: PathWide, S: number) => S * S > 400 * (px * px + py * py + l.terms[l.terms.length - 1]![1] ** 2) && S > 0
  ? termsBend(px, py, l.q, l.terms) : termsBendPart(px, py, l.q, l.terms, S);

export function trace(from: Vector3, way: Vector3, L: readonly PathMass[], opt: PathOptions = FAST): Traced {
  const done = L.map(() => 0), legs: Leg[] = []; let x = from, d = way, steps = 0;
  let end: PathEnd = 'escaped';
  for (let guard = 0; guard < 4 * L.length + 4; guard++) {
    let best = 1e300, bi = -1, typ = 0;
    L.forEach((l, i) => {
      if (done[i] === 1) return;
      if (l.kind !== 'hole') {
        const centre = Math.max(dot(sub(l.at, x), d), 0);
        const s = l.kind === 'field' ? Math.min(centre, l.reachM(x, d)) : centre;
        if (s < best) { best = s; bi = i; typ = 3; }
        return;
      }
      const R = l.group && !done[i] ? l.group.radius : l.sphere, r = sub(l.group && !done[i] ? l.group.centre : l.at, x), S = dot(r, d), r2 = dot(r, r);
      if (!done[i] && r2 <= R * R * 1.0000001) { if (best > 0 || typ === 0) { best = 0; bi = i; typ = 2; } return; }
      const bs = l.group ? R : Math.min(l.near, R);
      const across = on(r, d, -S), b2 = dot(across, across);
      if (!done[i] && S > 0 && b2 < bs * bs) { const s = S - Math.sqrt(R * R - b2); if (s < best) { best = s; bi = i; typ = 2; } return; }
      const s = bendRule(l.m, l.spin, l.at, x, d).ahead; if (s < best) { best = s; bi = i; typ = 1; }
    });
    if (bi < 0) break;
    legs.push({ x, d }); ({ x, d } = pull(x, d, best, L, done, bi)); const l = L[bi]!;
    if (l.kind === 'hole' && typ === 1) { const { k, ahead } = bendRule(l.m, l.spin, l.at, x, d); x = on(x, d, ahead); d = unit(on(d, k, 1)); done[bi] = 1; }
    else if (l.kind === 'field') {
      const next = l.turn(x, d);
      done[bi] = 1;
      if (next === null) { end = 'undecided'; break; }
      x = on(x, d, best); d = next;
    } else if (l.kind === 'wide') {
      const S = dot(sub(l.at, x), d),
        y = on(x, d, S),
        e1 = unit(on(l.axis, d, -dot(l.axis, d))),
        e2 = cross(d, e1),
        u = sub(y, l.at),
        [ax, ay] = memberBend(dot(u, e1), dot(u, e2), l, S);
      let dd = on([-e1[0] * ax, -e1[1] * ax, -e1[2] * ax], e2, -ay);
      done[bi] = 1;
      if (l.plane > 0) L.forEach((o, i) => {
        if (done[i] || o.kind !== 'wide' || o.plane !== l.plane) return;
        const f = cross(d, o.axis), v = sub(y, o.at), [bx, by] = memberBend(dot(v, o.axis), dot(v, f), o, S);
        dd = on(on(dd, o.axis, -bx), f, -by);
        done[i] = 1;
      });
      if (S > 0) x = y; d = unit(on(d, dd, 1));
    } else if (l.group) {
      const g = l.group, H: Hole4[] = []; let all = 0;
      L.forEach((o, i) => { if (o.kind === 'hole' && o.group?.id === g.id) { H.push([...o.at, o.m]); all += o.m; done[i] = 1; } });
      if (best > 0) ({ x, d } = curveTo(all, g.centre, x, d, best));
      const curve: Vector3[] = [];
      legs.push({ x, d, curve });
      const w = mediumThrough(x, d, H, g.centre, g.radius, opt.medium, opt.dense ? at => curve.push(at) : undefined);
      steps += w.steps;
      if (w.end === 'undecided') { end = w.end; break; }
      ({ x, d } = w); const { k, ahead } = bendRule(all, undefined, g.centre, x, d); legs.push({ x, d }); x = on(x, d, ahead); d = unit(on(d, k, 1));
    } else {
      if (best > 0) ({ x, d } = curveTo(l.m, l.at, x, d, best));
      const curve: Vector3[] = [];
      legs.push({ x, d, curve });
      const w = kerrThrough(x, d, l, opt, opt.dense ? at => curve.push(at) : undefined);
      done[bi] = 2;
      steps += w.steps;
      if (w.end !== 'escaped') { end = w.end; break; }
      ({ x, d } = w);
    }
  }
  if (end === 'escaped') legs.push({ x, d });
  return { legs, captured: end === 'captured', end, steps };
}
