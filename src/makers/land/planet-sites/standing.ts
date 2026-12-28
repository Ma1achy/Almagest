import type { Vector3 } from '../../../core/physics/light/sunlight';

export interface Relief { cells: number; halves: readonly [number, number]; h: readonly [Float32Array, Float32Array]; high: number }
export type LocalRelief = Relief & { up: Vector3; east: Vector3; north: Vector3; zero: number };
export interface Sun { way: Vector3; light: number }
export interface Draft { form: number; sunlit: number; depth: number; spread: number; frame: number; hour: number; score: number }
export interface Stand { wait: number; place: Vector3; high: number; heading: number; pitch: number; sunUp: number; sunOff: number; draft: Draft }
export interface Ground {
  near: Vector3; reachM: number; pole: Vector3; radiusM: number; height: (d: Vector3, cellM: number) => number;
  suns: (seconds: number) => readonly Sun[]; dayS: number;
  air: number; half: number; seed: number; fixed?: boolean; now?: boolean; relief?: LocalRelief; lifts?: readonly number[];
}

export interface StandJob<T> extends Omit<Ground, 'suns' | 'height'> { land: T | null; ways: Vector3[][]; lights: number[]; most: number }

const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a: Vector3, b: Vector3, t = 1): Vector3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t], cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vector3): Vector3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), DEG = 180 / Math.PI;
export const bell = (x: number, a: number, b: number, w: number) => Math.exp(-((Math.max(a - x, 0, x - b) / w) ** 2));
export interface Beside { dir: Vector3; up: Vector3; score: number; phase: number }
// source: tools/light/choose.py on cloud/light-everywhere
export function beside(o: { from: Vector3; suns: readonly Vector3[]; pole: Vector3; ring?: boolean; behind?: readonly Vector3[]; half: number; wide?: number }): Beside {
  const s = o.suns[0], pole = unit(o.pole); if (!s) return { dir: unit(o.from), up: pole, score: 0, phase: 0 };
  const n = 600, wide = o.wide ?? 1.6; let best: Beside | undefined;
  for (let i = 0; i <= n; i++) {
    const z = 1 - 2 * (i + .5) / n, q = Math.sqrt(Math.max(0, 1 - z * z)), a = 2.399963229728653 * i, dir = i === n ? unit(o.from) : [q * Math.cos(a), q * Math.sin(a), z] as Vector3, phase = Math.acos(clamp(dot(dir, s), -1, 1)) * DEG;

    const tilt = dot(dir, pole), up = Math.abs(tilt) < .93 ? unit(add(pole, dir, -tilt)) : unit(cross(dir, s)), right = cross(dir, up);

    const clear = Math.min(...o.suns.map(x => bell(180 - Math.acos(clamp(dot(dir, x), -1, 1)) * DEG, o.half * wide * DEG + 6, 180, 6))), across = Math.abs(dot(s, right)) / Math.max(Math.hypot(dot(s, right), dot(s, up)), 1e-6);
    const open = o.ring ? bell(Math.abs(Math.asin(clamp(tilt, -1, 1))) * DEG, 7, 26, 9) : bell(Math.abs(Math.asin(clamp(tilt, -1, 1))) * DEG, 0, 38, 25), near = .5 + .5 * dot(dir, o.from);
    const company = Math.max(0, ...(o.behind ?? []).map(b => { const c = -dot(b, dir), x = Math.acos(clamp(c, -1, 1)); return c > 0 ? bell(x, o.half * .75, o.half * 1.25, .15) : 0; }));
    const score = bell(phase, 78, 126, 20) ** 1.6 * clear * (.55 + .45 * across) * (.4 + .6 * open) * (.55 + .45 * near) * (.9 + .1 * company);
    if (!best || score > best.score) best = { dir, up, score, phase };
  }
  return best!;
}
export function reliefAbout(middle: Vector3, pole: Vector3, radiusM: number, height: (d: Vector3, cellM: number) => number, reachM: number, cells = 96): LocalRelief {
  const up = unit(middle), east = unit(Math.abs(dot(up, pole)) < .999 ? cross(pole, up) : cross([up[1], up[2], up[0]], up)), north = cross(up, east), zero = height(up, 2 * reachM / cells), halves = [reachM, 9 * reachM] as const; let high = 0;
  const h = halves.map(half => { const g = new Float32Array(cells * cells); for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) { const x = ((i + .5) / cells * 2 - 1) * half, y = ((j + .5) / cells * 2 - 1) * half; g[j * cells + i] = height(unit(add(add(up, east, x / radiusM), north, y / radiusM)), 2 * half / cells) - zero - (x * x + y * y) / (2 * radiusM); high = Math.max(high, g[j * cells + i]!); } return g; });
  return { cells, halves, h: [h[0]!, h[1]!], high, up, east, north, zero };
}
function at(r: Relief, x: number, y: number): number {
  const k = Math.max(Math.abs(x), Math.abs(y)) < r.halves[0] * .97 ? 0 : 1, n = r.cells, g = r.h[k]!, u = clamp((x / r.halves[k]! + 1) / 2 * n - .5, 0, n - 1.001), v = clamp((y / r.halves[k]! + 1) / 2 * n - .5, 0, n - 1.001), i = u | 0, j = v | 0, p = u - i, q = v - j, o = j * n + i;
  return (g[o]! * (1 - p) + g[o + 1]! * p) * (1 - q) + (g[o + n]! * (1 - p) + g[o + n + 1]! * p) * q;
}
const cellAt = (r: Relief, x: number, y: number) => 2 * (Math.max(Math.abs(x), Math.abs(y)) < r.halves[0] * .97 ? r.halves[0] : r.halves[1]) / r.cells;
function free(r: Relief, x: number, y: number, z: number, s: Vector3): boolean {
  let t = cellAt(r, x, y) * .7; for (let i = 0; i < 48; i++) { const px = x + s[0] * t, py = y + s[1] * t, pz = z + s[2] * t; if (pz > r.high || Math.abs(px) > r.halves[1] || Math.abs(py) > r.halves[1]) return true; const gap = pz - at(r, px, py); if (gap < 0) return false; t += Math.max(gap * .8, cellAt(r, px, py) * .6); }
  return true;
}
const DW = 48, DH = 30;
export function draft(r: Relief, eye: Vector3, heading: number, pitch: number, half: number, suns: readonly Sun[], air: number): Draft {
  const none = { form: 0, sunlit: 0, depth: 0, spread: 0, frame: 0, hour: 0, score: 0 }, main = suns[0]; if (!main) return none;
  const off = Math.abs(((Math.atan2(main.way[1], main.way[0]) * DEG - heading + 540) % 360) - 180), high = Math.asin(clamp(main.way[2], -1, 1)) * DEG; if (off > 140 || high > 38) return none;
  const a = heading / DEG, b = pitch / DEG, f: Vector3 = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)], right: Vector3 = [Math.sin(a), -Math.cos(a), 0], up = cross(right, f), tan = Math.tan(half), light = new Float32Array(DW * DH).fill(NaN), far = new Float32Array(DW * DH).fill(Infinity);
  const whole = suns.reduce((n, s) => n + s.light * Math.max(s.way[2], .02), 0), sky = Math.max(.06, air) * whole; let lit = 0, land = 0;
  for (let j = 0; j < DH; j++) for (let i = 0; i < DW; i++) {
    const x = ((i + .5) / DW * 2 - 1) * tan * DW / DH, y = (1 - (j + .5) / DH * 2) * tan, d = unit(add(add(f, right, x), up, y)); let t = 2, last = 0;
    for (let k = 0; k < 72; k++) {
      const px = eye[0] + d[0] * t, py = eye[1] + d[1] * t, pz = eye[2] + d[2] * t; if (pz > r.high && d[2] > 0 || Math.max(Math.abs(px), Math.abs(py)) > r.halves[1]) break; const gap = pz - at(r, px, py);
      if (gap < 0) {
        t -= last * .5; const qx = eye[0] + d[0] * t, qy = eye[1] + d[1] * t, c = cellAt(r, qx, qy) * .6, z = at(r, qx, qy), n = unit([(at(r, qx - c, qy) - at(r, qx + c, qy)) / (2 * c), (at(r, qx, qy - c) - at(r, qx, qy + c)) / (2 * c), 1]); let e = sky * (.5 + .5 * n[2]), first = false;
        for (const s of suns) { const m = dot(n, s.way); if (m > 0 && s.way[2] > -.05 && free(r, qx, qy, z + .3 * c, s.way)) { e += s.light * m; if (s === main) first = true; } }
        const o = j * DW + i; far[o] = t; light[o] = Math.log2(e / Math.max(whole, 1e-12)); land++; if (first) lit++; break;
      }
      last = Math.max(gap * .7, cellAt(r, px, py) * .35, t * .012); t += last;
    }
  }
  const share = land / (DW * DH); if (share < .12) return none;

  let form = 0, m = 0; for (let j = 2; j < DH - 2; j++) for (let i = 2; i < DW - 2; i++) { let s = 0, q = 0, n = 0; for (let v = -2; v < 3; v++) for (let u = -2; u < 3; u++) { const x = light[(j + v) * DW + i + u]!; if (x === x) { s += x; q += x * x; n++; } } if (n > 12) { form += Math.sqrt(Math.max(0, q / n - (s / n) ** 2)); m++; } }
  form = 1 - Math.exp(-(m ? form / m : 0) / .55);

  const seen = Array.from(far).map((x, i) => [x, light[i]!] as const).filter(x => x[0] < Infinity), d = seen.map(x => x[0]).sort((x, y) => x - y), D = d[Math.floor(.55 * d.length)]!, plane = [seen.filter(x => x[0] < .4 * D), seen.filter(x => x[0] >= .4 * D && x[0] < 2.5 * D), seen.filter(x => x[0] >= 2.5 * D)], mean = plane.map(p => p.length ? p.reduce((n, x) => n + x[1], 0) / p.length : NaN), room = plane.reduce((n, p) => n * Math.min(1, p.length / (.08 * DW * DH)), 1) ** (1 / 3), unlike = (x: number, y: number) => Number.isFinite(x - y) ? Math.min(1, Math.abs(x - y) / 1.2) : 0;
  const depth = Math.max(.1, room) * (.5 + .25 * unlike(mean[0]!, mean[1]!) + .25 * unlike(mean[1]!, mean[2]!)), all = seen.map(x => x[1]).sort((x, y) => x - y), stops = all[Math.floor(.95 * all.length)]! - all[Math.floor(.05 * all.length)]!;
  const o: Draft = { form, sunlit: bell(lit / land, .15, .6, .14), depth, spread: bell(stops, 2.2, 7, 1.2), frame: bell(share, .42, .74, .12), hour: bell(off, 48, 112, 28) * bell(high, 1.5, 24, 12), score: 0 };
  const w = { form: 1.4, sunlit: 1, depth: 1, spread: 1, frame: 1, hour: .8 } as const; let n = 0, s = 0; for (const k of Object.keys(w) as (keyof typeof w)[]) { n += w[k]; s += w[k] * Math.log(Math.max(o[k], .03)); } o.score = Math.exp(s / n); return o;
}
export function stand(g: Ground, n = 3): Stand[] {
  const r = g.relief ?? reliefAbout(g.near, g.pole, g.radiusM, g.height, g.reachM); let state = (g.seed >>> 0) % 2147483646 + 1; const rnd = () => (state = state * 48271 % 2147483647) / 2147483647, local = (v: Vector3): Vector3 => [dot(v, r.east), dot(v, r.north), dot(v, r.up)];

  const steps = 192, when: { t: number; suns: Sun[]; up: number }[] = [], sunsAt = (t: number) => g.suns(t).map(s => ({ way: local(s.way), light: s.light })), up = (s: readonly Sun[]) => s[0] ? Math.asin(clamp(s[0].way[2], -1, 1)) * DEG : -90, now = sunsAt(0);
  if (g.now || !Number.isFinite(g.dayS)) when.push({ t: 0, suns: now, up: up(now) });
  else { let before = up(now); for (let i = 1; i <= steps; i++) { const t = i / steps * g.dayS, s = sunsAt(t), u = up(s); for (const h of [5, 11, 20]) if ((before - h) * (u - h) <= 0 && before !== u) { const x = t - (u - h) / (u - before) * g.dayS / steps, q = sunsAt(x); when.push({ t: x, suns: q, up: up(q) }); } before = u; }
    if (!when.length) { let best = { t: 0, suns: now, up: up(now) }; for (let i = 0; i < steps; i++) { const s = sunsAt(i / steps * g.dayS), u = up(s); if (Math.abs(u - 12) < Math.abs(best.up - 12)) best = { t: i / steps * g.dayS, suns: s, up: u }; } when.push(best); } }

  const spots: Vector3[] = [[0, 0, 0]]; if (!g.fixed) { const all = Array.from({ length: 160 }, () => { const q = g.reachM * .8 * Math.sqrt(rnd()), a = 2 * Math.PI * rnd(), x = q * Math.cos(a), y = q * Math.sin(a), w = g.reachM * .08; return { p: [x, y, 0] as Vector3, v: at(r, x, y) - (at(r, x + w, y) + at(r, x - w, y) + at(r, x, y + w) + at(r, x, y - w)) / 4 }; }).sort((a, b) => b.v - a.v); for (const c of all) if (spots.length < 6 && spots.every(s => Math.hypot(s[0] - c.p[0], s[1] - c.p[1]) > .22 * g.reachM)) spots.push(c.p); }
  const lifts = g.lifts ?? [1.7], tried: Stand[] = [], ask = (spot: Vector3, w: (typeof when)[number], heading: number, pitch: number, lift: number) => { const z = at(r, spot[0], spot[1]) + lift, d = draft(r, [spot[0], spot[1], z], heading, pitch, g.half, w.suns, g.air), way = w.suns[0]!.way, off = Math.abs(((Math.atan2(way[1], way[0]) * DEG - heading + 540) % 360) - 180); tried.push({ wait: w.t, place: unit(add(add(r.up, r.east, spot[0] / g.radiusM), r.north, spot[1] / g.radiusM)), high: lift, heading: ((heading % 360) + 360) % 360, pitch, sunUp: w.up, sunOff: off, draft: d }); return d.score; };
  if (!when.some(w => w.suns.length)) return [];
  const some = when.filter(w => w.suns.length).slice(0, 6), jobs = spots.flatMap(s => some.flatMap(w => { const a = Math.atan2(w.suns[0]!.way[1], w.suns[0]!.way[0]) * DEG; return [-95, -50, 50, 95].flatMap(q => lifts.map(l => [s, w, a + q, l] as const)); }));
  while (jobs.length > 96) jobs.splice(Math.floor(rnd() * jobs.length), 1);
  for (const [s, w, a, l] of jobs) ask(s, w, a, l > 100 ? -11 : -4, l);
  const order = () => tried.sort((a, b) => b.draft.score - a.draft.score), first = order().slice(0, 4);
  for (const t of first) { const w = some.find(x => x.t === t.wait)!, d = t.place, x = dot(d, r.east) * g.radiusM / dot(d, r.up), y = dot(d, r.north) * g.radiusM / dot(d, r.up); for (const [q, p] of [[-14, 0], [14, 0], [0, -5], [0, 5]] as const) ask([x, y, 0], w, t.heading + q, t.pitch + p, t.high); }
  const out: Stand[] = []; for (const t of order()) { if (t.draft.score > 0 && out.every(o => o.wait !== t.wait || Math.abs(((o.heading - t.heading + 540) % 360) - 180) > 30 || Math.hypot(...add(o.place, t.place, -1)) * g.radiusM > .2 * g.reachM)) out.push(t); if (out.length === n) break; }
  return out;
}
export function lookOf(s: Stand, pole: Vector3): Vector3 { const up = s.place, east = unit(Math.abs(dot(up, pole)) < .999 ? cross(pole, up) : cross([up[1], up[2], up[0]], up)), north = cross(up, east), a = s.heading / DEG, b = s.pitch / DEG; return unit(add(add(up.map(x => x * Math.sin(b)) as Vector3, east, Math.cos(a) * Math.cos(b)), north, Math.sin(a) * Math.cos(b))); }
