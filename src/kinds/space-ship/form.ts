/**
 * The ship laid out along its push, z. What is hot and deadly sits at one end, those aboard at the other, cold tanks and coolers between, all in the shadow of one shield. The
 * cabins stand on three arms and turn, so that their floors have weight. Forms and measures: ship.rs, kit.rs and grow.rs on cloud/spacecraft b4b2229cd, for builders who bolt.
 */
import type { Made } from '../../engine/kind';
import type { V3 } from '../../core/matter-types';
import { box, dish, port, tank, window } from '../../makers/craft/parts';
import { assembled, body, madeAt } from '../../makers/craft/pieces';
import { Chance, HERE, Solid, TAU, add, at, face, joined, long, mix, on, round, sub, times, way, type Frame3, type Profile } from '../../makers/craft/solid';
import { K } from '../../makers/craft/stuff';
import { work, type Ship } from './work';

const X: V3 = [1, 0, 0], Z: V3 = [0, 0, 1];
/** The next number of like parts that goes with three, or with an even count of sides. */
const even = (n: number, sides: number) => (sides === 3 ? [1, 3, 6, 7, 12, 19, 37] : [1, 2, 3, 4, 5, 7, 9]).find(k => k >= n) ?? 37;
/** Mouth and throat of a bell in empty space, m, for its push, its chamber at 70 bar and a mouth 220 times as wide as the throat. */
const bell = (pushN: number) => { const rt = Math.sqrt(pushN / (1.85 * 7e6) / Math.PI); return { rt, re: rt * Math.sqrt(220) }; };
/** Radius of a disc round n bells of radius 1. */
const packs = (n: number) => n === 1 ? 1 : n === 2 ? 2 : n === 3 ? 2.155 : n === 4 ? 2.414 : 3;
const engineHigh = (re: number, rt: number) => { const l = 2.75 * (re - rt), top = l + rt * 3.5, rr = Math.max(1.62 * rt * 2, 0.45); return { l, top, rr, high: top + rt + rr * 3.8 }; };

/** Where everything goes, m along z and out from it. */
export function plan(s: Ship) {
  const w = work(s), beam = 0.35 * Math.cbrt(w.startKg / 1000) * 0.55 + 0.6, bells = Math.min(even(Math.max(w.pushN / 1.1e5, 1), s.sides), 7), { re, rt } = bell(w.pushN / bells), { high } = engineHigh(re, rt), shield = re * packs(bells) * 1.15;
  const z1 = high + 0.45 * shield, slope = Math.min(Math.max((w.armM * 0.5 - shield) / (shield * 14), 0.02), 0.22), finR = shield * 0.85, fins = Math.max(Math.min(s.sides, 4), 2), each = w.coolerM2 / fins, finLong = (-finR + Math.sqrt(finR * finR + 2 * slope * each)) / slope, finZ = z1 + shield * 0.4;
  const zTank = z1 + Math.max(finLong + shield * 0.64, beam * 2), rTank = 4.2, whole = Math.max(w.fuelM3 / (Math.PI * rTank ** 2), 2.2 * rTank), most = 6.5 * rTank, some = Math.ceil(whole / most), tanks = some > 1 ? Math.max(even(some, s.sides), 3) : 1, tankLong = Math.max(whole / tanks, 1.6 * rTank) + rTank * 0.9;
  const tankRing = tanks % 2 === 1 && tanks > 3 ? tanks - 1 : tanks, tankOut = tanks > 1 ? Math.max(rTank / Math.sin(Math.PI / tankRing), beam * 0.75 + rTank) * 1.03 : 0;
  const zGoods = zTank + (tanks !== tankRing ? 2.05 : 1) * tankLong + beam * 2, crate = s.loadKg > 2000 ? Math.max(Math.cbrt(s.loadKg / 250 / (s.sides * 2)), 1) : 0, zHome = zGoods + crate * 3.6;
  const pods = s.sides % 2 === 1 ? s.sides : 2, podR = Math.max(Math.cbrt(s.crew * 60 / pods / (Math.PI * 2.4)), 1.955), podLong = 2.4 * podR, zPods = zHome + beam * 0.4 + podR * 1.4, top = zPods + podR * 1.3, dishR = Math.min(Math.max(0.9 * Math.cbrt(w.startKg / 1e5), 0.8), 30);
  return { w, beam, bells, re, rt, high, shield, z1, slope, finR, fins, finLong, finZ, zTank, rTank, tanks, tankRing, tankLong, tankOut, zGoods, crate, zHome, pods, podR, podLong, zPods, top, dishR };
}
type Plan = ReturnType<typeof plan>;
const tankFrames = (p: Plan): Frame3[] => Array.from({ length: p.tanks }, (_, i) => at(p.tanks === 1 ? [0, 0, p.zTank] : i === p.tankRing ? [0, 0, p.zTank + p.tankLong * 1.02] : add([0, 0, p.zTank], round(TAU * i / p.tankRing), p.tankOut)));
const podFrames = (p: Plan): Frame3[] => Array.from({ length: p.pods }, (_, i) => { const c = round(TAU * i / p.pods); return face(add([0, 0, p.zPods], c, p.w.armM - p.podLong * 0.82), c, Z); });

