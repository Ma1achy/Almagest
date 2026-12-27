/**
 * Curves that carry gas over a star like the Sun, for kinds/star/corona/curves.wgsl. From cloud/stars-look-3 (stars-look/threads.py) rule by rule; the chance is ours, as the study drew from NumPy's generator, so a seed
 * gives other curves of the same kind. Six numbers a point: place in radii, half width at 1/e, optical depth in the red hydrogen line for each length, and that times the light it sends out.
 */
import type { V3 } from '../../../core/light/sunlight';
import { starCanopy, starNetwork, type StarField } from '../noise';
import type { Draw } from '../../../makers/field/star/sun-groups';

export interface Curves { /** points of a curve */ points: number; data: Float32Array }
export interface CurveEye { /** radii, on the star's axes */ eye: V3; ahead: V3; right: V3; /** half the picture's diagonal, tangent */ half: number }
export interface SpiculeStar { /** Mm */ mm: number; /** height scale, Mm: 1 on the Sun */ spic: number; seed: number; super: number; hours: number }
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const sum = (...t: (readonly [number, V3])[]): V3 => [0, 1, 2].map(k => t.reduce((s, [w, v]) => s + w * v[k]!, 0)) as V3, clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const level = (m: V3): [V3, V3] => { const e = unit(cross(Math.abs(m[2]) < .9 ? [0, 0, 1] : [1, 0, 0], m)); return [e, cross(m, e)]; };
/** Jets in bushes along the network, in the strip round the edge that this eye sees. A bush shares a lean and fans outward; heights, ages and widths differ from jet to jet. Sizes from Pereira et al. 2012, as the study has them. */
export function spicules(star: SpiculeStar, cam: CurveEye, d: Draw, reach = .17, points = 14): Curves {
  const mm = star.mm / star.spic, D = Math.hypot(...cam.eye), near = unit(cam.eye), even = (a: number, b: number) => a + (b - a) * d.u(), logn = (mean: number, wide: number) => mean * Math.exp(wide * d.n());
  const tan = Math.acos(Math.min(1 / D, 1)), half = Math.atan(cam.half), a0 = sum([1, cam.ahead], [-dot(cam.ahead, near), near]), a = Math.hypot(...a0) > 1e-6 ? unit(a0) : cam.right, b = cross(near, a);
  const wide = half * D < 1 ? Math.min(Math.PI, D > 1.6 ? 1.3 * half * D : 1.3 * half * Math.sqrt(Math.max(D * D - 1, 1e-6)) + .03) : Math.PI, area = 4 * wide * reach * (D > 1.6 ? Math.sin(Math.max(tan, .1)) : 1), bushes = Math.floor(Math.min(area * mm * mm / 62, 60000));
  const p0 = unit(sum([Math.cos(tan), near], [Math.sin(tan), a])), e2 = cross(p0, b), out: number[] = [], all: V3 = [.06 * d.n(), .06 * d.n(), 0];
  for (let i = 0, found = 0; i < 5 * bushes && found < bushes; i++) {
    const th = tan + even(-reach, reach), az = even(-wide, wide), c = D > 1.6 ? sum([Math.cos(th), near], [Math.sin(th) * Math.cos(az), a], [Math.sin(th) * Math.sin(az), b]) : unit(sum([1, p0], [even(-reach, reach), e2], [az, b]));
    if (starNetwork(c, .2, star.seed, star.super, star.hours) <= d.u() * 1.05) continue;
    found++; const [e, f] = level(c), many = clamp(Math.trunc(logn(9, .7)), 2, 40), lean = [.19 * d.n() + all[0], .19 * d.n() + all[1]], size = logn(1, .35), high = logn(1, .22), glow = .18 * d.n();
    for (let j = 0; j < many; j++) {
      const q = [d.n(), d.n()], foot = unit(sum([1, c], [1.5 * size / mm * q[0]!, e], [1.5 * size / mm * q[1]!, f])), way = [0, 1].map(k => lean[k]! + .1 * q[k]! + .045 * d.n()), life = logn(.045, .4), turn = star.hours / life + d.u(), ph = turn - Math.floor(turn), falls = d.u() < .35;
      const grow = falls ? 4 * ph * (1 - ph) : Math.min(1, ph * 1.9), alive = falls ? 1 : clamp((1 - ph) / .35, 0, 1), tall = Math.exp(clamp(Math.log(4.6) + .34 * d.n(), 0, Math.log(9))) * high * clamp(grow, .05, 1), bend = [.016 * d.n(), .016 * d.n()], sway = d.u(), w0 = logn(.125, .28), deep = logn(1, .7) * alive * .95 / (w0 * 1.77 / mm), light = Math.exp(.34 * d.n() + glow);
      for (let n = 0; n < points; n++) {
        const u = n / (points - 1), z = u * tall, s = .17 * Math.sin(2 * Math.PI * (u * .9 + sway)) * u, off = [0, 1].map(k => (way[k]! * z + bend[k]! * z * z + s * q[k]!) / mm), P = sum([1 + z / mm, foot], [off[0]!, e], [off[1]!, f]), tau = deep * (1 - u * u) ** 1.3 * Math.exp(-.13 * z);
        out.push(P[0], P[1], P[2], w0 * (1 - .15 * u) / mm, tau, tau * (.062 + .050 * Math.exp(-z / 2.4)) * light);
      }
    }
  }
  return { points, data: Float32Array.from(out) };
}

