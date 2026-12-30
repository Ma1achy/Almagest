// source: cloud/buildings 18d744f11 buildings/boat/boats.ts
import { aboard, massOf, skinLoad, type Load } from './loads';
import { type Hands, type Vector3, Rand, TAU, add, cross, lerp, mix, noise, scale, smooth, unit, wall } from '../../architecture/buildings/solid.ts';
import { painted } from '../../architecture/buildings/matter.ts';
import { type Lines, type Skin, body, deck, halfAt, planked, railZ, skin, waterline } from '../../architecture/buildings/hull.ts';
import { type Body, type Mass, type Pose, rest, total, wetted } from './float.ts';
import { type Set, type Wind, apparent, rope, sail, trim } from './rig.ts';
export interface Sail { corners: [Vector3, Vector3, Vector3, Vector3]; area: number; ce: Vector3 }
export interface Boat {
  name: string; lines: Lines; body: Body; mass: Mass[]; pose: Pose & { sinks: boolean; GM: number; mass: number };
  draught: number; freeboard: number; make: (H: Hands, o: Make) => void; canvas: number; ce: number;
  side: { above: number; below: number; windage: number; keel: number }; why: string[];
  fittings(): readonly Load[];
  halfWidthM?: (xM: number, zM: number) => number;
  outline: (p: Pose) => [number, number][]; cruise: number;
}
export interface Make { wind: Wind; t: number; lost: number; ribsLost: number; seed: number; set?: number }
const P = (n: string, c: Vector3, w = 0.25, b = 'pine') => painted(b, n, c, { worn: w });
export const COATS = {
  white: (w = 0.25, b = 'pine') => P('bw', [0.60, 0.59, 0.55], w, b),
  blue: (w = 0.25, b = 'pine') => P('bb', [0.030, 0.095, 0.20], w, b),
  green: (w = 0.25, b = 'pine') => P('bg', [0.028, 0.085, 0.055], w, b),
  red: (w = 0.25, b = 'pine') => P('br', [0.21, 0.032, 0.022], w, b),
  black: (w = 0.25, b = 'pine') => P('bk', [0.020, 0.020, 0.021], w, b),
  oxide: (w = 0.3, b = 'pine') => P('bo', [0.165, 0.048, 0.030], w, b),
  yellow: (w = 0.25, b = 'pine') => P('by', [0.48, 0.29, 0.045], w, b),
  grey: (w = 0.25, b = 'pine') => P('bgr', [0.23, 0.245, 0.25], w, b),
  cream: (w = 0.25, b = 'pine') => P('bc', [0.52, 0.44, 0.29], w, b),
};
const finish = (
  o: Omit<Boat, 'mass' | 'fittings' | 'pose' | 'draught' | 'freeboard' | 'body' | 'outline' | 'side'> & { mass: Load[]; body?: Body; side?: Partial<Boat['side']>; push?: number },
): Boat => {
  const mass = o.mass.map(massOf);
  const b = o.body ?? body(o.lines), pose = rest(b, mass, o.push ?? 0), wl = -pose.z, h = o.lines, below = h.L * wl * 0.8;
  return {
    ...o, mass, fittings: () => o.mass, body: b, pose, draught: wl, freeboard: h.D - wl,
    side: { above: h.L * (h.D - wl) * 1.0 + (o.canvas ? o.ce * h.B * 0.15 : 0), below, windage: 0.05, keel: -0.03, ...o.side },
    halfWidthM: o.body ? undefined : (xM, zM) => halfAt(h, xM, zM), outline: p => waterline(h, -p.z),
  };
};
const post = (H: Hands, a: Vector3, b: Vector3, d: number, n: string, taper = 0.3) => H.beam(a, b, d, d, n, { round: true, taper });
export const ring = (H: Hands, c: Vector3, r0: number, r1: number, axis: Vector3, name: string, tone?: Vector3): void => {
  const x = unit(cross(axis, [0.1, 0.2, 1])), y = cross(axis, x), n = 14, k = 8, m = H.mat(name), b = H.M.nv;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= k; j++) {
    const a = TAU * i / n, q = TAU * j / k, d = add(scale(x, Math.cos(a)), scale(y, Math.sin(a)));
    const nn = add(scale(d, Math.cos(q)), scale(axis, Math.sin(q)));
    H.vert(add(add(c, scale(d, r0)), scale(nn, r1)), nn, a, q, tone);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
    const a = b + i * (k + 1) + j; H.M.tri(a, a + k + 1, a + k + 2, m); H.M.tri(a, a + k + 2, a + 1, m);
  }
};
const ball = (H: Hands, c: Vector3, r: number, name: string, tone?: Vector3) =>
  H.turned([c[0], c[1], c[2] - r], Array.from({ length: 9 }, (_, i) => {
    const a = Math.PI * i / 8; return [r * Math.sin(a), r * (1 - Math.cos(a))] as [number, number];
  }), name, { sides: 14, tone });