export const MESHES = ['drive', 'stores', 'home'] as const;
/** The mesh of the cabins, which turn. */
export const HOME = 3;
export function parts(s: Ship) {
  const p = plan(s), drum = (z0: number, z1: number, r: number, k: number) => body(at([0, 0, (z0 + z1) / 2]), [2 * r, 2 * r, z1 - z0], k, true), box = (t: Frame3, size: V3, k: number) => body(t, size, k), wide = p.finR * 1.22 + p.slope * p.finLong, arm = p.w.armM - p.podLong * 0.85;
  const still = [
    drum(0, p.high, p.shield * 0.75, K.bell), drum(p.high, p.z1, p.shield, K.dark),
    ...Array.from({ length: p.fins }, (_, i) => { const c = round(0.4 + TAU * i / p.fins); return box(face(add([0, 0, p.finZ + p.finLong / 2], c, wide / 2), Z, c), [wide * 0.8, 0.05, p.finLong], K.hot); }),
    drum(p.z1, p.top, p.beam * 0.35, K.alu), ...tankFrames(p).map(t => body(joined(t, at([0, 0, p.tankLong / 2])), [2 * p.rTank, 2 * p.rTank, p.tankLong * 0.93], K.blanket, true)),
    ...p.crate ? [drum(p.zGoods, p.zHome, p.beam * 0.55 + p.crate, K.white)] : [],
  ], turning = podFrames(p).flatMap((t, i) => [body(joined(t, at([0, 0, p.podLong / 2])), [2 * p.podR, 2 * p.podR, p.podLong * 0.9], K.blanket, true), box(face([Math.cos(TAU * i / p.pods) * arm / 2, Math.sin(TAU * i / p.pods) * arm / 2, p.zPods], round(TAU * i / p.pods), Z), [1.2, 1.2, arm], K.blanket)]);
  // What turns is held by a ball about the axis: it is as large at every moment.
  const homeR = Math.hypot(p.w.armM + 0.18 * p.podLong + 0.6, p.podR * 1.4 + 0.4), zMid = (p.zTank + p.zHome) / 2 - p.beam, goodsR = p.crate ? p.beam * 0.55 + p.crate * 1.4 : 0, storesR = Math.hypot((p.zHome - p.zTank) / 2 + p.beam + 1, Math.max(p.tankOut + p.rTank * 1.15, goodsR + 0.6, p.beam * 0.8 + p.dishR * 2.8)), driveR = Math.hypot(p.zTank / 2 + 0.6, Math.max(wide, p.shield * 1.06) + 0.3);
  const all: V3 = [0, 0, p.top / 2], reach = Math.max(p.zPods - all[2] + homeR, all[2] + driveR);
  return assembled([{ mesh: 0, at: all, reachM: reach, pieces: still }, { mesh: 0, at: [0, 0, p.zPods], reachM: homeR, pieces: turning.map(q => ({ ...q, turns: true })) },
    { mesh: 1, at: [0, 0, p.zTank / 2], reachM: driveR, pieces: [madeAt(HERE)] }, { mesh: 2, at: [0, 0, zMid], reachM: Math.max(storesR, p.top - zMid + p.beam), pieces: [madeAt(HERE)] }, { mesh: HOME, at: [0, 0, p.zPods], reachM: homeR, pieces: [{ ...madeAt(HERE), turns: true }] }]);
}

