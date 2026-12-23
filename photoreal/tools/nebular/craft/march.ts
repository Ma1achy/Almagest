// CPU picture of one region: hii_begin / hii_limit / hii_step of hii-march.wgsl for one region seen from far away,
// with the crafted gas hooked in as crafted-march.wgsl does it.
import { octEncode, octWrap, shellDepth, shellVolume } from '../../../src/photometric/physics/nebular/front';
import { craftDensity, type CraftSample } from '../../../src/photometric/physics/nebular/crafted';
import { refill, SKIN } from '../../../src/photometric/physics/nebular/crafted-front';
import { youngRay } from '../../../src/photometric/physics/nebular/young';
import { edgeIntegral, edgeValue } from '../../../src/photometric/volume/hii-map';
import { eddyStrain, stirFine, stirLength, stirPush, STIR_STRAINS } from '../../../src/photometric/physics/nebular/stir';
import type { Region, Scene, V3 } from './region';
import { highShare, lineMix, RIM } from '../../../src/photometric/volume/hii-clusters';
import { lagOut } from './field';
// HII_ANGLE and hii_shift of hii-march.wgsl.
const ANGLE = 0.028, shift = (R: number, lag: number) => R * (Math.exp(clamp(-0.5 * lag / R, -0.7, 0.35)) - 1);
const RECOMB = 7.61e-7, clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mean = (d0: number, d1: number, k: number, a: number) => Math.abs(d1 - d0) < 0.02 * a ? edgeValue(0.5 * (d0 + d1), k, a) : (edgeIntegral(d1, k, a) - edgeIntegral(d0, k, a)) / (d1 - d0);
/** Mean over a step of a softened 0..1 step at 0, x running from x0 to x1. */
const softplus = (x: number) => x > 30 ? x : x < -30 ? 0 : Math.log1p(Math.exp(x));
const past = (x0: number, x1: number, s: number) => Math.abs(x1 - x0) < 0.02 * s ? 1 / (1 + Math.exp(-clamp((x0 + x1) / 2 / s, -40, 40))) : s * (softplus(x1 / s) - softplus(x0 / s)) / (x1 - x0);

const solidOf = (t: number, n: number) => { const a = (2 * (t % n) + 1) / n - 1, b = (2 * Math.floor(t / n) + 1) / n - 1, x = Math.abs(a), y = Math.abs(b), z = 1 - x - y, u = z < 0 ? 1 - y : x, v = z < 0 ? 1 - x : y; return (u * u + v * v + z * z) ** -1.5; };

/**
 * vt_ion_clumps with the filling law of a region this wide (hii-clusters.ts): lognormal gas whose light fills a share e of
 * its volume has ln n spread by sqrt(ln(1/e) / 3), so its light goes as the field (ln rms 2.23) to the power 2 / 2.23 of
 * that. The mean of that power at a footprint follows from the measured one of 0.4. CLUMPS: a fixed power instead.
 */
const FIXED = Number(process.env.CLUMPS ?? 0);
function ionClumps(phi: number, width: number, R: number) {
  const e = clamp(0.03 * (30 / R) ** 2, 0.01, 0.3), p = FIXED || 0.518 * Math.sqrt(-Math.log(e));
  return Math.max(phi, 1e-6) ** p / (0.55 + 0.45 * width / (width + 12)) ** (p * (1 - p) / 0.24);
}


