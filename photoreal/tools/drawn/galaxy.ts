/** Study scene G: a galaxy made by the engine's own record generator, seen by a simple camera. Fills the input contract of docs/drawn-modes.md. */
import { defaultParams, generateProceduralSplats, PRESETS } from '../../src/photometric/procedural';
import { barTipRadius, evalSpiralKinematics, evalSpiralPotentialResponse, evalYoungMidplaneZ, spiralArmAngleAtR } from '../../src/photometric/subsystems/galaxy-field';
import { youngGroups } from '../../src/photometric/physics/young-stars';
import { Word, metaArchetype, metaComponent } from '../../src/photometric/types';
import { name, unit } from '../../src/photometric/drawn/chance';
import { evenOrder, reachOf, wovenOrder } from '../../src/photometric/drawn/order';

export interface Eye { incl: number; az: number; dist: number; focal: number; w: number; h: number; look?: [number, number, number]; roll?: number }
export const project = (e: Eye, x: number, y: number, z: number): [number, number, number, number] => {
  if (e.look) { x -= e.look[0]; y -= e.look[1]; z -= e.look[2]; }
  const ca = Math.cos(e.az), sa = Math.sin(e.az), ci = Math.cos(e.incl), si = Math.sin(e.incl), u = ca * x + sa * y, v = -sa * x + ca * y, up = v * ci + z * si, to = -v * si + z * ci, d = e.dist - to, s = e.focal / Math.max(d, 1e-3);
  const cr = Math.cos(e.roll ?? 0), sr = Math.sin(e.roll ?? 0), a = u * cr - up * sr, b = u * sr + up * cr;
  return [e.w / 2 + a * s, e.h / 2 - b * s, d, s];
};
const gauss = (n: number, lane: number) => Math.sqrt(-2 * Math.log(unit(n, lane))) * Math.cos(2 * Math.PI * unit(n, lane + 1));

/** Anchors: n points drawn from the records' light. `heat` 0 to 10 on the star ramp, 11 and up for nebulae. */
export interface Anchors { n: number; x: Float32Array; y: Float32Array; z: Float32Array; rank: Float32Array; big: Float32Array; heat: Uint8Array; id: Uint32Array }
export interface Galaxy { anchors: Anchors; sky: Points; chi: number; rTip: number; bar: number; barTurn: number; dustPhase(r: number): number; tau(x: number, y: number): number; dustZ(x: number, y: number): number; arm(k: number, r: number): number; arms: number; rEnd: number[] }