const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** A smooth random function of two places, spread 1, with these lengths. */
function field2(d: Draw, sx: number, sz: number, k = 22) {
  const a = Array.from({ length: k }, () => [d.n() / sx, d.n() / sz, d.u() * 2 * Math.PI] as const), w = Math.sqrt(2 / k);
  return (x: number, z: number) => { let s = 0; for (const [p, q, r] of a) s += Math.cos(p * x + q * z + r); return w * s; };
}
/** A smooth random curve on 0 to 1, spread 1, with about k bends. */
function wave(d: Draw, k: number) {
  const a = Array.from({ length: k }, () => [d.n(), d.n()] as const); let all = 0; for (let j = 1; j <= k; j++) all += j ** -1.4;
  return (u: number) => { let s = 0; for (let j = 1; j <= k; j++) s += (a[j - 1]![0] * Math.cos(Math.PI * j * u) + a[j - 1]![1] * Math.sin(Math.PI * j * u)) / j ** .7; return s / Math.sqrt(all); };
}
export interface Curtain { mid: V3; along: V3; /** Mm */ length?: number; height?: number; thick?: number; threads?: number; points?: number; depth?: number; feet?: number }
/**
 * A quiet prominence (chromo.py, `prominence`): gas in dips of a nearly level field that stack up, so the sheet looks like thin threads that hang and drain. Feet stand between bubbles that push up from below;
 * threads bend round a bubble and crowd into its bright rim; plumes rise out of it. One thread in 260 more shows the field itself, as shallow dips strung near the top.
 */