const cabin = (
  H: Hands, x0: number, x1: number, w: number, z0: number, z1: number, coat: string,
  o: { win?: number; roof?: string; lean?: number; low?: number; frame?: string } = {},
): void => {
  const c: [number, number][] = [[x0, -w / 2], [x1, -w / 2], [x1, w / 2], [x0, w / 2]], h = z1 - z0;
  for (let s = 0; s < 4; s++) {
    const a = c[s]!, b = c[(s + 1) % 4]!, f = wall(a, b, z0, z1, undefined, s === 1 ? -(o.lean ?? 0) : 0);
    const n = o.win ? Math.max(1, Math.round(f.long / o.win)) : 0, lo = o.low ?? 0.55;
    for (let i = 0; i < n; i++) f.holes.push({ u: f.long * (i + 0.5) / n, v: z0 + h * lo, w: f.long / n - 0.12, h: h * (0.92 - lo), head: 'flat' });
    H.sheet(f, 0, H.mat(coat), { cell: 0.5, swell: 0.002 }); H.sheet(f, -0.05, H.mat(coat), { cell: 1, flip: true });
    for (const q of f.holes) {
      H.reveal(f, q, 0.05, H.mat(coat));
      H.quad(f.at(q.u - q.w / 2, q.v, -0.03), f.at(q.u + q.w / 2, q.v, -0.03),
        f.at(q.u + q.w / 2, q.v + q.h, -0.03), f.at(q.u - q.w / 2, q.v + q.h, -0.03), H.mat('glass'));
    }
  }
  H.block([(x0 + x1) / 2 + (o.lean ?? 0) * h / 2, 0, z1 + 0.03],
    [(x1 - x0) / 2 + 0.12 + (o.lean ?? 0) * h / 2, w / 2 + 0.10, 0.035], o.roof ?? coat, { bevel: 0.02 });
};
export const BOATS: Record<string, (seed: number, load?: number) => Boat> = {
  raft: (s, load = 1) => {
    const r = new Rand(s), L = 5.6, n = 9;
    const logs = Array.from({ length: n }, (_, i) => ({ y: 0, d: 0.23 + 0.07 * r.u(), l: L * (0.94 + 0.1 * r.u()), x: 0.12 * (r.u() - 0.5), i }));
    let y = 0; for (const q of logs) { q.y = y + q.d / 2; y += q.d + 0.01; } for (const q of logs) q.y -= y / 2;
    const vol = logs.reduce((a, q) => a + Math.PI * q.d * q.d / 4 * q.l, 0);
    const lines: Lines = { L, B: y, D: 0.28, sheer: [0, 0], rocker: [0, 0], full: [9, 9], transom: 1, sect: [0.05, 0.05], rake: [0, 0] };
    const b: Body = {
      stations: [0.5, 0.25, 0, -0.25, -0.5].map(t => ({
        x: t * L,
        p: logs.flatMap((q, k) => {
          const o: [number, number][] = [];
          for (let i = 0; i <= 8; i++) { const a = Math.PI + Math.PI * i / 8; o.push([q.y + q.d / 2 * Math.cos(a), q.d / 2 + q.d / 2 * Math.sin(a)]); }
          void k; return o;
        }).concat(logs.slice().reverse().flatMap(q => Array.from({ length: 9 }, (_, i) => {
          const a = Math.PI * i / 8; return [q.y + q.d / 2 * Math.cos(a), q.d / 2 + q.d / 2 * Math.sin(a)] as [number, number];
        }))),
      })),
    };
    const mass = [
      aboard('hull', 'logs, half dry', vol * 560, [0, 0, 0.14]),
      aboard('frame', 'cross poles and rope', 24, [0, 0, 0.32]),
      aboard('store', 'basket, pole, catch', 90 * load, [-0.5, 0.05, 0.55]),
    ];
    return finish({
      name: 'raft', lines, body: b, mass, canvas: 0, ce: 0, cruise: 0.8,
      why: ['logs at 560 kg/m3 ride half sunk; each kilogram aboard presses them down'],
      side: { above: 1, below: 1.6, windage: 0, keel: 0 },
      make: (H, o) => {
        for (const q of logs) if (r.u() >= o.lost * 0.5) H.beam([-q.l / 2 + q.x, q.y, q.d / 2], [q.l / 2 + q.x, q.y, q.d / 2], q.d, q.d, 'logs', { round: true, crook: 0.05, taper: 0.12 });
        for (const x of [-L * 0.36, 0, L * 0.36]) {
          H.beam([x, -y / 2 - 0.12, 0.33], [x, y / 2 + 0.12, 0.33], 0.10, 0.10, 'pine', { round: true, crook: 0.03 });
          for (const q of logs) for (const k of [-0.05, 0.05]) {
            H.beam([x - 0.07, q.y + q.d / 2 + 0.005, 0.24], [x + k, q.y, 0.395], 0.018, 0.018, 'rope', { cap: false });
            H.beam([x + k, q.y, 0.395], [x + 0.07, q.y - q.d / 2 - 0.005, 0.24], 0.018, 0.018, 'rope', { cap: false });
          }
        }
        if (o.lost > 0.3) return;
        H.turned([-0.6, 0.3, 0.30], [[0.0, 0.02], [0.22, 0.02], [0.30, 0.2], [0.33, 0.4], [0.30, 0.4], [0.2, 0.08], [0, 0.08]], 'bamboo', { sides: 20 });
        post(H, [-2.3, -0.5, 0.36], [2.1, -0.75, 0.42], 0.05, 'bamboo', 0.2);
        ring(H, [1.2, 0.4, 0.33], 0.17, 0.03, [0, 0, 1], 'rope'); ring(H, [1.2, 0.4, 0.38], 0.15, 0.03, [0, 0, 1], 'rope');
      },
    });
  },
  rowing: (s, load = 1) => {
    const h: Lines = { L: 4.5, B: 1.55, D: 0.62, sheer: [0.26, 0.14], rocker: [0.16, 0.10], full: [1.0, 1.4], transom: 0.62, sect: [0.36, 0.9], rake: [0.42, 0.06], flat: 0.18 };
    const c = [COATS.white, COATS.blue, COATS.green, COATS.cream][s % 4]!(0.45);
    const k: Skin = { how: 'lap', strakes: 9, t: 0.012, top: s % 3 ? c : 'oak', low: s % 3 ? c : 'oak', line: 0, inside: s % 2 ? 'pine' : 'oak', rib: 0.24, ribw: 0.022, open: true, rail: 'oak' };
    const mass = [
      skinLoad(h, 0.012, 'pine', 1.7),
      aboard('frame', 'benches, oars, stem, keel', 32, [0, 0, 0.36]),
      aboard('store', 'net, anchor, water in the bottom', 40 * load, [-0.7, 0, 0.18]),
    ];
    return finish({
      name: 'rowing boat', lines: h, mass, canvas: 0, ce: 0, cruise: 1.6,
      why: ['thin planks lap and are nailed through: the skin is the strength', 'wide enough amidships that one can stand up in it'],
      make: (H, o) => {
        planked(H, h, { ...k, lost: o.lost, ribsLost: o.ribsLost }); if (o.lost > 0.5) return;
        const zq = (s: number, z: number) => skin(h, s, (z - 0.03) / railZ(h, s), 1, 0.02)[1];
        for (const [x, z, w] of [[0.38, 0.40, 0.22], [-0.12, 0.38, 0.24], [-0.72, 0.38, 0.34]] as const) {
          const b = zq(x, z); H.beam([x * h.L / 2, -b, z], [x * h.L / 2, b, z], w, 0.028, 'pine');
          for (const q of [-1, 1]) H.block([x * h.L / 2, q * (b - 0.03), z + 0.08], [0.03, 0.03, 0.09], 'oak');
        }
        for (let i = 0; i < 5; i++) {
          const y = (i - 2) * 0.13;
          H.beam([-1.4, y, 0.10 + 0.05 * Math.abs(i - 2) / 2], [1.2, y * 0.8, 0.12 + 0.05 * Math.abs(i - 2) / 2], 0.11, 0.012, 'pine');
        }
        if (o.lost < 0.1) for (const q of [-1, 1]) {
          const y0 = q * 0.30; post(H, [-1.75, y0 * 0.7, 0.46], [0.9, y0 * 1.25, 0.50], 0.045, 'pine-new', 0.1);
          H.beam([0.9, y0 * 1.25, 0.50], [1.45, y0 * 1.3, 0.51], 0.13, 0.018, 'pine-new', { soft: 0.3 });
          H.beam([-0.24, q * zq(-0.12, 0.6), 0.62], [-0.24, q * zq(-0.12, 0.6), 0.74], 0.018, 0.018, 'iron');
        }
        ring(H, [1.55, 0.02, 0.38], 0.11, 0.022, [0, 0, 1], 'rope'); ring(H, [1.55, 0.02, 0.41], 0.10, 0.02, [0, 0, 1], 'rope');
      },
    });
  },
  fishing: (s, load = 1) => {
    const h: Lines = { L: 10.8, B: 3.7, D: 2.05, sheer: [0.95, 0.38], rocker: [0.55, 0.42], full: [1.3, 1.7], transom: 0.72, sect: [0.34, 0.8], rake: [0.9, 0.18], flat: 0.10, flare: 0.25 };
    const i = s % 5, top = [COATS.blue, COATS.green, COATS.red, COATS.white, COATS.black][i]!(0.35);
    const rail = [COATS.white, COATS.yellow, COATS.white, COATS.blue, COATS.red][i]!(0.3);
    const house0 = [COATS.white, COATS.cream, COATS.white, COATS.white, COATS.cream][i]!(0.25);
    const dz = (q: number) => 1.42 + 0.42 * Math.max(0, q) ** 2 + 0.1 * Math.min(0, q) ** 2;
    const mass = [
      skinLoad(h, 0.038, 'oak', 1.9), aboard('deck', 'deck, beams', 780, [0.4, 0, 1.45]),
      aboard('drive', 'engine, shaft, fuel', 1150, [-2.2, 0, 0.62]), aboard('control', 'wheelhouse', 520, [1.7, 0, 2.5]),
      aboard('store', 'iron and stone ballast', 4300, [0.0, 0, 0.36]), aboard('tool', 'mast, winch, gear', 260, [0.2, 0, 3.0]),
      aboard('store', 'ice, boxes and catch', 900 * load, [-0.8, 0, 0.95]),
    ];
    const b = finish({
      name: 'fishing boat', lines: h, mass, canvas: 5, ce: 3.4, cruise: 3.6,
      why: ['high bow and flare to keep the sea off the deck, low waist to bring nets over', 'a small sail aft holds her head to the wind while the net is out'],
      side: { windage: 0.12, keel: -0.05 },
      make: (H, o) => {
        const wl = b.draught;
        planked(H, h, {
          how: 'butt', strakes: 15, t: 0.036, top, low: COATS.oxide(0.3), line: wl + 0.10, band: COATS.black(0.2),
          inside: 'pine', rib: 0.42, ribw: 0.09, rail, lost: o.lost, ribsLost: o.ribsLost,
        });
        if (o.lost < 0.3) deck(H, h, dz, -0.985, 0.97, 'pine', 0.11, [[-0.42, -0.14, 0.55]]);
        if (o.lost > 0.35) return;
        const zd = dz(0.3); cabin(H, 1.0, 2.9, 1.75, zd, zd + 2.0, house0, { win: 0.62, roof: rail, lean: 0.12, low: 0.56 });
        cabin(H, 2.9, 3.9, 1.35, zd + 0.02, zd + 0.75, house0, { roof: rail }); H.block([-1.5, 0, dz(-0.3) + 0.13], [0.72, 0.55, 0.13], 'pine');
        for (let q = 0; q < 5; q++) H.block([-1.5 + (q - 2) * 0.285, 0, dz(-0.3) + 0.28], [0.137, 0.58, 0.02], q % 2 ? 'pine' : 'pine-new');
        const mz = dz(0.05), mt: Vector3 = [0.55, 0, mz + 5.2];
        post(H, [0.55, 0, mz], mt, 0.15, COATS.cream(0.2), 0.45); post(H, [0.5, 0, mz + 1.2], [-2.6, 0, mz + 3.3], 0.09, COATS.cream(0.2));
        rope(H, mt, [-2.6, 0, mz + 3.3], 0.012); rope(H, mt, [skin(h, 0.98, 1, 1)[0], 0, railZ(h, 1)], 0.014);
        for (const q of [-1, 1]) {
          const e = skin(h, 0.02, 1, q, 0.1);
          rope(H, [0.55, 0, mz + 4.6], [e[0] - 0.35, e[1], e[2]], 0.012, 0, 'steel');
          rope(H, [0.55, 0, mz + 4.6], [e[0] + 0.55, e[1], e[2]], 0.012, 0, 'steel');
        }
        rope(H, [-2.6, 0, mz + 3.3], [-2.55, 0.1, mz + 0.9], 0.012, 0.05);
        {
          const x = -0.45, z = dz(-0.1);
          for (const q of [-0.45, 0.45]) H.beam([x, q, z], [x, q, z + 0.62], 0.12, 0.34, COATS.green(0.4, 'iron'), { up: [1, 0, 0] });
          H.beam([x, -0.75, z + 0.48], [x, 0.75, z + 0.48], 0.22, 0.22, 'rust', { round: true });
          for (const q of [-0.62, 0.62]) H.beam([x, q - 0.1, z + 0.48], [x, q + 0.1, z + 0.48], 0.34, 0.34, 'iron', { round: true });
          for (let k = 0; k < 9; k++) ring(H, [x, -0.32 + k * 0.08, z + 0.48], 0.12, 0.016, [0, 1, 0], 'rope');
        }
        {
          const x = -4.35, z = dz(-0.8), S = trim(o.wind), A: Vector3 = [x, 0, z + 0.9], T: Vector3 = [x, 0, z + 3.3];
          const cl: Vector3 = [x - 1.9 * Math.cos(S.sheet), 1.9 * Math.sin(S.sheet), z + 0.95];
          post(H, [x, 0, z], [x, 0, z + 3.7], 0.10, COATS.cream(0.2), 0.4); post(H, A, add(cl, [0, 0, -0.02]), 0.07, 'pine', 0.2);
          if ((o.set ?? 1) > 0 && o.lost < 0.05) {
            sail(H, [add(A, [0, 0, 0.06]), cl, lerp(T, cl, 0.02), T], S,
              [Math.sin(S.sheet) * Math.sign(S.sheet || 1), Math.cos(S.sheet) * Math.sign(S.sheet || 1), 0], { mat: 'canvas-red', panels: 5, t: o.t });
          }
          rope(H, cl, [x - 0.6, 0.0, z + 0.2], 0.012, 0.03);
        }
        const R = new Rand(s ^ 77);
        for (let q = 0; q < 7; q++) {
          const x = -2.6 - 0.75 * (q % 3) * 0.55, y = (q % 2 ? 1 : -1) * (0.55 + 0.5 * R.u()), z = dz(x / 5.4) + 0.12 + (q > 4 ? 0.24 : 0);
          H.block([x, y, z], [0.38, 0.24, 0.115], [COATS.blue(0.2), COATS.yellow(0.2), 'pine-new'][Math.floor(R.u() * 3)]!, { x: unit([1, 0.2 * (R.u() - 0.5), 0]), bevel: 0.02 });
        }
        for (let q = 0; q < 5; q++) {
          const sd = q % 2 ? 1 : -1, sx = 0.35 - q * 0.28, e = skin(h, sx, 0.86, sd, -0.19);
          if (q < 4) ring(H, e, 0.20, 0.075, unit([0, sd, 0.1]), 'iron'); else ball(H, add(e, [0, 0, 0.1]), 0.21, COATS.red(0.15), [1.8, 1.2, 1]);
        }
        for (let q = 0; q < 130; q++) {
          const a = R.u() * 6.28, d = 0.62 * Math.sqrt(R.u()), x = -3.5 + d * Math.cos(a), y = -0.62 + 0.6 * d * Math.sin(a);
          const z = dz(-0.65) + 0.06 + 0.30 * (1 - (d / 0.62) ** 2) + 0.05 * R.u(), l = 0.35;
          H.beam([x, y, z], [x + l * (R.u() - 0.5), y + l * (R.u() - 0.5), z + 0.10 * (R.u() - 0.4)], 0.02, 0.02, COATS.green(0.1), { crook: 0.05, cap: false });
          if (q % 9 === 0) ball(H, [x, y, z + 0.05], 0.055, COATS.yellow(0.1));
        }
        rope(H, [skin(h, 0.9, 1, 1)[0], 0.3, railZ(h, 0.9)], [2.4, 0.6, zd + 2.0], 0.012, 0.05);
      },
    });
    return b;
  },
  sailing: (s, load = 1) => {
    const h: Lines = { L: 7.6, B: 2.45, D: 1.22, sheer: [0.48, 0.26], rocker: [0.42, 0.34], full: [0.9, 1.3], transom: 0.52, sect: [0.36, 0.85], rake: [0.6, 0.2], flat: 0.12 };
    const top = [COATS.black, COATS.white, COATS.green, COATS.blue][s % 4]!(0.35), sl = s % 2 ? 'canvas-red' : 'canvas', canvas = 27, ce = 3.6;
    const mass = [
      skinLoad(h, 0.022, 'oak', 1.7), aboard('store', 'iron ballast', 980, [0.1, 0, 0.16]),
      aboard('drive', 'mast, spars, sails', 105, [0.6, 0, 2.9]), aboard('deck', 'benches, half deck, oars', 120, [0, 0, 0.8]),
      aboard('place', 'crew', 150 * load, [-1.5, 0, 0.8]),
    ];
    const b = finish({
      name: 'sailing boat', lines: h, mass, canvas, ce, cruise: 2.9,
      why: ['27 m2 of sail against 980 kg of iron low down: she leans until the two agree', 'less sail is set as the wind rises'],
      side: { above: 9, windage: 0.03, keel: -0.04 },
      make: (H, o) => {
        const wl = b.draught;
        planked(H, h, {
          how: 'lap', strakes: 12, t: 0.02, top, low: COATS.oxide(0.3), line: wl + 0.03,
          inside: COATS.cream(0.4), rib: 0.3, ribw: 0.035, open: true, rail: 'oak', lost: o.lost, ribsLost: o.ribsLost,
        });
        if (o.lost > 0.4) return;
        deck(H, h, q => railZ(h, q) - 0.09, 0.42, 0.985, 'pine', 0.1); deck(H, h, () => 0.42, -0.9, 0.42, 'pine', 0.14, [], 0);
        for (const x of [-0.62, -0.18, 0.2]) { const w = skin(h, x, 0.72, 1, 0.03)[1]; H.beam([x * 3.8, -w, 0.86], [x * 3.8, w, 0.86], 0.24, 0.032, 'oak'); }
        const mx = 1.15, z0 = 0.4, mt: Vector3 = [mx - 0.05, 0, 6.4], S = trim(o.wind), on = (o.set ?? 1) > 0;
        const rf = o.wind.v > 9 ? 1 : o.wind.v > 13 ? 2 : 0, k = 1 - 0.15 * rf, ls = Math.sign(S.sheet || 1);
        const dir: Vector3 = [-Math.cos(S.sheet), Math.sin(S.sheet), 0], lee: Vector3 = [Math.sin(S.sheet) * ls, Math.cos(S.sheet) * ls, 0];
        post(H, [mx, 0, z0], mt, 0.13, 'pine-new', 0.35);
        const tk: Vector3 = [mx - 0.1, 0, 1.42], cl = add(tk, scale(dir, 3.9 * (1 - 0.06 * rf)));
        post(H, add(tk, [0, 0, -0.08]), add(add(tk, [0, 0, -0.08]), scale(dir, 4.1)), 0.09, 'pine-new', 0.15);
        if (on) {
          const gd = S.sheet + ls * S.twist, gdir: Vector3 = [-Math.cos(gd), Math.sin(gd), 0];
          const th: Vector3 = [mx - 0.1, 0, 1.42 + 3.0 * k], pk = add(add(th, scale(gdir, 1.95)), [0, 0, 1.75]);
          post(H, add(th, scale(gdir, -0.12)), add(pk, scale(gdir, 0.1)), 0.08, 'pine-new', 0.2);
          sail(H, [tk, cl, pk, th], S, lee, { mat: sl, panels: 9, reef: 3, t: o.t }); rope(H, [mx, 0, 6.1], lerp(th, pk, 0.6), 0.012);
          for (let q = 0; q < 9; q++) ring(H, [mx, 0, mix(1.5, th[2] - 0.1, q / 8)], 0.085, 0.01, [0, 0, 1], 'oak');
        } else H.beam(add(tk, [0, 0, 0.08]), add(add(tk, [0, 0, 0.08]), scale(dir, 3.9)), 0.26, 0.24, sl, { round: true, crook: 0.03 });
        rope(H, add(tk, scale(dir, 3.8)), [-3.3, 0, 1.15], 0.014, 0.02);
        const bw: Vector3 = [3.95, 0, railZ(h, 1) + 0.1], sp: Vector3 = [4.9, 0, railZ(h, 1) + 0.28];
        post(H, [2.6, 0, railZ(h, 0.7) + 0.03], sp, 0.09, 'pine-new', 0.3); rope(H, sp, [mx, 0, 5.6], 0.012); void bw;
        for (const q of [-1, 1]) {
          const e = skin(h, 0.22, 1, q, 0.03);
          rope(H, [mx, 0, 5.4], [e[0] - 0.2, e[1], e[2]], 0.012); rope(H, [mx, 0, 5.4], [e[0] + 0.25, e[1], e[2]], 0.012);
        }
        if (on) {
          const js = S.sheet * 0.62 + ls * 0.03, jc: Vector3 = [sp[0] - 0.1 - 2.75 * Math.cos(js), 2.75 * Math.sin(js), 1.55], hd: Vector3 = [mx + 0.35, 0, 5.05];
          sail(H, [add(sp, [-0.1, 0, 0.12]), jc, hd, hd], { ...S, sheet: js, draft: S.draft * 1.15 }, lee, { mat: sl, panels: 7, t: o.t + 0.3 });
          rope(H, jc, [0.3, ls * 0.95, 1.12], 0.012, 0.01);
        }
        H.beam([-3.95, 0, 0.35], [-3.88, 0, 1.55], 0.045, 0.42, 'oak', { up: [1, 0, 0] }); H.beam([-3.9, 0, 1.42], [-2.75, -0.25, 1.5], 0.05, 0.045, 'oak');
        ring(H, [-2.2, 0.4, 0.5], 0.2, 0.03, [0, 0, 1], 'rope'); H.turned([2.0, 0.3, 0.46], [[0.16, 0], [0.2, 0.25], [0.16, 0.5], [0, 0.5]], 'oak', { sides: 16 });
      },
    });
    return b;
  },
  barge: (s, load = 0.7) => {
    const h: Lines = { L: 25, B: 5.4, D: 2.2, sheer: [0.55, 0.40], rocker: [0.95, 0.8], full: [3.6, 3.2], transom: 0, sect: [0.10, 0.32], rake: [0.55, 0.3], mid: 0.55, flat: 0.72 };
    const cargo = 105000 * load;
    const mass = [
      skinLoad(h, 0.009, 'steel', 1.75), aboard('drive', 'engine, cabin, stores', 7600, [-9.2, 0, 1.6]),
      aboard('tool', 'anchor, chain, winch', 2200, [10, 0, 1.6]), aboard('store', 'grain', cargo, [0.7, 0, 0.25 + 0.75 * load]),
    ];
    const b = finish({
      name: 'barge', lines: h, mass, canvas: 0, ce: 0, cruise: 2.4,
      why: [`${(cargo / 1000).toFixed(0)} t of grain in a box 25 m long: she sits ${load > 0.6 ? 'deep' : 'high'}`, 'flat below to lie on the mud at low water'],
      side: { windage: -0.12, keel: 0.02 },
      make: (H, o) => {
        const st = (f: (w: number, b: string) => string, w = 0.3) => f(w, 'steel'), blk = st(COATS.black, 0.42);
        planked(H, h, { how: 'plate', strakes: 9, t: 0.02, top: blk, low: st(COATS.oxide, 0.6), line: 1.35, inside: 'rust', rib: 1, ribw: 0.1, rail: 'iron', lost: o.lost, dents: 0.012 });
        const dz = (q: number) => railZ(h, q) - 0.14;
        deck(H, h, dz, -0.985, 0.985, st(COATS.red, 0.35), 0.8, [[-0.56, 0.72, 2.05]], 0.012); if (o.lost > 0.3) return;
        const x0 = -7.0, x1 = 9.0, z = h.D - 0.14, cm = COATS.grey(0.35, 'steel');
        for (const q of [-1, 1]) {
          H.block([(x0 + x1) / 2, q * 2.08, z + 0.36], [(x1 - x0) / 2, 0.04, 0.42], cm);
          for (let i = 0; i <= 12; i++) H.block([mix(x0, x1, i / 12), q * 2.14, z + 0.33], [0.025, 0.05, 0.36], cm);
        }
        for (const x of [x0, x1]) H.block([x, 0, z + 0.36], [0.04, 2.1, 0.42], cm);
        const n = 24, open = 5;
        for (let i = open; i < n; i++) {
          const xa = mix(x0, x1, i / n), w = (x1 - x0) / n;
          for (const q of [-1, 1]) H.beam([xa + w / 2, q * 2.2, z + 0.74], [xa + w / 2, 0, z + 1.18], w - 0.012, 0.035, i % 5 === s % 5 ? 'pine-new' : 'pine', { up: [0, q * 0.2, 1] });
        }
        H.beam([x0 + (x1 - x0) * open / n, 0, z + 1.2], [x1, 0, z + 1.2], 0.2, 0.05, 'pine');
        {
          const m = H.mat('sand'), g = 20, b0 = H.M.nv, xe = x0 + (x1 - x0) * open / n;
          const zt = (x: number, y: number) => 0.35 + 1.55 * load + 0.42 * Math.exp(-(((x - (x0 + xe) / 2) / 1.3) ** 2) - (y / 1.1) ** 2) + 0.03 * noise(x * 3, y * 3, 1, 5);
          for (let i = 0; i <= g; i++) for (let j = 0; j <= g; j++) {
            const x = mix(x0 + 0.05, xe + 0.6, i / g), y = mix(-2.05, 2.05, j / g), e = 0.05;
            H.vert([x, y, zt(x, y)], unit([-(zt(x + e, y) - zt(x - e, y)) / 0.1, -(zt(x, y + e) - zt(x, y - e)) / 0.1, 1]), x, y, [1.1, 0.95, 0.6]);
          }
          for (let i = 0; i < g; i++) for (let j = 0; j < g; j++) {
            const a = b0 + i * (g + 1) + j; H.M.tri(a, a + g + 1, a + g + 2, m); H.M.tri(a, a + g + 2, a + 1, m);
          }
        }
        cabin(H, -10.8, -8.4, 3.3, z, z + 1.25, st(COATS.green, 0.25), { win: 1.1, roof: st(COATS.cream, 0.25), low: 0.45 });
        cabin(H, -8.4, -7.3, 2.3, z, z + 2.35, st(COATS.cream, 0.25), { win: 0.75, roof: st(COATS.green, 0.25), low: 0.52 });
        H.turned([-10.0, 0.9, z + 1.3], [[0.09, 0], [0.09, 0.7], [0.13, 0.72], [0.13, 0.78], [0, 0.85]], 'iron');
        for (const q of [-1, 1]) for (const x of [-0.86, 0.86]) {
          const p = skin(h, x, 1, q, 0.35);
          for (const d of [-0.18, 0.18]) H.turned([p[0] + d, p[1], dz(x)], [[0.075, 0], [0.075, 0.32], [0.1, 0.34], [0.1, 0.38], [0, 0.39]], 'iron', { sides: 12 });
        }
        H.block([10.2, 0, z + 0.55], [0.35, 0.6, 0.35], st(COATS.green, 0.4));
        H.beam([10.2, -0.85, z + 0.6], [10.2, 0.85, z + 0.6], 0.3, 0.3, 'rust', { round: true });
        for (const q of [-1, 1]) for (let i = 0; i < 4; i++) ring(H, skin(h, -0.6 + i * 0.4, 0.84, q, -0.13), 0.24, 0.085, [0, 1, 0], 'iron');
        ring(H, [9.6, 1.4, z + 0.06], 0.3, 0.04, [0, 0, 1], 'rope'); ring(H, [9.6, 1.4, z + 0.13], 0.28, 0.04, [0, 0, 1], 'rope');
        post(H, [-10.9, 0, z], [-11.1, 0, z + 2.6], 0.05, COATS.white(0.2));
      },
    });
    return b;
  },
  ferry: (s, load = 0.6) => {
    const h: Lines = { L: 44, B: 12.4, D: 4.3, sheer: [0.25, 0.25], rocker: [1.6, 1.6], full: [2.6, 2.6], transom: 0, sect: [0.16, 0.42], rake: [1.6, 1.6], mid: 0.42, flat: 0.45 };
    const mass = [
      skinLoad(h, 0.011, 'steel', 2.0), aboard('drive', 'engines, tanks, water ballast', 95000, [0, 0, 1.7]),
      aboard('deck', 'car deck and its frames', 62000, [0, 0, 4.4]), aboard('shell', 'saloon, bridge, boats', 70000, [0, 0, 9.4]),
      aboard('store', 'cars and people', 95000 * load, [0, 0, 5.1]),
    ];
    const b = finish({
      name: 'ferry', lines: h, mass, canvas: 0, ce: 0, cruise: 6,
      why: ['wide for her length, so that cars on one side do not lay her over', 'two bridges, two bows'],
      side: { above: 44 * 9, windage: 0, keel: 0 },
      make: (H, o) => {
        const f = (c: (w: number, b: string) => string, w = 0.14) => c(w, 'steel'), wl = b.draught, W = f(COATS.white);
        const Bk = f([COATS.blue, COATS.green, COATS.black][s % 3]!, 0.18), G2 = f(COATS.grey, 0.3);
        planked(H, h, { how: 'plate', strakes: 8, t: 0.03, top: Bk, low: f(COATS.oxide, 0.4), line: wl + 0.22, band: W, inside: 'rust', rib: 1, ribw: 0.1, rail: Bk, lost: o.lost, dents: 0.008 });
        const zd = h.D - 0.1; deck(H, h, () => zd, -0.995, 0.995, f(COATS.green, 0.45), 1.2, [], 0.004); if (o.lost > 0.3) return;
        const R = new Rand(s), w = h.B, z1 = zd + 4.6, z2 = z1 + 2.7;
        for (const q of [-1, 1]) {
          const y = q * (w / 2 - 0.35), F = q > 0 ? wall([15, y], [-15, y], zd, z1) : wall([-15, y], [15, y], zd, z1);
          for (let i = 0; i < 9; i++) F.holes.push({ u: 1.9 + i * 3.28, v: zd + 1.35, w: 2.3, h: 1.9, head: 'flat' });
          H.sheet(F, 0, H.mat(W), { cell: 1 }); H.sheet(F, -0.35, H.mat(G2), { cell: 1.4, flip: true });
          for (const k of F.holes) H.reveal(F, k, 0.35, H.mat(W));
          for (let i = 0; i < 6; i++) {
            const x = -11 + i * 4.6 + 0.4 * R.u();
            if (R.u() < load + 0.2) car(H, [x, q * 3.1, zd + 0.02], R);
            if (R.u() < load) car(H, [x + 0.3, q * 0.95, zd + 0.02], R);
          }
        }
        H.block([0, 0, z1 + 0.06], [16.4, w / 2 + 0.05, 0.08], W);
        cabin(H, -12.5, 12.5, w - 2.6, z1 + 0.1, z2, W, { win: 1.75, roof: f(COATS.green, 0.3), low: 0.34 });
        for (const q of [-1, 1]) {
          const zz = z1 + 0.14;
          for (let i = 0; i <= 32; i++) {
            const x = -16.2 + i * 32.4 / 32, y = q * (w / 2 - 0.02);
            H.beam([x, y, zz], [x, y, zz + 1.1], 0.035, 0.035, W, { cap: false });
            if (i < 32) for (const v of [0.35, 0.7, 1.1]) H.beam([x, y, zz + v], [x + 32.4 / 32, y, zz + v], 0.028, 0.028, W, { cap: false });
          }
          for (const x of [-16.2, 16.2]) for (const v of [0.35, 0.7, 1.1]) H.beam([x, 0, zz + v], [x, q * w / 2, zz + v], 0.028, 0.028, W, { cap: false });
          cabin(H, q * 8 - 1.9, q * 8 + 1.9, 4.4, z2 + 0.08, z2 + 2.5, W, { win: 0.9, roof: Bk, low: 0.42 });
          for (let i = 0; i < 3; i++) {
            const x = -4 + 4 * i, y = q * (w / 2 - 1.4);
            H.block([x, y, z2 + 0.75], [1.5, 0.55, 0.42], f(COATS.yellow, 0.1), { bevel: 0.3, tone: [1.1, 0.8, 0.6] });
            for (const e of [-1, 1]) H.beam([x + e * 1.2, y - q * 0.7, z2], [x + e * 1.2, y + q * 0.4, z2 + 1.7], 0.09, 0.12, W);
          }
        }
        H.turned([0, 0, z2 + 0.05], [[1.0, 0], [0.95, 2.6], [0.95, 3.1], [0.8, 3.1], [0.8, 2.6]], f(COATS.yellow, 0.1), { sides: 24 });
        H.turned([0, 0, z2 + 2.4], [[0.97, 0], [0.97, 0.75]], Bk, { sides: 24 });
        post(H, [0, 0, z2 + 3], [0, 0, z2 + 7], 0.14, W, 0.5); H.beam([0, -1.6, z2 + 5], [0, 1.6, z2 + 5], 0.07, 0.07, W);
        for (const q of [-1, 1]) {
          const x = q * 20.6;
          H.block([x + q * 0.9, 0, zd + 1.0], [0.07, 3.0, 1.3], G2, { x: unit([1, 0, -q * 0.4]), z: unit([q * 0.4, 0, 1]) });
          for (const e of [-1, 1]) for (let i = 0; i < 5; i++) {
            const sx = q * (0.74 + 0.045 * i), p = skin(h, sx, 1, e, 0.25), p2 = skin(h, q * (0.74 + 0.045 * (i + 1)), 1, e, 0.25);
            H.beam(p, add(p, [0, 0, 1.0]), 0.05, 0.05, W);
            for (const v of [0.5, 1.0]) H.beam(add(p, [0, 0, v]), add(p2, [0, 0, v]), 0.035, 0.035, W, { cap: false });
          }
        }
      },
    });
    return b;
  },
  freighter: (s, load = 0.35) => {
    const h: Lines = { L: 132, B: 20.6, D: 11.4, sheer: [2.6, 0.9], rocker: [2.2, 3.4], full: [3.2, 2.6], transom: 0.35, sect: [0.07, 0.38], rake: [4.6, 2.0], mid: 0.55, flat: 0.72, flare: 0.3 };
    const mass = [
      skinLoad(h, 0.0165, 'steel', 2.5), aboard('drive', 'engine, shaft, stores', 420000, [-49, 0, 4.2]),
      aboard('shell', 'crew house', 560000, [-52, 0, 18]), aboard('tool', 'hatches, cranes', 480000, [6, 0, 13.2]),
      aboard('store', 'water ballast', 2800000 * (1 - load), [6, 0, 1.2]), aboard('store', 'cargo', 13200000 * load, [7, 0, 1.6 + 4.2 * load]),
    ];
    const b = finish({
      name: 'freighter', lines: h, mass, canvas: 0, ce: 0, cruise: 6.5,
      why: [`${(13200 * load).toFixed(0)} t aboard of 13 200: ${load < 0.6 ? 'the red below her line shows' : 'down to her marks'}`, 'a box amidships for cargo, sharp only at the ends'],
      side: { above: 132 * 9, windage: -0.18, keel: 0.0 },
      make: (H, o) => {
        const f = (c: (w: number, b: string) => string, w = 0.26) => c(w, 'steel');
        const hl = f([COATS.black, COATS.blue, COATS.green, COATS.grey][s % 4]!, 0.34), W = f(COATS.white, 0.2);
        const ye = f(COATS.yellow, 0.2), rd = f(COATS.oxide, 0.4), z = (q: number) => railZ(h, q) - 0.05;
        planked(H, h, { how: 'plate', strakes: 9, t: 0.05, top: hl, low: rd, line: 8.1, band: undefined, inside: 'rust', rib: 2, ribw: 0.2, rail: hl, lost: o.lost, dents: 0.016 });
        deck(H, h, z, -0.99, 0.985, f(COATS.oxide, 0.45), 2, [], 0.006); if (o.lost > 0.3) return;
        const R = new Rand(s), hc = f(COATS.green, 0.35), hx = [-31, -11.5, 8, 27.5, 45];
        hx.forEach((x, i) => {
          const l = i === 4 ? 6 : 7.6, w = i === 4 ? 5.2 : 7.0, z0 = z(x / 66);
          H.block([x, 0, z0 + 0.8], [l, w, 0.85], hc, { bevel: 0.05 });
          for (let k = 0; k < 8; k++) H.block([x + (k - 3.5) * l / 4, 0, z0 + 1.78], [l / 8 - 0.05, w + 0.15, 0.14], hc, { bevel: 0.04 });
          for (const q of [-1, 1]) for (let k = 0; k < 10; k++) H.block([x - l + l * 2 * (k + 0.5) / 10, q * (w + 0.12), z0 + 0.8], [0.05, 0.14, 0.75], hc);
          if (i < 4 && i % 1 === 0 && i !== 1) {
            const cx = x + 9.75, cz = z(cx / 66);
            if (cx < 44) {
              H.turned([cx, 0, cz], [[1.25, 0], [1.2, 5.5], [1.45, 5.7], [1.45, 6.1]], ye, { sides: 22 });
              const a = i === 0 ? 0.06 : Math.PI + 0.02, up = 0.10 + (i === 2 ? 0.05 : 0);
              H.block([cx, 0, cz + 8.0], [1.5, 1.35, 1.95], ye, { x: [Math.cos(a), Math.sin(a), 0], bevel: 0.08 });
              H.quad(add([cx, 0, cz + 8.2], [1.52 * Math.cos(a), 1.0, 0]), add([cx, 0, cz + 8.2], [1.52 * Math.cos(a), 0.1, 0]),
                add([cx, 0, cz + 9.4], [1.52 * Math.cos(a), 0.1, 0]), add([cx, 0, cz + 9.4], [1.52 * Math.cos(a), 1.0, 0]), H.mat('glass'));
              const J = 17.5, e: Vector3 = [cx + Math.cos(a) * J, Math.sin(a) * J, cz + 7.2 + J * up], r0: Vector3 = [cx + Math.cos(a) * 1.4, 0, cz + 7.0];
              for (const q of [-0.7, 0.7]) H.beam(add(r0, [0, q, 0]), add(e, [0, q * 0.35, 0]), 0.22, 0.42, ye);
              for (let k = 1; k < 8; k++) {
                const t = k / 8, p = lerp(r0, e, t), g = 0.7 * mix(1, 0.35, t);
                H.beam(add(p, [0, -g, 0]), add(p, [0, g, 0]), 0.12, 0.12, ye);
              }
              for (const q of [-0.3, 0.3]) rope(H, [cx - Math.cos(a) * 0.4, q, cz + 11.4], add(e, [0, q * 0.4, 0]), 0.05, 0, 'steel');
              H.block([cx, 0, cz + 10.7], [0.35, 0.9, 0.8], ye); rope(H, e, add(e, [0, 0, -4.2]), 0.05, 0, 'steel');
              H.block(add(e, [0, 0, -4.4]), [0.25, 0.18, 0.4], 'iron');
            }
          }
        });
        const zq = z(-0.75); let zz = zq;
        const tiers: [number, number, number][] = [[-61, -42.5, 19.6], [-58, -43, 16.6], [-58, -43, 16.6], [-57.6, -43, 16.6], [-57.6, -43, 16.6]];
        for (const [a, c, w] of tiers) {
          cabin(H, a, c, w, zz, zz + 2.75, W, { win: 2.1, roof: W, low: 0.46 }); zz += 2.82;
          for (const q of [-1, 1]) for (let i = 0; i < 14; i++) {
            const x = mix(a, c, i / 14), x2 = mix(a, c, (i + 1) / 14), y = q * (w / 2 + 0.05);
            H.beam([x, y, zz], [x, y, zz + 1.05], 0.05, 0.05, W, { cap: false });
            for (const v of [0.5, 1.05]) H.beam([x, y, zz + v], [x2, y, zz + v], 0.045, 0.045, W, { cap: false });
          }
        }
        cabin(H, -51, -44, 21.5, zz, zz + 2.9, W, { win: 1.35, roof: W, low: 0.44, lean: -0.0 }); zz += 3;
        H.turned([-55.5, 0, zz - 5.8], [[2.1, 0], [1.9, 8.2], [1.7, 8.2], [1.7, 7]], ye, { sides: 24 });
        H.turned([-55.5, 0, zz + 0.9], [[1.98, 0], [1.96, 1.5]], hl, { sides: 24 });
        for (const y of [-0.7, 0.7]) post(H, [-55.5, y, zz + 2], [-55.5, y, zz + 3.6], 0.5, 'iron', 0);
        post(H, [-47, 0, zz], [-47, 0, zz + 7.5], 0.5, W, 0.6); H.beam([-47, -2.6, zz + 4], [-47, 2.6, zz + 4], 0.16, 0.16, W);
        H.beam([-46.6, -1.6, zz + 5.6], [-46.6, 1.6, zz + 5.6], 0.22, 0.3, W); post(H, [58.5, 0, z(0.9)], [58.5, 0, z(0.9) + 9], 0.45, W, 0.6);
        H.block([57, 0, z(0.87) + 0.8], [1.4, 2.6, 0.8], hc);
        for (const q of [-1, 1]) {
          H.block([-59.5, q * 8.2, zq + 8.8], [3.4, 1.15, 0.95], ye, { bevel: 0.5, tone: [1.05, 0.62, 0.35] });
          const n = 40;
          for (let i = 0; i < n; i++) {
            const a = -0.60 + 1.52 * i / n, c = -0.60 + 1.52 * (i + 1) / n, p = add(skin(h, a, 1, q, 0.25), [0, 0, 0]), p2 = skin(h, c, 1, q, 0.25);
            H.beam(p, add(p, [0, 0, 1.1]), 0.06, 0.06, hl, { cap: false });
            for (const v of [0.4, 0.75, 1.1]) H.beam(add(p, [0, 0, v]), add(p2, [0, 0, v]), 0.045, 0.045, hl, { cap: false });
          }
          const an = skin(h, 0.93, 0.80, q, -0.12);
          H.beam(add(an, [0, 0, 0.6]), add(an, [0.4, 0, -1.5]), 0.3, 0.35, 'rust');
          H.beam(add(an, [-0.7, 0, -1.4]), add(an, [1.4, 0, -1.6]), 0.35, 0.5, 'rust');
        }
        void R;
      },
    });
    return b;
  },
};
const car = (H: Hands, p: Vector3, r: Rand): void => {
  const c = [COATS.white, COATS.grey, COATS.red, COATS.blue, COATS.black][Math.floor(r.u() * 5)]!(0.02, 'steel'), l = 2.05 + 0.15 * r.u();
  H.block(add(p, [0, 0, 0.62]), [l, 0.86, 0.30], c, { bevel: 0.14 });
  H.block(add(p, [-0.15, 0, 1.12]), [l * 0.56, 0.74, 0.27], c, { bevel: 0.16 });
  for (const q of [-1, 1]) {
    H.quad(add(p, [-l * 0.62, q * 0.752, 0.93]), add(p, [l * 0.38, q * 0.752, 0.93]),
      add(p, [l * 0.26, q * 0.752, 1.3]), add(p, [-l * 0.5, q * 0.752, 1.3]), H.mat('iron'), [0.8, 0.9, 1]);
    for (const x of [-1.3, 1.3]) H.beam(add(p, [x, q * 0.66, 0.32]), add(p, [x, q * 0.88, 0.32]), 0.62, 0.62, 'iron', { round: true });
  }
};
export { apparent, trim, total, wetted, type Set, smooth };