type Points = Omit<Anchors, 'n' | 'rank'> & { n: number };
/** The records' light cut into n equal shares, one point to each. Old disc light is gathered by the engine's own arm response; young light sits on the engine's young groups. */
function points(p: any, g: ReturnType<typeof generateProceduralSplats>, n: number, seed: number): Points {
  const s = g.splats, w = new Uint32Array(s.buffer), ctx = g.structureCtx, L = new Float64Array(g.count), young = youngGroups(ctx); let sum = 0;
  for (let i = 0; i < g.count; i++) { const o = i * 16, m = w[o + Word.meta]!, a = s[o + Word.log_amp]!, c = metaComponent(m); if (c === 7 || c === 10) continue; L[i] = (a > 20 ? a : Math.log1p(Math.exp(a))) * (metaArchetype(m) === 2 ? 3 : 1); sum += L[i]!; }
  // A colour picture shows young light stronger than its share in red: 45 % of what is drawn, when the galaxy forms stars as ours.
  const nY = young ? Math.round(n * Math.min(.45, .45 * (p.knots ?? .5) / .4)) : 0, nO = n - nY, big = Math.ceil(nO * 1.9), out = { n: 0, x: [] as number[], y: [] as number[], z: [] as number[], big: [] as number[], heat: [] as number[], id: [] as number[] };
  let i = 0, run = 0, k = 0, kept = 0; const arm = Math.min(1.6, 1.1 + 1.2 * (p.armStrength ?? .5));
  for (let q = 0; q < big; q++) { const want = (q + .5) / big * sum; while (i < g.count - 1 && run + L[i]! < want) { run += L[i]!; i++; k = 0; }
    const o = i * 16, id = name(w[o + Word.seed_id]!, i, k++, seed), m = w[o + Word.meta]!, comp = metaComponent(m), arch = metaArchetype(m), a = [gauss(id, 1) * s[o + 4]!, gauss(id, 3) * s[o + 5]!, gauss(id, 5) * s[o + 6]!], [x, y, z, t] = [s[o + 8]!, s[o + 9]!, s[o + 10]!, s[o + 11]!];
    const c = [2 * (y * a[2]! - z * a[1]!), 2 * (z * a[0]! - x * a[2]!), 2 * (x * a[1]! - y * a[0]!)];
    const X = s[o]! + a[0]! + t * c[0]! + y * c[2]! - z * c[1]!, Y = s[o + 1]! + a[1]! + t * c[1]! + z * c[0]! - x * c[2]!, Z = s[o + 2]! + a[2]! + t * c[2]! + x * c[1]! - y * c[0]!, r = Math.hypot(X, Y);
    if (comp === 4 && arch === 6) { const pull = (.28 + arm * evalSpiralPotentialResponse(ctx, r, Math.atan2(Y, X))) / (.28 + arm) * 1.5; if (unit(id, 15) > pull) continue; } else if (unit(id, 15) > .53) continue;
    kept++; out.x.push(X); out.y.push(Y); out.z.push(Z); out.id.push(id); out.big.push(arch === 3 ? 1 : arch === 2 ? 2 : 0);
    out.heat.push(arch === 2 ? 11 + Math.floor(3 * unit(id, 9)) : arch === 3 ? 8 + Math.floor(3 * unit(id, 9)) : Math.min(10, Math.max(0, Math.round((comp < 3 ? 2 : 3.2 + 1.5 * Math.min(r, 2.5)) + 3 * (unit(id, 9) - .5))))); }
  if (young && nY) { const R = young.rows, m = R.length / 5; let i = 0, run = 0, k = 0; const l = (i: number) => .5 * (R[5 * i + 3]! + R[5 * i + 4]!);
    for (let q = 0; q < nY; q++) { const want = (q + .5) / nY; while (i < m - 1 && run + l(i) < want) { run += l(i); i++; k = 0; } const id = name(i, 5, k++, seed), knot = R[5 * i + 3]! > 0;
      out.x.push(R[5 * i]! + R[5 * i + 2]! * gauss(id, 1)); out.y.push(R[5 * i + 1]! + R[5 * i + 2]! * gauss(id, 3)); out.z.push(young.stars[2 * i + 1]!); out.id.push(id); out.big.push(knot ? 1 : 0); out.heat.push(knot && unit(id, 8) < .3 ? 11 + Math.floor(3 * unit(id, 9)) : 7 + Math.floor(4 * unit(id, 9))); } }
  const N = out.x.length; return { n: N, x: Float32Array.from(out.x), y: Float32Array.from(out.y), z: Float32Array.from(out.z), big: Float32Array.from(out.big), heat: Uint8Array.from(out.heat), id: Uint32Array.from(out.id) };
}

export function galaxy(preset: string, seed: number, n: number, order: 'woven' | 'even' | 'chance' = 'even', over: object = {}): Galaxy {
  const p = defaultParams({ ...(PRESETS as any)[preset], seed, ...over }), g = generateProceduralSplats(p), ctx = g.structureCtx, gas = ctx.gas, P = points(p, g, n, seed), rank = order === 'chance' ? Float32Array.from(P.id, i => unit(i, 77)) : order === 'woven' ? wovenOrder(P.x, P.y, 5, seed) : new Float32Array(P.n);
  if (order === 'even') rank.set(evenOrder(P.x, P.y, reachOf(P.x, P.y, 5, 400), seed));
  // The picture's own light: other points of the same records, so that marks and tone share no chance.
  return { anchors: { ...P, rank }, sky: points(p, g, 3 * n, seed + 1000), arms: p.arms, chi: ctx.winding, rTip: p.bar > .3 ? barTipRadius(ctx) : .22, rEnd: ctx.arms.map(a => a.rMax), bar: p.bar > .3 ? p.barLen : 0, barTurn: p.barAngleDeg * Math.PI / 180, dustPhase: (r: number) => evalSpiralKinematics(ctx, r).dustPhaseRad,
    tau: (x, y) => gas ? gas.tauFaceOn(Math.max(Math.hypot(x, y), .05), Math.atan2(y, x)) : 0,
    dustZ: (x, y) => evalYoungMidplaneZ(ctx, Math.max(Math.hypot(x, y), .05), Math.atan2(y, x)),
    arm: (k, r) => spiralArmAngleAtR(ctx, k, r) };
}