export function curtain(star: Pick<SpiculeStar, 'mm' | 'hours'>, c: Curtain, d: Draw): Curves {
  const { length = 150, height = 42, thick = 2.6, threads: n = 11000, points: m = 72, depth = 1, feet: nf = 5 } = c, mm = star.mm, t = star.hours * 3.6, even = (a: number, b: number) => a + (b - a) * d.u(), logn = (mean: number, wide: number) => mean * Math.exp(wide * d.n());
  const mid = unit(c.mid), ax = unit(sum([1, c.along], [-dot(c.along, mid), mid])), sd = cross(mid, ax), hl = length / 2, feet = Array.from({ length: nf }, (_, i) => (-.86 + 1.72 * i / (nf - 1)) * hl + .045 * length * d.n()).sort((a, b) => a - b), fw = feet.map(() => even(2.2, 5.5));
  const bubbles = feet.slice(1).map((f, i) => { const gap = f - feet[i]!; return { x: (f + feet[i]!) / 2 + .06 * d.n() * gap, r: clamp(gap * even(.20, .46), 3, 15) * (d.u() < .55 ? 1 : .35), flat: even(.95, 1.7), lean: .35 * d.n(),
    plumes: Array.from({ length: 1 + Math.floor(3 * d.u()) }, () => { const per = even(8, 15) / 60, turn = star.hours / per + d.u(); return { age: turn - Math.floor(turn), from: even(-.55, .55), wide: even(.9, 2.3), bend: even(4, 8), phase: d.u() * 6 }; }) }; });
  const lump = field2(d, 4.5, 4.5), top1 = field2(d, 20, 1e9), top2 = field2(d, 6.5, 1e9), top3 = field2(d, 2.2, 1e9), slow = field2(d, 24, 34), mids = field2(d, 9, 17), tiny = field2(d, 3.2, 8), patch = field2(d, 15, 13), patch2 = field2(d, 4.5, 8.5), occ = field2(d, 1.7, 11), fold = field2(d, 30, 60), fold2 = field2(d, 11, 40), fold3 = field2(d, 30, 60);
  const crest = (x: number) => height * clamp(.56 + .23 * top1(x, 0) + .09 * top2(x, 0) + .035 * top3(x, 0), .14, 1.12) * Math.sqrt(clamp(1 - (Math.abs(x) / hl) ** 3.5, 0, 1)), rag = (x: number, z: number) => 1 + .16 * lump(x, z);
  const knots = Array.from({ length: 320 }, () => ({ at: even(-hl, hl), weight: logn(1, .9), wide: logn(1, .8) })), all = knots.reduce((s, k) => s + k.weight, 0), pick = () => { let r = d.u() * all; for (const k of knots) { r -= k.weight; if (r <= 0) return k; } return knots[319]!; };
  const extra = Math.floor(n / 260), out = new Float32Array((n + extra) * m * 6); let at = 0;
  const put = (x: number, y: number, z: number, wide: number, tau: number, light: number) => {
    const p = unit(sum([1, mid], [x / mm, ax], [y / mm, sd])), r = 1 + Math.max(z, .02) / mm, w = wide / mm, em = tau / (w * 1.7725), high = 1 + Math.max(z, 0) / mm;
    out.set([p[0] * r, p[1] * r, p[2] * r, w, em, em * .165 * .5 * (1 - Math.sqrt(Math.max(1 - 1 / (high * high), 0))) * light], at); at += 6;        // light scattered from below: a share of the disc's line light that falls with height
  };
  for (let i = 0; i < n; i++) {
    const k = pick(), x0 = clamp(k.at + .5 * d.n() * k.wide, -hl * .985, hl * .985), hx = crest(x0), f = feet.reduce((b, v, j) => Math.abs(x0 - v) < Math.abs(x0 - feet[b]!) ? j : b, 0), near = Math.exp(-(((x0 - feet[f]!) / (1.6 * fw[f]!)) ** 2)), down = d.u() < near * .9 + .06;
    const h0 = hx * d.u() ** .42, lo = Math.max(down ? 0 : Math.min(h0 * even(.1, .85), h0 - 2.5), 0), hi = Math.max(h0, lo + 2.5), stand = .42 * d.n() * fw[f]!, own = wave(d, 5), y0 = d.n() * thick, slip = [3.2, 5, 9, 1.7].map(l => ({ l: logn(l, .3), p: d.u() * 2 * Math.PI })), bright = .85 * d.n(), shift = 3 * d.n(), w0 = logn(.34, .5), bulge = even(.5, 2), bp = d.u(), source = .34 * d.n();
    for (let j = 0; j < m; j++) {
      const u = j / (m - 1), z = lo + (hi - lo) * u; let x = x0;
      x += (feet[f]! + stand - x) * clamp(1 - z / (9 + 6 * near), 0, 1) ** 1.6 * clamp(1.15 - Math.abs(x0 - feet[f]!) / 16, 0, 1) * .85;
      for (const b of bubbles) { const q = x - b.x - b.lean * z, a = Math.abs(q), r = b.r * rag(x, z); x += (q < 0 ? -1 : 1) * (Math.sqrt(a * a + Math.max(r * r - (z * b.flat) ** 2, 0)) - a) * Math.exp(-((a / b.r) ** 2) * 1.1) * .85; }
      x += 2.6 * (slow(x, z) - slow(x, 0)) + mids(x, z) + .28 * tiny(x, z) + .30 * own(u) * u;
      const y = y0 * (.35 + .65 * clamp(z / 14, 0, 1)) + fold(x, z) * .055 * length + fold2(x, z) * 1.6, s = z + 10 * t, knot = slip.reduce((v, q) => v + Math.cos(2 * Math.PI * s / q.l + q.p), 0) / Math.SQRT2;
      let lit = Math.exp(.95 * patch(x, z) + .62 * patch2(x, z) + .75 * knot + bright - 1.05) / (1 + Math.exp(-3.2 * (occ(x + shift, z) + .35 * patch(x, z) + .25)));
      for (const b of bubbles) {
        const rim = Math.hypot(x - b.x - b.lean * z, z * b.flat) / (b.r * rag(x, z)); lit *= (.04 + .96 * smooth(.80, 1.02, rim)) * (1 + .9 * Math.exp(-(((rim - 1.08) / .10) ** 2)) * clamp(.5 + .8 * lump(x + 9, z), 0, 1.6));
        for (const p of b.plumes) { const px = b.x + p.from * b.r, z0 = Math.sqrt(Math.max(b.r ** 2 - (px - b.x) ** 2, 0)), zt = z0 + 17 * p.age, path = px + 1.3 * Math.sin(z / p.bend + p.phase), head = Math.exp(-(((x - path) / (1.7 * p.wide)) ** 2 + ((z - zt) / (1.4 * p.wide)) ** 2)), stem = z < zt && z > z0 - 2 ? Math.exp(-(((x - path) / p.wide) ** 2)) : 0; lit *= 1 - .93 * Math.max(stem, head) * Math.sqrt(Math.sin(Math.PI * Math.min(p.age * 1.2 + .12, 1))); }
      }
      const ends = clamp((1 - u) / .16, 0, 1) * (down ? 1 : clamp(u / .16, 0, 1)), edge = clamp((hx * 1.02 - z) / (.10 * height), 0, 1) ** .7;
      put(x, y, z, w0 * (1 + .30 * Math.sin(2 * Math.PI * (u * bulge + bp))) / 1.665, depth * .115 * lit * ends * edge, Math.exp(source + .22 * patch2(x, z + 7)));
    }
  }
  for (let i = 0; i < extra; i++) {
    const x0 = even(-.85 * hl, .85 * hl), h = crest(x0) * even(.45, 1.02), span = logn(15, .45), own = wave(d, 3), knot = wave(d, 6), y0 = d.n() * thick, bright = -.4 + .7 * d.n(), w0 = logn(.34, .3) / 1.665, source = Math.exp(.34 * d.n());
    for (let j = 0; j < m; j++) {
      const u = j / (m - 1), v = u * 2 - 1, x = x0 + span * v, z = h + (.10 * span + 1) * (v * v - .3) + .4 * mids(x, h) + .35 * own(u), clear = bubbles.every(b => Math.hypot(x - b.x, z * .92) / b.r > 1.1);
      put(x, y0 + fold3(x, z), z, w0, clear ? depth * .05 * Math.exp(.8 * patch(x, z) + .55 * knot(u) + bright) * (1 - v * v) ** 1.2 * clamp((crest(x) * 1.08 - z) / 4, 0, 1) : 0, source);
    }
  }
  return { points: m, data: out };
}