/** A reactor with its bell: the mouth at the frame's origin, the gas leaves along -z. */
function engine(m: Solid, t: Frame3, re: number, rt: number): void {
  const { l, top, rr } = engineHigh(re, rt), a0 = Math.tan(36 * Math.PI / 180), a1 = Math.tan(9 * Math.PI / 180), cx = (re - rt - l * a1) / (a0 - a1), cy = rt + cx * a0, n = 26, rc = 1.62 * rt, P = (d: V3, r: number, z: number): V3 => on(t, add([0, 0, z], d, r));
  // The wall leaves the throat steeply and ends nearly straight.
  const p: (readonly [number, number])[] = Array.from({ length: n + 1 }, (_, i) => { const u = 1 - i / n, x = 2 * u * (1 - u) * cx + u * u * l; return [(1 - u) ** 2 * rt + 2 * u * (1 - u) * cy + u * u * re, l - x] as const; });
  for (let i = 1; i <= 8; i++) { const u = i / 8; p.push([mix(rt, rc, u * u * (3 - 2 * u)), l + rt * 1.5 * u]); }
  p.push([rc, top]);
  const c = Math.floor(n * 0.62), ringAt = (z: number) => joined(t, at([0, 0, z]));
  m.turned(t, p.slice(0, c + 1), 64, 0, TAU, 1, K.niobium); m.turned(t, p.slice(c), 64, 0, TAU, 1, K.bell); m.ring(ringAt(p[c]![1]), p[c]![0] * 1.01, re * 0.02, 64, 8, K.steel);
  m.turned(t, p.slice(0, n).reverse().map(q => [q[0] * 0.985 - 0.002, q[1]] as const), 64, 0, TAU, 1, K.niobium); m.ring(t, re, re * 0.016, 64, 8, K.steel);
  m.turned(ringAt(top), [[rc * 1.18, -rt * 0.25], [rc * 1.18, rt * 0.1], [rc * 1.05, rt * 0.35], [rc * 0.6, rt * 0.75], [rc * 0.25, rt * 0.9]], 40, 0, TAU, 0.5, K.steel);
  for (let i = 0; i < 28; i++) { const d = round(TAU * i / 28); m.rod(P(d, rc * 1.12, top + rt * 0.1), P(d, rc * 1.12, top + rt * 0.2), rt * 0.045, 6, K.steel); }
  m.block(ringAt(top + rt * 1.25), [rt * 0.9, rt * 0.9, rt * 0.8], rt * 0.1, K.steel);
  const z = top + rt;
  m.turned(t, [[rc, z - rr * 0.4], [rr, z], [rr, z + rr * 2.6], [rr * 0.72, z + rr * 2.75], [rr * 0.72, z + rr * 3.5], [rr * 0.3, z + rr * 3.7]], 48, 0, TAU, 0.4, K.steel);
  for (let i = 0; i < 12; i++) { const d = round(TAU * i / 12); m.rod(P(d, rr * 1.02, z + 0.1), P(d, rr * 1.02, z + rr * 2.55), rr * 0.12, 12, K.white); m.rod(P(d, rr * 1.02, z + rr * 2.55), P(d, rr * 0.714, z + rr * 3.3), rr * 0.035, 6, K.steel); }
}
/** Plates that widen with distance, so that they never leave the shield's shadow. */
function coolers(m: Solid, p: Plan): void {
  const { finR: r0, finLong: l, slope, finZ: z0 } = p, inner = r0 * 0.22, rows = Math.min(Math.max(Math.ceil(l / (r0 * 0.9)), 2), 40);
  for (let i = 0; i < p.fins; i++) {
    const c = round(0.4 + TAU * i / p.fins), y: V3 = [-c[1], c[0], 0], q = (x: number, z: number, s: number): V3 => add(add([0, 0, z0 + z], c, x), y, s * 0.012 * r0);
    for (let k = 0; k < rows; k++) {
      const u = l * k / rows, w = l * (k + 1) / rows, e = (w - u) * 0.02, r1 = inner + r0 + slope * (u + e), r2 = inner + r0 + slope * (w - e);
      m.own = (k * 0.618 + i * 0.3) % 1;
      // The face on the side of +y runs round the other way.
      const f = (s: number): [V3, V3, V3, V3] => [q(inner, u + e, s), q(r1, u + e, s), q(r2, w - e, s), q(inner, w - e, s)], b = f(-1), a = f(1); m.quad(b[0], b[1], b[2], b[3], K.hot); m.quad(a[3], a[2], a[1], a[0], K.hot); m.own = 0.5;
      m.tube(q(inner, u, 0), q(r1, u, 0), 0.022 * r0, 8, K.alu); m.tube(q(r1, u + e, 0), q(r2, w - e, 0), 0.012 * r0, 6, K.alu);
    }
    for (const x of [inner * 1.05, inner * 1.6]) m.tube(q(x, 0, 0), q(x, l, 0), 0.02 * r0, 8, K.steel);
  }
}
/** The lattice that carries everything, with a fuel pipe and a covered cable in it. */
function spine(m: Solid, z0: number, z1: number, w: number): void {
  if (z1 - z0 < 0.2 * w) return;
  m.truss([0, 0, z0], [0, 0, z1], w, Math.min(Math.max(Math.round((z1 - z0) / (w * 1.05)), 1), 160), w * 0.024, X, K.alu);
  m.rod([w * 0.2, w * 0.1, z0], [w * 0.2, w * 0.1, z1], w * 0.05, 10, K.steel); m.rod([-w * 0.2, w * 0.15, z0], [-w * 0.2, w * 0.15, z1], w * 0.035, 10, K.blanket);
}
/** A soft room blown up round a stiff core, with its straps, windows and a port. */
function pod(m: Solid, t: Frame3, r: number, l: number, sides: number): void {
  const e = Math.min(r * 0.62, l * 0.4), p: (readonly [number, number])[] = [[r * 0.34, 0]], across = (a: number) => mix(r * 0.34, r, Math.sin(a) ** 0.8);
  for (let i = 0; i <= 10; i++) { const a = Math.PI / 2 * i / 10; p.push([across(a), e * (1 - Math.cos(a))]); }
  for (let i = 10; i >= 0; i--) { const a = Math.PI / 2 * i / 10; p.push([across(a), l - e * (1 - Math.cos(a))]); }
  p.push([r * 0.34, l]); m.turned(t, p as Profile, 96, 0, TAU, 0.8, K.blanket);
  // Straps lie 3 cm proud: no more of them than can be told from the cover.
  if (m.off < 0.03) for (let k = 0; k < 24; k++) { const c = round(TAU * k / 24); for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i]!, p[i + 1]!]; m.beam(on(t, add([0, 0, a[1]], c, a[0] + 0.02)), on(t, add([0, 0, b[1]], c, b[0] + 0.02)), 0.09, 0.02, way(t, c), K.white); } }
  if (m.off < 0.03) for (let k = 1; k < 6; k++) { const z = mix(e, l - e, k / 6); m.turned(t, [[r * 1.001, z - 0.05], [r * 1.006, z - 0.045], [r * 1.006, z + 0.045], [r * 1.001, z + 0.05]], 96, 0, TAU, 0.3, K.white); }
  for (let i = 0, n = Math.max(sides, 3) + 1; i < n; i++) { const c = round(TAU * i / n + 0.3); window(m, joined(t, face(add([0, 0, l * 0.55], c, r * 1.01), c, Z)), Math.min(Math.max(r * 0.1, 0.16), 0.6), 1.9); }
  port(m, joined(t, at([0, 0, l + 0.12])), Math.min(Math.max(r * 0.3, 0.4), 1.6));
}

