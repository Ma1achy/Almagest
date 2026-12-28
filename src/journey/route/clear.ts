import { atan2, cos as cosOf } from '../../core/math/det';
import { anomalyAt, axes, period, timeOf } from '../../core/physics/orbits/conic';
import { along, type AnyPiece, type Coast } from '../ship/record';
import type { Ring, System, World } from '../worlds/system';
import { add, dot, len, scale, TAU, type Vector3 } from '../../core/math/vec';

export interface Hit { world: string; t: number;   room: number; what: 'ground' | 'air' | 'rings' }
export interface Crossing { t: number; world: string; radius: number;   ring: Ring | null;   where: string; open: boolean; speed: number }

function haste(sys: System, a: string, b: string) {
  const top = sys.common(a, b); let v = 0;
  for (const s of [a, b]) for (let id = s; id !== top; id = sys.get(id).parent!) { const o = sys.get(id).orbit!; v += TAU * o.a / o.period * Math.sqrt((1 + o.e) / (1 - o.e)) * Math.abs(sys.get(id).share ?? 1); }
  return v;
}
export function nearest(p: Coast): { t: number; d: number } {
  const o = p.path, T = period(o), n = T === Infinity ? 0 : Math.ceil((p.t0 - o.tp) / T), tp = o.tp + (T === Infinity ? 0 : n * T);
  if (tp >= p.t0 && tp <= p.t1) return { t: tp, d: o.q };
  const a = len(along(p, p.t0, null as never).r), b = len(along(p, p.t1, null as never).r); return a < b ? { t: p.t0, d: a } : { t: p.t1, d: b };
}
export function touches(sys: System, p: AnyPiece, id: string, reach: number): { t: number; d: number } | null {
  if (p.kind === 'coast' && p.frame === id) { const n = nearest(p as Coast); return n.d < reach ? n : null; }
  const own = haste(sys, p.frame, id);
  let top: number;
  if (p.kind === 'coast') { const n = nearest(p as Coast), o = (p as Coast).path; top = Math.sqrt(Math.max(0, o.mu * (2 / n.d - (1 - o.e) / o.q))); }
  else { top = 0; for (let i = 0; i <= 32; i++) top = Math.max(top, len(along(p, p.t0 + (p.t1 - p.t0) * i / 32, sys).v)); top *= 1.2; }
  const V = top + own, gap = (t: number) => { const s = along(p, t, sys), o = sys.from(id, p.frame, t); return len(add(o.r, s.r)); };
  const look = (a: number, b: number, depth: number): { t: number; d: number } | null => {
    const m = (a + b) / 2, d = gap(m), h = (b - a) / 2;
    if (d < reach) return { t: m, d };
    if (d - V * h >= reach) return null;
    if (V * h < 1 || depth > 48) return { t: m, d };
    return look(a, m, depth + 1) ?? look(m, b, depth + 1);
  };
  return look(p.t0, p.t1, 0);
}
export function ringAt(w: World, r: number): { ring: Ring | null; where: string; open: boolean } | null {
  const rs = [...(w.rings ?? [])].sort((a, b) => a.inner - b.inner); if (!rs.length) return null;
  const last = rs[rs.length - 1]!; if (r > last.outer * 1.15) return null;
  if (r > last.outer) return { ring: null, where: `just outside the rings of ${w.name}`, open: true };
  if (r < rs[0]!.inner) return { ring: null, where: `between ${w.name} and its rings`, open: true };
  const on = rs.find(x => r >= x.inner && r <= x.outer);
  if (on) return { ring: on, where: on.tau < 0.02 ? `through ${on.name}` : `through ${on.name} of ${w.name}`, open: on.tau < 0.02 };
  const i = rs.findIndex(x => x.inner > r); return { ring: null, where: `through the gap between ${rs[i - 1]!.name} and ${rs[i]!.name}`, open: true };
}
export function crossings(sys: System, p: AnyPiece): Crossing[] {
  const out: Crossing[] = [];
  for (const id of sys.chain(p.frame)) {
    const w = sys.get(id); if (!w.rings?.length) continue;
    const n = scale(w.pole, 1 / len(w.pole)), at = (t: number): { r: Vector3; v: Vector3 } => { const s = along(p, t, sys), o = sys.from(id, p.frame, t); return { r: add(o.r, s.r), v: add(o.v, s.v) }; };
    const note = (t: number) => { const s = at(t), r = len(s.r), k = ringAt(w, r); if (k) out.push({ t, world: id, radius: r, ...k, speed: Math.abs(dot(s.v, n)) }); };
    if (p.kind === 'coast' && p.frame === id) {
      const o = (p as Coast).path, [P, Q] = axes(o), T = period(o), f0 = atan2(-dot(P, n), dot(Q, n));
      for (const f of [f0, f0 > 0 ? f0 - TAU / 2 : f0 + TAU / 2]) {
        const c = cosOf(f), R = o.q * (1 + o.e) / (1 + o.e * c); if (!(R > 0) || 1 + o.e * c <= 1e-9) continue;
        const x = anomalyAt(o, Math.max(R, o.q)); if (!Number.isFinite(x)) continue;
        let t = o.tp + (f < 0 ? -1 : 1) * timeOf(o.mu, o.q, o.e, x);
        if (T === Infinity) { if (t >= p.t0 && t < p.t1) note(t); } else for (t += Math.ceil((p.t0 - t) / T) * T; t < p.t1; t += T) note(t);
      }
      continue;
    }
    const N = 64; let a = p.t0, ha = dot(at(a).r, n);
    for (let i = 1; i <= N; i++) { const b = p.t0 + (p.t1 - p.t0) * i / N, hb = dot(at(b).r, n); if (ha * hb < 0) { let l = a, r = b; for (let k = 0; k < 50; k++) { const m = (l + r) / 2; if (dot(at(m).r, n) * ha > 0) l = m; else r = m; } note((l + r) / 2); } a = b; ha = hb; }
  }
  return out.sort((a, b) => a.t - b.t);
}
export interface Leave {   air?: string[];   rings?: boolean;   ground?: string[] }
export function obstacles(sys: System, list: AnyPiece[], may: Leave = {}): Hit[] {
  const out: Hit[] = [];
  for (const p of list) {
    for (const w of sys.worlds.values()) {
      if (w.kind === 'middle' || (p.kind === 'ground' && p.frame === w.id)) continue;
      const g = w.radius + (w.relief ?? 0), a = may.air?.includes(w.id) ? g : Math.max(g, w.radius + (w.air?.top ?? 0)) + (w.kind === 'star' ? w.radius * 2 : 0), h = touches(sys, p, w.id, a);
      if (h) out.push({ world: w.id, t: h.t, room: h.d - a, what: h.d < g ? 'ground' : 'air' });
    }
    if (!may.rings) for (const c of crossings(sys, p)) if (!c.open) out.push({ world: c.world, t: c.t, room: -1, what: 'rings' });
  }
  return out;
}