export interface FibrilEye extends CurveEye { up: V3; /** half the picture's sides, tangents */ wide: number; high: number }
/**
 * Dark low threads rooted in the bright network (chromo.py, `fibrils`). A root is a clump of field where supergranules meet; its fibrils leave it like petals and bend into the canopy's field. `per`: roots over
 * a square Mm of network; `most`: fibrils in all. Lengths 2 to 12 Mm, 260 km wide.
 */
export function fibrils(star: SpiculeStar & { net: number; field: StarField }, cam: FibrilEye, d: Draw, per = .38, points = 16, most = 150000): Curves {
  const mm = star.mm, D = Math.hypot(...cam.eye), near = unit(cam.eye), [e0, f0] = level(near), least = D > 1 ? 1 / D : -1, even = (a: number, b: number) => a + (b - a) * d.u(), logn = (mean: number, wide: number) => mean * Math.exp(wide * d.n()), h0 = .0045 * 696 / mm;
  const low = (p: V3) => unit(starCanopy(star.field, p, h0, star.seed, star.super, star.net));
  // Even places on the part of the sphere this eye sees; how many of them lie in the picture and on the network says how many roots there are.
  const tries = 240000, roots: V3[] = []; let on = 0;
  for (let i = 0; i < tries; i++) {
    const c = even(least, 1), a = even(0, 2 * Math.PI), s = Math.sqrt(1 - c * c), p = sum([c, near], [s * Math.cos(a), e0], [s * Math.sin(a), f0]), w = sum([1, p], [-1, cam.eye]), z = dot(w, cam.ahead);
    if (Math.abs(dot(w, cam.right)) >= z * cam.wide * 1.06 || Math.abs(dot(w, cam.up)) >= z * cam.high * 1.06) continue;
    if (starNetwork(p, .17, star.seed, star.super, star.hours) > .35 + .5 * d.u()) { on++; roots.push(p); }
  }
  const area = 2 * Math.PI * (1 - least) * on / tries, n = Math.floor(Math.min(area * mm * mm * per, 9000));
  // More roots than places found: the found ones serve again, moved by less than the distance between them.
  const step = Math.sqrt(area / Math.max(on, 1)), root = Array.from({ length: on ? n : 0 }, (_, i): V3 => { const p = roots[i % on]!; if (i < on) return p; const [e, f] = level(p); return unit(sum([1, p], [step * even(-.5, .5), e], [step * even(-.5, .5), f])); });
  const many = root.map(() => clamp(Math.trunc(logn(11, .7)), 3, 60)), all = many.reduce((a, b) => a + b, 0), keep = Math.min(1, most / Math.max(all, 1)), out: number[] = [];
  root.forEach((c, i) => {
    const [e, f] = level(c), way = low(c), ca = Math.atan2(dot(way, f), dot(way, e)), fan = logn(.75, .4), size = logn(1, .25);
    for (let j = Math.max(1, Math.trunc(many[i]! * keep)); j > 0; j--) {
      const a = ca + d.n() * fan + (d.u() < .32 ? Math.PI : 0), length = clamp(logn(5.6, .45) * size, 1.6, 17) / mm, ds = length / (points - 1), bend = .10 * d.n(), rise = logn(.8, .45), arch = d.u() < .85, own = wave(d, 4), life = logn(.09, .4), turn = star.hours / life + d.u(), alive = Math.sin(Math.PI * (turn - Math.floor(turn))) ** .6, w0 = logn(.27, .30), deep = .42 * alive * Math.exp(-.25 + .7 * d.n()), light = .15 * d.n();
      let g = sum([Math.cos(a), e], [Math.sin(a), f]), q = unit(sum([1, c], [even(.1, 1.1) / mm, g])), b: V3 = g;
      for (let k = 0; k < points; k++) {
        const u = k / (points - 1), h = (arch ? rise * Math.sin(Math.PI * Math.min(u, .96)) ** .8 : rise * 1.5 * u) + .12, r = 1 + h / mm, w = w0 * (1.05 - .45 * u) / 1.665 / mm, em = deep * Math.exp(.35 * own(u)) * clamp(u / .10, 0, 1) * clamp((1 - u) / .45, 0, 1) / (w * 1.7725);
        out.push(q[0] * r, q[1] * r, q[2] * r, w, em, em * .070 * Math.exp(light + .30 * Math.exp(-u / .13)));
        if (k % 3 === 0) { b = low(q); if (dot(b, g) < 0) b = [-b[0], -b[1], -b[2]]; }
        g = unit(sum([1, g], [.16, b], [bend * .35, cross(q, g)])); g = unit(sum([1, g], [-dot(q, g), q])); q = unit(sum([1, q], [ds, g]));
      }
    }
  });
  return { points, data: Float32Array.from(out) };
}