export function build(s: Ship, name: string, off: number): Made { const m = new Solid(off); draw(m, s, name); return m.made(); }
export function draw(m: Solid, s: Ship, name: string): void {
  const p = plan(s), { beam: w } = p;
  switch (name) {
    case 'drive': {
      const spots: V3[] = p.bells === 1 ? [[0, 0, 0]] : Array.from({ length: p.bells }, (_, i) => times(round(Math.PI / 2 + TAU * i / p.bells), Math.max(p.re * 1.15 * 1.06 / Math.sin(Math.PI / p.bells), Math.min(p.re * packs(p.bells) * 1.3 - p.re * 1.15 * 0.85, p.re * 1.15 * 4.2))));
      for (const q of spots) engine(m, at(q), p.re, p.rt);
      m.turned(HERE, [[0, p.high], [p.shield, p.high], [p.shield * 1.06, p.high + 0.2 * p.shield], [p.shield * 1.06, p.high + 0.42 * p.shield], [0, p.high + 0.45 * p.shield]], 64, 0, TAU, 0.4, K.dark);
      coolers(m, p); spine(m, p.z1, p.zTank, w); break;
    }
    case 'stores': {
      spine(m, p.zTank, p.zGoods, w);
      tankFrames(p).forEach((t, i) => {
        tank(m, t, p.rTank, p.tankLong, K.blanket);
        if (p.tanks === 1 || i === p.tankRing) return;
        const a = TAU * i / p.tankRing, c = round(a);
        for (const e of [0.2, 0.8]) {
          m.rod(add([0, 0, p.zTank + p.tankLong * e], c, w * 0.4), add(on(t, [0, 0, p.tankLong * e]), c, -p.rTank * 0.95), 0.1 * w, 10, K.alu);
          for (const g of [-1, 1]) m.rod(add([0, 0, p.zTank + p.tankLong * (e + 0.06 * g)], c, w * 0.4), add(on(t, [0, 0, p.tankLong * e]), round(a + 0.3 * g), -p.rTank * 0.9), 0.05 * w, 8, K.alu);
        }
      });
      for (let k = 0; p.crate && k < 2; k++) for (let i = 0; i < s.sides; i++) { const c = round(TAU * (i + 0.5) / s.sides); box(m, face(add([0, 0, p.zGoods + p.crate * (0.8 + 1.75 * k)], c, w * 0.55 + p.crate * 0.62), c, Z), [p.crate * 1.55, p.crate * 1.15, p.crate], new Chance(s.seed + i, 20 + k)); }
      if (p.crate) spine(m, p.zGoods, p.zHome, w);
      spine(m, p.zHome, p.top, w * 0.8);
      for (const a of [0.9, 0.9 + Math.PI]) { const c = round(a), b = add([0, 0, p.zGoods - w * 0.4], c, w * 0.5), e = add([0, 0, p.zGoods + p.dishR * 0.5], c, w * 0.8 + p.dishR * 1.6); m.rod(b, e, 0.05 * p.dishR, 10, K.alu); dish(m, face(add(e, Z, p.dishR * 0.4), [0.3, -0.2, 1], c), p.dishR); }
      break;
    }
    case 'home': {
      podFrames(p).forEach((t, i) => {
        const c = round(TAU * i / p.pods), a = add([0, 0, p.zPods], c, w * 0.6), b = add([0, 0, p.zPods], c, p.w.armM - p.podLong * 0.85); pod(m, t, p.podR, p.podLong, s.sides);
        m.truss(a, b, w * 0.62, Math.floor(Math.max(long(sub(b, a)) / (w * 0.75), 2)), w * 0.018, Z, K.alu); m.rod(a, b, 0.7 * 0.62, 24, K.blanket);
        for (const g of [-1, 1]) m.tube([0, 0, p.zPods + g * w * 2.2], b, 0.025, 6, K.alu);
      });
      m.turned(HERE, [[w * 0.6, p.zPods - p.podR], [w, p.zPods - p.podR * 0.8], [w, p.zPods + p.podR * 0.8], [w * 0.6, p.zPods + p.podR]], 48, 0, TAU, 0.4, K.white); break;
    }
    default: throw new Error(`No part '${name}' of a ship`);
  }
}