const READ_DEPTH = Number(process.env.READ_DEPTH ?? 0.05);
/** HII_STRIDE of hii-march.wgsl; STEP shortens every step in a region, for a reference picture. */
const LIVE = process.env.LIVE !== '0', MOST = Number(process.env.MOST ?? 1);
const STRIDE = 0.6, STEP = Number(process.env.STEP ?? 1);
export class Painter {
  readonly R0: number; readonly lit: number; readonly own: number;
  private readonly N: number; private readonly qH: number; private readonly L: number;
  private readonly swept: Float32Array; private readonly lnR: Float32Array;
  private readonly s: CraftSample = { n: 0, radius: 1, gap: 1e9 };
  readonly g: Region;
  /** Light by source when set, 3 bands each: high-ion lines, hydrogen and continuum, low-ion lines, scattered starlight, scattered line light; then V depth of dust in ionised gas, wall, clouds. */
  parts: Float64Array | null = null;
  private readonly shareUsed: number;
  constructor(private sc: Scene, g: Region) {
    let m = g.map;
    this.mix = lineMix(g.c);
    // The map as the march reads it: the level whose texels are nearest to ANGLE.
    const l = Math.round(Math.max(0, Math.log2(ANGLE / (3.5449 / m.n)))), n = m.n >> l, c = 1 << l;
    const down = (a: Float32Array, ln = false) => {
      const o = new Float32Array(n * n);
      for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) o[(i >> l) + n * (j >> l)]! += (ln ? Math.log(a[i + m.n * j]! + 1e-9) : a[i + m.n * j]!) / (c * c);
      return ln ? o.map(Math.exp) : o;
    };
    const R = down(m.R, true), wall = down(m.wall.map((x, t) => x / m.R[t]!)).map((x, t) => x * R[t]!);
    m = { ...m, n, R, wall, K: down(m.K), w: down(m.w), absorbed: down(m.absorbed), swept: down(m.swept, true), closed: down(m.closed) };
    this.g = { ...g, map: m };
    this.shareUsed = m.absorbed.reduce((a, x, t) => a + x * solidOf(t, n), 0) / m.absorbed.reduce((a, _, t) => a + solidOf(t, n), 0);
    this.R0 = m.meanR; this.N = m.n; this.qH = m.qH / 1e49 * (g.craftMap?.balance ?? 1) * (1 - (g.young?.caught ?? 0)); this.L = stirLength(m.meanR);
    this.lit = 1.3 * Math.min(2.6 * m.meanR, 0.85 * g.rMax); this.own = Math.max(this.lit, 5 * g.c.sigmaPc);
    this.swept = m.swept.map(x => x / 3.0857e18 * (1 - (g.craft?.share ?? 0))); this.lnR = m.R.map(x => Math.log(x));
    const c0 = m.n / 16; this.wideR = new Float64Array(256); this.wideS = new Float64Array(256);
    for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) { const o = Math.floor(i / c0) + 16 * Math.floor(j / c0); this.wideR[o]! += this.lnR[i + m.n * j]! / c0 ** 2; this.wideS[o]! += Math.log(this.swept[i + m.n * j]! + 1e-3) / c0 ** 2; }
  }
  private readonly flow = new Float64Array(3);
  private readonly wideR: Float64Array; private readonly wideS: Float64Array;
  /** hii_flow: displacement (eddy sizes) at a strain. */
  private carry(u: number[], strain: number, out: Float64Array) {
    out.fill(0); const f = this.sc.flows, s0 = STIR_STRAINS[0]!;
    if (strain <= s0) { f[0]!(u, strain / s0, out); return; }
    const x = Math.min(Math.log2(strain / s0), 1.999), l = Math.floor(x), t = 2 ** (x - l) - 1; f[l]!(u, 1 - t, out); f[l + 1]!(u, t, out);
  }
  private readonly y = new Float64Array(3);
  /** hii_layers and hii_lines of hii-march.wgsl: band light of the lines that shine here. */
  private layers(s: number, rho: number, x: number) {
    const m = this.mix, c = this.sc.colour, hi = highShare(s, Math.max(rho, 0.05), Math.max(x, 0.02), m.edge), h = m.high * hi / m.mean, l = m.low * (1 - hi + RIM.light * Math.exp(-s / RIM.depth)) / (1.028 - m.mean);
    for (let b = 0; b < 3; b++) this.lit3[b] = c[b]! * h + c[4 + b]! + c[8 + b]! * l;
    return this.lit3;
  }
  private readonly lit3 = new Float64Array(3);
  private readonly mix: ReturnType<typeof lineMix>;
  private readonly kn = Array.from({ length: 2 }, () => new Float64Array(15));
  /** Front and crafted numbers toward p: r, R, K, w, used, soft, swept, wall, closed, then crafted a, b, rho, c. */
  private knot(px: number, py: number, pz: number, pix: number, o: Float64Array, craft: boolean) {
    const L3 = 3 * this.L, u = [px / L3 + 0.31, py / L3 + 0.77, pz / L3 + 0.13], fine = 1 - smooth(0.02, 0.08, pix / L3), r0 = Math.sqrt(px * px + py * py + pz * pz);
    const A = this.sc.tile(u), ease = r0 / (r0 + 0.15 * this.R0), push = stirPush(this.L) * ease, small = stirFine(this.L) / stirPush(this.L);
    let sx = A[0]!, sy = A[1]!, sz = A[2]!;
    if (fine > 0) { const B = this.sc.tile([8 * u[0]! + 0.2, 8 * u[1]! + 0.6, 8 * u[2]! + 0.4]); sx += small * fine * B[0]!; sy += small * fine * B[1]!; sz += small * fine * B[2]!; }
    sx *= push; sy *= push; sz *= push;
    if (LIVE) {
      // hii_stir: the front's own speed that way sets how far the eddies carry it.
      const [cu, cv] = octEncode([px, py, pz]), W = 16, fu = cu * W - 0.5, fv = cv * W - 0.5, i = Math.floor(fu), j = Math.floor(fv), a = fu - i, b = fv - j; let lr = 0, ls = 0;
      for (let q = 0; q < 4; q++) { let ii = i + (q & 1), jj = j + (q >> 1); const wt = (q & 1 ? a : 1 - a) * (q >> 1 ? b : 1 - b); if (ii < 0 || jj < 0 || ii >= W || jj >= W) [ii, jj] = octWrap(ii, jj, W); lr += wt * this.wideR[ii + W * jj]!; ls += wt * this.wideS[ii + W * jj]!; }
      const R = Math.exp(lr), n0 = 3 * Math.exp(ls) / R, nII = Math.sqrt(3 * this.qH / (4 * Math.PI * RECOMB * R ** 3)), L = this.L, c = this.g.c, age = Math.max(c.ageMyr, 0.02), D = this.flow, ws = [Math.min(eddyStrain(L, c.eddy, age, n0, nII), MOST), Math.min(eddyStrain(L / 8, c.eddy, age, n0, nII), MOST)];
      this.carry(u, ws[0]!, D); sx = L * D[0]!; sy = L * D[1]!; sz = L * D[2]!;
      if (fine > 0) { this.carry([8 * (u[0]! + sx / L3) + 0.2, 8 * (u[1]! + sy / L3) + 0.6, 8 * (u[2]! + sz / L3) + 0.4], ws[1]!, D); sx += L / 8 * fine * D[0]!; sy += L / 8 * fine * D[1]!; sz += L / 8 * fine * D[2]!; }
      sx *= ease; sy *= ease; sz *= ease;
    }
    const x = px + sx, y = py + sy, z = pz + sz, r = Math.max(Math.sqrt(x * x + y * y + z * z), 1e-6), m = this.g.map, n = this.N;
    const [eu, ev] = octEncode([x, y, z]), fu = eu * n - 0.5, fv = ev * n - 0.5, i = Math.floor(fu), j = Math.floor(fv), a = fu - i, b = fv - j;
    let lr = 0, gu2 = 0, gv2 = 0, K = 0, w = 0, used = 0, ls = 0, wall = 0, closed = 0;
    for (let q = 0; q < 4; q++) {
      const dx = q & 1, dy = q >> 1, wt = (dx ? a : 1 - a) * (dy ? b : 1 - b);
      let ii = i + dx, jj = j + dy;
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) [ii, jj] = octWrap(ii, jj, n);
      const t = ii + n * jj;
      lr += wt * this.lnR[t]!; gu2 += (dx ? 1 : -1) * (dy ? b : 1 - b) * this.lnR[t]!; gv2 += (dy ? 1 : -1) * (dx ? a : 1 - a) * this.lnR[t]!; K += wt * m.K[t]!; w += wt * m.w[t]!; used += wt * m.absorbed[t]!; ls += wt * Math.log(this.swept[t]! + 1e-3); wall += wt * m.wall[t]! / m.R[t]!; closed += wt * m.closed[t]!;
    }
    const R = Math.exp(lr), open = 0.2 * (1 - closed) * R, soft = Math.max(Math.sqrt(0.5 * pix * pix / 12 + open * open), 1e-3 * R);
    o[0] = r; o[1] = R; o[2] = K; o[3] = w; o[4] = used; o[5] = soft; o[6] = Math.exp(ls); o[7] = Math.max(wall * R, soft); o[8] = closed;
    o[12] = 0; o[13] = r0;
    // Change of ln R per radian: the front leans by this much from the sphere through it.
    o[14] = Math.hypot(gu2, gv2) * n / 3.5449;
    if (!craft) return;
    // The pieces are not stirred, so their map is read where the point really is.
    const C = this.g.craftMap!.data, nc = Math.sqrt(C.length / 4), [cu, cv] = octEncode([px, py, pz]), gu = cu * nc - 0.5, gv = cv * nc - 0.5, i2 = Math.floor(gu), j2 = Math.floor(gv), a2 = gu - i2, b2 = gv - j2;
    let la = 0, lb = 0, lp = 0, c = 0;
    for (let q = 0; q < 4; q++) {
      const dx = q & 1, dy = q >> 1, wt = (dx ? a2 : 1 - a2) * (dy ? b2 : 1 - b2);
      let ii = i2 + dx, jj = j2 + dy;
      if (ii < 0 || jj < 0 || ii >= nc || jj >= nc) [ii, jj] = octWrap(ii, jj, nc);
      const t = 4 * (ii + nc * jj);
      la += wt * C[t]!; lb += wt * C[t + 1]!; lp += wt * C[t + 2]!; c += wt * C[t + 3]!;
    }
    if (c < 1e-3) return;
    o[9] = this.R0 * Math.exp(la / c); o[10] = this.R0 * Math.exp(lb / c); o[11] = this.R0 * Math.exp(lp / c); o[12] = c;
  }
  /** Light (3 bands) and V optical depth along o + t v, t from t0 to t1 (pc from the star). `noise`: 0..1. steps come back in out[4]. */
  ray(o: V3, v: V3, t0: number, t1: number, pix: number, noise: number, out: Float64Array) {
    const { sc, g } = this, col = sc.colour, cen = g.c.centre, u = 1 / sc.pc, kx = sc.grain, wide = g.cloud.wide, at = g.cloud.at, giant = g.cloud.giantAt, s2 = g.cloud.sigma ** 2;
    const tau = g.tau, tex = 3.5449 / this.N, ids: number[] = [];
    if (g.craft) g.craft.pieces.forEach((p, i) => {
      const x = p.centre[0] - o[0], y = p.centre[1] - o[1], z = p.centre[2] - o[2], b = x * v[0] + y * v[1] + z * v[2];
      if (x * x + y * y + z * z - b * b < p.reach ** 2) ids.push(i);
    });
    const craft = !!g.craft;
    let I0 = 0, I1 = 0, I2 = 0, T0 = 1, T1 = 1, T2 = 1, depth = 0, t = t0, steps = 0, was = 0, held = false, A = this.kn[0]!, B = this.kn[1]!, gap = 1e9;
    const lum = g.stars.length || g.core > 0 ? sc.stars * g.c.massMsun : 0;
    // Small bodies: each one's light sits at one depth.
    const near: { t: number; h: number; l: number; dust: number }[] = [];
    if (g.young) for (const b of g.young.bodies) { const at2 = youngRay(b, o, v, pix, noise, this.y); if (at2 === at2 && at2 > t0 && at2 < t1) near.push({ t: at2, h: this.y[0]!, l: this.y[1]!, dust: this.y[2]! }); }
    near.sort((p, q) => p.t - q.t);
    let next = 0;
    while (t < t1 && steps < 3000) {
      steps++;
      const x0 = o[0] + t * v[0], y0 = o[1] + t * v[1], z0 = o[2] + t * v[2], r = Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0), inner = r <= this.lit;
      let dt: number, fine = 0;
      // Cosine between the ray and the way to the star. The front cannot come nearer faster than its lean allows at this angle.
      const radial = Math.min(1, Math.abs(x0 * v[0] + y0 * v[1] + z0 * v[2]) / Math.max(r, 1e-6));
      if (!inner) dt = Math.min(Math.max(r - this.lit, 0.05 * this.lit), 0.25 * r);
      else {
        const front = held ? Math.min(Math.abs(A[1]! - A[0]!), A[12]! > 0 ? Math.abs(A[9]! - A[13]!) : 1e9) : 0;
        dt = Math.min(Math.max(1.5 * pix, (front < 1.5 * tex * r ? 0.35 : 0.7) * tex * r, STRIDE / (radial + Math.max(1, A[14]!) * Math.sqrt(1 - radial * radial)) * Math.max(0, front - 1.5 * tex * r)), 0.1 * this.lit); if (held && A[3]! > 0.02) dt = Math.min(dt, Math.max(1.5 * pix, 0.7 * tex * r, 0.5 * Math.abs(A[0]! - A[3]! * A[1]!), 0.12 * A[3]! * A[1]!)); fine = 0.6 * Math.min(dt, Math.max(1.5 * pix, 0.7 * tex * r));
      }
      // Each ray has its own pace, as in hii_limit: equal steps print the same error beside the same error, as ribs.
      if (inner) dt *= STEP * (0.7 + 0.6 * noise);
      if (ids.length) {
        const s = craftDensity(g.craft!, sc.tile, [x0, y0, z0], pix, this.s, ids); gap = s.gap;
        dt = Math.min(dt, Math.max(gap, 1.2 * pix));
      }
      dt = Math.min(dt, Math.max(g.pace(cen[0] + x0 * u, cen[1] + y0 * u, cen[2] + z0 * u), 1.2 * pix));
      if (t + dt > t1) dt = t1 - t;
      const h = t + dt * noise, x = o[0] + h * v[0], y = o[1] + h * v[1], z = o[2] + h * v[2], width = Math.max(pix, inner ? fine : 0.35 * dt);
      const wx = cen[0] + x * u, wy = cen[1] + y * u, wz = cen[2] + z * u, m = g.from(wx, wy, wz), [wx1, wy1, wz1] = m.from, dense = m.dense; let phi = sc.field(wx1, wy1, wz1, width * u, undefined, width * u, m.drawn);
      const qx = x - at[0], qy = y - at[1], qz = z - at[2], gx = x - giant[0], gy = y - giant[1], gz = z - giant[2], gg = gx * gx + gy * gy + gz * gz;
      const gasHere = dense * g.mean((wx1 - cen[0]) / u, (wy1 - cen[1]) / u, (wz1 - cen[2]) / u), birth = g.cloud.peak * Math.exp(-0.5 * Math.min((qx * qx + qy * qy + qz * qz) / s2, 80)) + g.cloud.giantPeak * Math.max(Math.exp(-4.5 * gg / (wide * wide)) - 0.011109, 0) / 0.988891;
      // Thick dust is read several times a step and averaged, as ks_region_dust does: one read a step leaves black dots.
      const reads = 2 ** Math.round(Math.log2(clamp(Math.min(kx[0]!.k * T0 * (gasHere + birth) * tau * dt / READ_DEPTH, dt / pix), 1, 16)));
      if (reads > 1) {
        phi = 0;
        for (let i = 0; i < reads; i++) { const q = (t + dt * (i + noise) / reads), m = g.from(cen[0] + (o[0] + q * v[0]) * u, cen[1] + (o[1] + q * v[1]) * u, cen[2] + (o[2] + q * v[2]) * u); phi += m.dense / dense * sc.field(m.from[0], m.from[1], m.from[2], width * u, undefined, width * u, m.drawn) / reads; }
      }
      const disc = gasHere * phi * tau;
      const clouds = phi * tau * birth;
      const nc = ids.length ? craftDensity(g.craft!, sc.tile, [x, y, z], pix, this.s, ids).n : 0;
      let a0 = 0, a1 = 0, a2 = 0, dust = disc + clouds + nc * tau;
      if (inner) {
        sc.field.pair(wx1, wy1, wz1, width * u, Math.max(2 * tex * r, width) * u, m.drawn);
        const wideField = lagOut.wide, clump = lagOut.lag * sc.pc;
        if (!held) { this.knot(x0, y0, z0, pix, A, craft); was = clump; }
        this.knot(o[0] + (t + dt) * v[0], o[1] + (t + dt) * v[1], o[2] + (t + dt) * v[2], pix, B, craft);
        held = true;
        const R = Math.sqrt(A[1]! * B[1]!), K = 0.5 * (A[2]! + B[2]!), w = 0.5 * (A[3]! + B[3]!), a = 0.5 * (A[5]! + B[5]!), k = K / R, D = R * (1 - w);
        const b0 = A[1]! - A[0]!, b1 = B[1]! - B[0]!, d0 = b0 + shift(A[1]!, was), d1 = b1 + shift(B[1]!, clump), dm = 0.5 * (d0 + d1), used = 0.5 * (A[4]! + B[4]!);
        const V = Math.max(shellVolume(K, w), 1e-5), cut = Math.exp(-clamp(k * D, -60, 60)), window = (1 - smooth(0.85 * this.lit, this.lit, r)) * (1 - (1 - 0.5 * (A[8]! + B[8]!)) * smooth(0.35, 1, 1.3 * r / this.lit));
        const J = used * this.qH / (4 * Math.PI * (R ** 3 * V + 2 * a * a * R * shellDepth(K, w)));
        let glow = window * Math.max(0, mean(d0, d1, k, a) - cut * mean(Math.min(b0, d0) - D, Math.min(b1, d1) - D, k, a)) * J * ionClumps(phi, width, R);
        const x3 = phi / Math.max(wideField, 1e-4), hn = (disc + clouds) / tau, warm = Math.sqrt(3 * this.g.c.q / 1e49 * 0.7 / (4 * Math.PI * RECOMB * Math.max(r, 0.01) ** 3)), yy = hn / (1.6 * hn / Math.max(x3, 1e-3) + 4 * warm + 1e-20), ion3 = 1 / (1 + yy ** 4); glow *= ion3;
        const left = (q: number) => { const e = clamp(1 - q / R, w, 1); return e <= w ? 1 : 1 - clamp(Math.exp(-K * (1 - e)) * e ** 3 * shellVolume(K * e, w / e) / V, 0, 1); };
        // Crafted gas: shadow, what comes back behind it, and the skin.
        let c = 0, shade = 0, behind = 0, skin = 0, skinLeft = 0;
        const cA = A[12]!, cB = B[12]!;
        if (cA > 0 || cB > 0) {
          c = 0.5 * (cA + cB);
          const P = cA > 0 ? A : B, Q = cB > 0 ? B : A, rho = 0.5 * (P[11]! + Q[11]!), am = 0.5 * (P[9]! + Q[9]!), bm = 0.5 * (P[10]! + Q[10]!), hs = Math.max(SKIN * rho, 0.5 * pix), sa = Math.max(0.35 * pix, 0.25 * hs), back = refill(am, bm, rho, R);
          const e0 = P[9]! - A[13]!, e1 = Q[9]! - B[13]!;
          shade = past(-e0, -e1, sa); behind = past(A[13]! - P[10]!, B[13]! - Q[10]!, Math.max(0.5 * rho, sa));
          if (am < R) {
            const share = 1 - used * (1 - left(R - am)), S = am / hs;
            const JS = share * this.qH / (4 * Math.PI * (am ** 3 * shellVolume(S, 0) + 2 * sa * sa * am * shellDepth(S, 0)));
            skin = c * window * JS * mean(e0, e1, 1 / hs, sa);
            skinLeft = share * (1 - Math.exp(-Math.max(0.5 * (e0 + e1), 0) / hs));
          }
          glow *= Math.max(1 - c * (shade - behind * back), 0);
          behind *= 1 - back;
        }
        if (glow > 0) {
          const L = this.layers(1 - used * (1 - 0.5 * (left(d0) + left(d1))), r / R, x3), e = sc.line * glow * dt;
          a0 += e * L[0]!; a1 += e * L[1]!; a2 += e * L[2]!;
          if (this.parts) {
            const s4 = 1 - used * (1 - 0.5 * (left(d0) + left(d1))), m4 = this.mix, hi = highShare(s4, Math.max(r / R, 0.05), Math.max(x3, 0.02), m4.edge), hh = m4.high * hi / m4.mean, ll = m4.low * (1 - hi + RIM.light * Math.exp(-s4 / RIM.depth)) / (1.028 - m4.mean);
            for (let b = 0; b < 3; b++) { const T = b === 0 ? T0 : b === 1 ? T1 : T2; this.parts[b]! += T * e * col[b]! * hh; this.parts[3 + b]! += T * e * col[4 + b]!; this.parts[6 + b]! += T * e * col[8 + b]! * ll; }
          }
        }
        if (skin > 0) {
          const L = this.layers(skinLeft, 1, 3), e = sc.line * skin * dt;
          a0 += e * L[0]!; a1 += e * L[1]!; a2 += e * L[2]!;
        }
        const inside = ion3 * window * (dm < 0 ? 0.5 * Math.exp(Math.max(dm / a, -80)) : 1 - 0.5 * Math.exp(-Math.min(dm / a, 80)));
        const W = Math.max(0.5 * (A[7]! + B[7]!), a), e = W / R, nw = 0.5 * (A[8]! + B[8]!) * 0.5 * (A[6]! + B[6]!) / (W * (1 + 2 * e + 2 * e * e)), e0 = Math.exp(Math.min(d0, 0) / W), e1 = Math.exp(Math.min(d1, 0) / W);
        const wall = window * nw * tau * (Math.abs(d1 - d0) < 0.02 * W ? (dm < 0 ? Math.exp(dm / W) : 0) : W * (e1 - e0) / (d1 - d0)), ion = Math.sqrt((glow + skin) / RECOMB) * tau;
        // A piece keeps its gas where no light reaches it; the scene's own field grains it below the map's detail.
        const kept = nc * tau * (1 - inside * (1 - c * shade)) * clamp(phi / Math.max(wideField, 1e-4), 0.2, 4);
        dust = (disc + clouds) * (1 - inside) + wall + ion + kept;
        const rm = Math.max(0.5 * (A[0]! + B[0]!), 0.02 * R), skinned = c * shade * nc * tau * Math.max(-0.5 * ((cA > 0 ? A[9]! : B[9]!) - A[13]! + (cB > 0 ? B[9]! : A[9]!) - B[13]!), 0);
        if (this.parts) { this.parts[15]! += ion * dt; this.parts[16]! += wall * dt; this.parts[17]! += (disc + clouds) * (1 - inside) * dt; }
        const half = Math.max(0.5 * k, 1e-3 / R), crossed = Math.sqrt(J / RECOMB) * tau * Math.max(Math.exp(-half * clamp(dm, 0, D)) - Math.exp(-half * D), 0) / half;
        const through = crossed + nw * tau * W * (1 - Math.exp(Math.min(dm, 0) / W)) + Math.max(-dm, 0) * (disc * (1 - inside) + clouds) + skinned;
        const mu = -(x * v[0] + y * v[1] + z * v[2]) / Math.max(Math.sqrt(x * x + y * y + z * z), 1e-6), base = window / (4 * Math.PI) * (1 - c * behind) * dust * dt, ofStars = lum / (rm * rm), ofGas = sc.line * this.qH * this.shareUsed / (r * r + 0.5 * R * R);
        for (let b = 0; b < 3; b++) {
          const q = kx[b]!, f = base * Math.exp(-Math.min(q.k * through, 60)) * (1 - q.g * q.g) / Math.max(1 + q.g * q.g - 2 * q.g * mu, 1e-3) ** 1.5 * (col[12 + b]! * ofStars + (col[b]! * this.mix.high + col[4 + b]! + col[8 + b]! * this.mix.low) * ofGas) * q.k * q.albedo;
          if (this.parts) { const T = b === 0 ? T0 : b === 1 ? T1 : T2, st = col[12 + b]! * ofStars, all = st + (col[b]! * this.mix.high + col[4 + b]! + col[8 + b]! * this.mix.low) * ofGas; this.parts[9 + b]! += T * f * st / all; this.parts[12 + b]! += T * f * (1 - st / all); }
          if (b === 0) a0 += f; else if (b === 1) a1 += f; else a2 += f;
        }
        was = clump;
        const S = A; A = B; B = S;
      } else held = false;
      while (next < near.length && near[next]!.t < t + dt) {
        const n = near[next++]!, e = sc.line;
        I0 += T0 * e * ((n.h + n.l) * col[4]! + 0.3 * n.h * col[0]! + 2 * n.l * col[8]!); I1 += T1 * e * ((n.h + n.l) * col[5]! + 0.3 * n.h * col[1]! + 2 * n.l * col[9]!); I2 += T2 * e * ((n.h + n.l) * col[6]! + 0.3 * n.h * col[2]! + 2 * n.l * col[10]!);
        T0 *= Math.exp(-kx[0]!.k * n.dust); T1 *= Math.exp(-kx[1]!.k * n.dust); T2 *= Math.exp(-kx[2]!.k * n.dust); depth += n.dust;
      }
      const dx = dust * dt, x0k = kx[0]!.k * dx, x1k = kx[1]!.k * dx, x2k = kx[2]!.k * dx;
      I0 += T0 * a0 * self(x0k); I1 += T1 * a1 * self(x1k); I2 += T2 * a2 * self(x2k);
      T0 *= Math.exp(-x0k); T1 *= Math.exp(-x1k); T2 *= Math.exp(-x2k); depth += dx;
      t += dt;
      if (T0 < 1e-3) break;
    }
    out[0] = I0; out[1] = I1; out[2] = I2; out[3] = depth; out[4] = steps;
    return out;
  }
}
const self = (x: number) => x < 1e-4 ? 1 - x / 2 : (1 - Math.exp(-x)) / x;
