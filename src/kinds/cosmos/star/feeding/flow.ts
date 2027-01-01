// source: cloud/compact-look-4 compact-look/flow.cpp
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import { bellDraw, draw } from '../../../../core/random/chain';


export const FLOW = { frames: 20, rows: 80, cells: 1024, solved: 160 } as const, SPAN = 1.6;
export const FLOW_WIDE = Math.ceil(FLOW.cells / 3), FLOW_TEXELS = FLOW.frames * FLOW.rows / 2 * FLOW_WIDE;
const TAU = 2 * Math.PI;

export interface FlowAsk { seed: number;   small?: boolean }
export interface FlowMade { flow: Float32Array }
interface Solved { maps: Uint8Array; steps: number }
export const solveFlow = (seed: number, nu: number = FLOW.solved, np: number = FLOW.cells, frames: number = FLOW.frames): Solved => atOnce(solveSteps(seed, nu, np, frames));
function* solveSteps(seed: number, nu: number, np: number, frames: number): Generator<void, Solved> {
  const blend = 5, spinUp = 1.2, h = .055, stir = .22, cool = 1.4, U = .5, du = 2 * U / nu, dp = TAU / np, N = nu * np;
  let n = 0; const u01 = () => draw(seed, 'feeding.flow', n++), bell = () => bellDraw(seed, 'feeding.stir', n++);
  const A = new Float32Array(N * 4), B = new Float32Array(N * 4), fr = new Float32Array(N * 3), om = new Float64Array(nu), rr = new Float64Array(nu), shift = new Float64Array(nu);
  for (let i = 0; i < nu; i++) { const u = -U + (i + .5) * du; rr[i] = Math.exp(u); om[i] = Math.exp(-1.5 * u); }
  for (let k = 0; k < N; k++) A[4 * k] = 1;
  interface Blob { u: number; p: number; t0: number; life: number; amp: number; heat: number; l: number; s: number; tilt: number }
  const born = (t: number, age: number): Blob => { const u = -U + 2 * U * u01(), p = TAU * u01(), life = (.5 + 1.2 * u01()) * Math.exp(1.5 * u), size = h * Math.exp(.5 * bell()) * .85; return { u, p, life, t0: t - age * life, l: Math.min(size * 1.6, .3), s: Math.min(size * .75, .15), tilt: .35 + .25 * bell(), amp: bell(), heat: bell() + .35 }; };
  const blobs = Array.from({ length: Math.floor(1.1 * 2 * U * TAU / (h * h)) }, () => born(0, u01())), total = frames + blend, rec = new Float32Array(total * N * 2), dts = SPAN * TAU / frames;
  let t = 0, tsave = spinUp * TAU, saved = 0, steps = 0, tstir = -1;
  const most = Math.max(nu, np), P = new Float32Array((most + 4) * 4), F = new Float32Array((most + 1) * 4), L = new Float64Array(4), R = new Float64Array(4);
  const walls = (count: number, k: 1 | 2, sound: (i: number) => number) => {
    for (let i = 0; i <= count; i++) {
      const o = 4 * i, cs = sound(i);
      for (let c = 0; c < 4; c++) { const a = P[o + c]!, b = P[o + 4 + c]!, d = P[o + 8 + c]!, e = P[o + 12 + c]!, x = b - a, y = d - b, z = e - d; L[c] = x * y <= 0 ? b : b + x * y / (x + y); R[c] = y * z <= 0 ? d : d - y * z / (y + z); }
      const L0 = L[0]!, R0 = R[0]!, Lk = L[k]!, Rk = R[k]!, sl = Math.min(Lk - cs, Rk - cs, 0), sr = Math.max(Lk + cs, Rk + cs, 0), c2 = cs * cs, d = 1 / (sr - sl);
      for (let c = 0; c < 4; c++) { const l = c ? L0 * L[c]! : L0, r = c ? R0 * R[c]! : R0; F[o + c] = (sr * (c === k ? l * Lk + c2 * L0 : l * Lk) - sl * (c === k ? r * Rk + c2 * R0 : r * Rk) + sl * sr * (r - l)) * d; }
    }
  };
  const row = new Float32Array(np * 4), rolled = new Float32Array(np * 3);
  while (saved < total && steps < 20000) {
    let vmax = 0;
    for (let i = 0; i < nu; i++) { if (i % 16 === 0) yield; const cs = h / Math.sqrt(rr[i]!) / Math.min(du, dp); for (let j = 0; j < np; j++) { const a = 4 * (i * np + j), iv = 1 / Math.max(A[a]!, 1e-4), v = (Math.max(Math.abs(A[a + 1]! * iv) / du, Math.abs(A[a + 2]! * iv) / dp) + cs) / rr[i]!; if (v > vmax) vmax = v; } }
    let dt = Math.min(.42 / vmax, .1); if (t + dt > tsave) dt = Math.max(tsave - t, 1e-6);
    if (t >= tstir) {
      tstir = t + .12; fr.fill(0); blobs.forEach((b, i) => { if (t > b.t0 + b.life) blobs[i] = born(t, 0); });
      for (const b of blobs) {
        const age = (t - b.t0) / b.life; if (age < 0 || age > 1) continue; yield;
        const e = Math.sin(Math.PI * age), o = Math.exp(-1.5 * b.u), at = b.p + o * (t - b.t0), force = b.amp * e * stir * h * o * o * Math.exp(b.u), Q = b.heat * e * o, ct = Math.cos(b.tilt), st = Math.sin(b.tilt), R = 2.2 * Math.max(b.l, b.s), m = Math.min(Math.floor(R / dp) + 1, np >> 1);
        for (let i = Math.max(0, Math.floor((b.u - R + U) / du)); i < Math.min(nu, Math.floor((b.u + R + U) / du) + 1); i++) {
          const x = -U + (i + .5) * du - b.u, p = at - shift[i]!, jc = Math.floor(p / dp);
          for (let q = -m; q <= m; q++) {
            const y = (jc + q + .5) * dp - p, X = -x * ct + y * st, Y = y * ct + x * st, k = (X / b.s) ** 2 + (Y / b.l) ** 2; if (k > 5) continue;
            const w = Math.exp(-.6 * k), f = 3 * (i * np + ((jc + q) % np + np) % np), dX = -X / (b.s * b.s) * w, dY = -Y / (b.l * b.l) * w, z = force * b.s; fr[f]! += z * (st * dX + ct * dY); fr[f + 1]! -= z * (-ct * dX + st * dY); fr[f + 2]! += Q * w;
          }
        }
      }
    }
    for (let j = 0; j < np; j++) {
      if (j % 16 === 0) yield;
      for (let i = -2; i < nu + 2; i++) { const k = i < 0 ? -1 - i : i >= nu ? 2 * nu - 1 - i : i, a = 4 * (k * np + j), p = 4 * (i + 2), d = Math.max(A[a]!, .02), iv = 1 / d; P[p] = d; P[p + 1] = A[a + 1]! * iv * (k === i ? 1 : -1); P[p + 2] = A[a + 2]! * iv; P[p + 3] = A[a + 3]! * iv; }
      walls(nu, 1, i => h * Math.exp(-.5 * (-U + i * du)));
      for (let i = 0; i < nu; i++) { const a = 4 * (i * np + j), k = dt / (rr[i]! * du), pull = dt / rr[i]! * h * h / rr[i]!; for (let c = 0; c < 4; c++) B[a + c] = A[a + c]! - k * (F[4 * i + 4 + c]! - F[4 * i + c]!); B[a + 1]! -= pull * A[a]!; }
    }
    t += dt;
    for (let i = 0; i < nu; i++) {
      if (i % 4 === 0) yield;
      const cs = h / Math.sqrt(rr[i]!), u = -U + (i + .5) * du, O = om[i]!, q = O * dt, cq = Math.cos(q), sq = Math.sin(q), damp = Math.exp(-dt * O * 2 * Math.max(0, (Math.abs(u) - .8 * U) / (.2 * U)) ** 2), k = dt / (rr[i]! * dp), loss = Math.exp(-q / cool), rl = Math.exp(-q / 25);
      for (let j = -2; j < np + 2; j++) { const a = 4 * (i * np + (j + np) % np), p = 4 * (j + 2), d = Math.max(B[a]!, .02), iv = 1 / d; P[p] = d; P[p + 1] = B[a + 1]! * iv; P[p + 2] = B[a + 2]! * iv; P[p + 3] = B[a + 3]! * iv; }
      walls(np, 2, () => cs);
      for (let j = 0; j < np; j++) {
        const b = 4 * (i * np + j), f = 3 * (i * np + j), w = (c: number) => B[b + c]! - k * (F[4 * j + 4 + c]! - F[4 * j + c]!);
        let d = Math.max(w(0), .02); const vr = w(1) / d + fr[f]! * dt, vp = w(2) / d + fr[f + 1]! * dt, x = vr * cq + 2 * vp * sq, y = vp * cq - .5 * vr * sq, s = (w(3) / d + fr[f + 2]! * dt) * loss;
        d = 1 + (d - 1) * rl * damp; row[4 * j] = d; row[4 * j + 1] = d * x * damp; row[4 * j + 2] = d * y * damp; row[4 * j + 3] = d * s;
      }
      shift[i]! += q; let c = Math.floor(shift[i]! / dp + .5); shift[i]! -= c * dp; c = (c % np + np) % np; A.set(row.subarray(0, 4 * (np - c)), 4 * (i * np + c)); A.set(row.subarray(4 * (np - c)), 4 * i * np);
      if (c) { const o = 3 * i * np; rolled.set(fr.subarray(o, o + 3 * np)); fr.set(rolled.subarray(3 * (np - c)), o); fr.set(rolled.subarray(0, 3 * (np - c)), o + 3 * c); }
    }
    steps++;
    if (t >= tsave - 1e-6) {
      for (let i = 0; i < nu; i++) for (let j = 0; j < np; j++) { if (j === 0) yield; const x = j - shift[i]! / dp, fx = Math.floor(x), f = x - fx, a = (fx % np + np) % np, p = 4 * (i * np + a), q = 4 * (i * np + (a + 1) % np), o = 2 * (saved * N + i * np + j); rec[o] = Math.log(Math.max(A[p]! * (1 - f) + A[q]! * f, .02)); rec[o + 1] = A[p + 3]! / A[p]! * (1 - f) + A[q + 3]! / A[q]! * f; }
      saved++; tsave += dts;
    }
  }
  for (let i = 0; i < nu; i++) for (let c = 0; c < 2; c++) {
    yield; let m = 0, v = 0; const each = (f: (o: number) => void) => { for (let k = 0; k < total; k++) for (let j = 0; j < np; j++) f(2 * (k * N + i * np + j) + c); }; each(o => { m += rec[o]!; v += rec[o]! ** 2; });
    m /= total * np; v = Math.sqrt(Math.max(v / (total * np) - m * m, 1e-12)); each(o => { rec[o] = (rec[o]! - m) / v; });
  }
  const maps = new Uint8Array(frames * N * 2);
  for (let k = 0; k < frames; k++) { yield; const x = (k + .5) / blend * Math.PI / 2, a = k < blend ? Math.sin(x) : 1, b = k < blend ? Math.cos(x) : 0; for (let o = 2 * k * N, e = o + 2 * N; o < e; o++) maps[o] = Math.min(255, Math.max(0, (b > 0 ? a * rec[o]! + b * rec[o + 2 * frames * N]! : rec[o]!) * 28 + 112)); }
  return { maps, steps };
}
export const packFlow = (maps: Uint8Array): Float32Array => atOnce(packSteps(maps));
function* packSteps(maps: Uint8Array): Generator<void, Float32Array> {
  const { frames, rows, cells, solved } = FLOW, out = new Float32Array(4 * FLOW_TEXELS), two = solved / rows, v = new Float32Array(cells * frames * 2);
  for (let j = 0; j < rows; j++) {
    const spread = [0, 0]; for (let k = 0; k < frames; k++, yield) for (let i = 0; i < cells; i++) for (let c = 0; c < 2; c++) { let s = 0; for (let q = 0; q < two; q++) s += maps[2 * ((k * solved + j * two + q) * cells + i) + c]!; const x = (s / two + .5 - 112) / 28; v[2 * (k * cells + i) + c] = x; spread[c]! += x * x; }
    const n = spread.map(s => Math.sqrt(s / (frames * cells)));
    for (let k = 0; k < frames; k++, yield) for (let i = 0; i < cells; i++) for (let c = 0; c < 2; c++) { const b = Math.min(255, Math.max(0, Math.round(v[2 * (k * cells + i) + c]! / n[c]! * 28 + 112))), at = (j % 2) * 6 + (i % 3) * 2 + c; out[4 * ((k * rows / 2 + (j >> 1)) * FLOW_WIDE + Math.floor(i / 3)) + Math.floor(at / 3)]! += b * 256 ** (at % 3); }
  }
  return out;
}
export const makeFlow = (r: FlowAsk): FlowMade => atOnce(flowSteps(r));
// source: OURS, a quarter of the cells each way costs a sixteenth a step, and its steps are four times as long
const COARSER = 4;
export function* flowSteps({ seed, small }: FlowAsk): Generator<void, FlowMade> {
  const { frames, solved, cells } = FLOW, by = small ? COARSER : 1, { maps } = yield* solveSteps(seed, solved / by, cells / by, frames);
  return { flow: yield* packSteps(small ? yield* spread(maps, solved / by, cells / by, by) : maps) };
}
function* spread(maps: Uint8Array, rows: number, cells: number, by: number): Generator<void, Uint8Array> {
  const out = new Uint8Array(maps.length * by * by), frames = maps.length / (2 * rows * cells), wide = cells * by;
  for (let k = 0; k < frames; k++) for (let j = 0; j < rows * by; j++) {
    yield;
    const y = Math.min(Math.max((j + .5) / by - .5, 0), rows - 1), low = Math.min(Math.floor(y), rows - 2), fy = y - low;
    for (let i = 0; i < wide; i++) {
      const x = (i + .5) / by - .5 + cells, left = Math.floor(x), fx = x - left, at = (row: number, cell: number) => 2 * ((k * rows + row) * cells + cell % cells);
      for (let c = 0; c < 2; c++) out[2 * ((k * rows * by + j) * wide + i) + c] = Math.round((maps[at(low, left) + c]! * (1 - fx) + maps[at(low, left + 1) + c]! * fx) * (1 - fy) + (maps[at(low + 1, left) + c]! * (1 - fx) + maps[at(low + 1, left + 1) + c]! * fx) * fy);
    }
  }
  return out;
}