/** Dust along the ray of a pixel: how much, and how far away its middle is. */
export function dustPlane(g: Galaxy, e: Eye, step = 2) {
  const w = Math.ceil(e.w / step), h = Math.ceil(e.h / step), tau = new Float32Array(w * h), mid = new Float32Array(w * h), H = .035;
  const ca = Math.cos(e.az), sa = Math.sin(e.az), ci = Math.cos(e.incl), si = Math.sin(e.incl), cr = Math.cos(e.roll ?? 0), sr = Math.sin(e.roll ?? 0), l = e.look ?? [0, 0, 0];
  const world = (a: number, b: number, t: number): [number, number, number] => { const u = a * cr + b * sr, up = -a * sr + b * cr, v = up * ci - t * si, z = up * si + t * ci; return [ca * u - sa * v + l[0], sa * u + ca * v + l[1], z + l[2]]; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = ((i + .5) * step - e.w / 2) / e.focal, b = (e.h / 2 - (j + .5) * step) / e.focal, n = Math.hypot(a, b, 1), eye = world(0, 0, e.dist), far = world(a, b, e.dist - 1), d = [far[0] - eye[0], far[1] - eye[1], far[2] - eye[2]];
    // Through the slab |z| < 3H, inside radius 4.
    let t0 = (3 * H - eye[2]) / d[2]!, t1 = (-3 * H - eye[2]) / d[2]!; if (t0 > t1) [t0, t1] = [t1, t0]; t0 = Math.max(t0, 0);
    const B = eye[0] * d[0]! + eye[1] * d[1]!, A = d[0]! ** 2 + d[1]! ** 2, C = eye[0] ** 2 + eye[1] ** 2 - 16, D = B * B - A * C; if (D <= 0) continue; t0 = Math.max(t0, (-B - Math.sqrt(D)) / A); t1 = Math.min(t1, (-B + Math.sqrt(D)) / A); if (t1 <= t0) continue;
    const N = Math.min(40, Math.max(8, Math.ceil((t1 - t0) / .06))), dt = (t1 - t0) / N; let q = 0, m = 0;
    for (let k = 0; k < N; k++) { const t = t0 + (k + .5) * dt, x = eye[0] + t * d[0]!, y = eye[1] + t * d[1]!, z = eye[2] + t * d[2]!, z0 = z / H, v = g.tau(x, y) * Math.exp(-.5 * z0 * z0) / (2.5066 * H) * dt * n; q += v; m += v * t; }
    tau[j * w + i] = q; mid[j * w + i] = q ? m / q : 0;
  }
  return { w, h, step, tau, mid, at(x: number, y: number, d: number) { const u = Math.floor(x / step), v = Math.floor(y / step); if (u < 0 || v < 0 || u >= w || v >= h) return 1; const o = v * w + u, s = Math.min(Math.max((d - mid[o]!) / .06 + .5, 0), 1); return Math.exp(-.9 * tau[o]! * s); } };
}

/** The engine's picture of it, stood in for: light of many points through the dust, softened by a small blur, then a gentle log-like curve. 0 to 1. */
export function shown(g: Galaxy, e: Eye, dust: ReturnType<typeof dustPlane>, gain = 1, soft = 3): Float32Array {
  const { w, h, step } = dust, A = g.sky, k = (e.focal / e.dist / step) ** 2 / A.n; let a = new Float32Array(w * h);
  for (let i = 0; i < A.n; i++) { const [x, y, d] = project(e, A.x[i]!, A.y[i]!, A.z[i]!), u = x / step - .5, v = y / step - .5, p = Math.floor(u), q = Math.floor(v); if (d <= 0 || p < 0 || q < 0 || p + 1 >= w || q + 1 >= h) continue; const f = u - p, t = v - q, T = dust.at(x, y, d) * k; a[q * w + p]! += T * (1 - f) * (1 - t); a[q * w + p + 1]! += T * f * (1 - t); a[q * w + w + p]! += T * (1 - f) * t; a[q * w + w + p + 1]! += T * f * t; }
  for (let r = 0; r < soft; r++) for (const s of [1, w]) { const b = new Float32Array(a.length); for (let i = 2 * s; i < a.length - 2 * s; i++) b[i] = (a[i - 2 * s]! + a[i + 2 * s]! + 4 * (a[i - s]! + a[i + s]!) + 6 * a[i]!) / 16; a = b; }
  const out = new Float32Array(e.w * e.h); for (let y = 0; y < e.h; y++) for (let x = 0; x < e.w; x++) { const v = a[Math.floor(y / step) * w + Math.floor(x / step)]! * gain; out[y * e.w + x] = Math.min(1, Math.asinh(v * 28) / 5.2); }
  return out;
}
