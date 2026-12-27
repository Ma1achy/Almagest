// source: microlensing study multi.py (complex places in Einstein radii)
export type Complex = readonly [number, number];
const add = (a: Complex, b: Complex): Complex => [a[0] + b[0], a[1] + b[1]], sub = (a: Complex, b: Complex): Complex => [a[0] - b[0], a[1] - b[1]], mul = (a: Complex, b: Complex): Complex => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], con = (a: Complex): Complex => [a[0], -a[1]], by = (a: Complex, k: number): Complex => [a[0] * k, a[1] * k], abs = (a: Complex) => Math.hypot(a[0], a[1]);
const div = (a: Complex, b: Complex): Complex => { const m = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / m, (a[1] * b[0] - a[0] * b[1]) / m]; }, O: Complex = [0, 0], I: Complex = [1, 0];
const poly = (a: readonly Complex[], b: readonly Complex[]): Complex[] => { const o: Complex[] = Array.from({ length: a.length + b.length - 1 }, () => O); a.forEach((x, i) => b.forEach((y, j) => { o[i + j] = add(o[i + j]!, mul(x, y)); })); return o; };
const plus = (a: readonly Complex[], b: readonly Complex[], k = 1): Complex[] => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => add(a[i] ?? O, by(b[i] ?? O, k)));
export function imagePolynomial(zeta: Complex, z: readonly Complex[], e: readonly number[]): Complex[] {
  const n = z.length, but = (i: number, f: (j: number) => readonly Complex[], from: Complex[]) => z.reduce<Complex[]>((a, _, j) => j === i ? a : poly(a, f(j)), from), P = but(-1, j => [by(z[j]!, -1), I], [I]);
  let Q: Complex[] = []; for (let i = 0; i < n; i++) Q = plus(Q, but(i, j => [by(z[j]!, -1), I], [[e[i]!, 0]]));
  const R = z.map(q => plus(P.map(p => mul(p, sub(con(zeta), con(q)))), Q)); let c = poly(but(-1, j => R[j]!, [I]), [by(zeta, -1), I]); for (let i = 0; i < n; i++) c = plus(c, poly(but(i, j => R[j]!, [[e[i]!, 0]]), P), -1);
  return c.slice(0, n * n + 2);
}
export function rootsOf(c: readonly Complex[], start?: readonly Complex[]): Complex[] {
  const n = c.length - 1, r: Complex[] = start?.length === n ? [...start] : (() => { let s = 0; for (let i = 0; i < n; i++) s = Math.max(s, 2 * abs(div(c[i]!, c[n]!)) ** (1 / (n - i))); return Array.from({ length: n }, (_, i): Complex => { const q = Math.min(s, 3) * (.35 + .65 * (i + 1) / n), a = 2.399963 * i + .4; return [q * Math.cos(a), q * Math.sin(a)]; }); })();
  for (let it = 0; it < 200; it++) {
    let big = 0;
    for (let i = 0; i < n; i++) {
      let p = c[n]!, d = O, m = abs(p); const a = abs(r[i]!); for (let k = n - 1; k >= 0; k--) { d = add(mul(d, r[i]!), p); p = add(mul(p, r[i]!), c[k]!); m = m * a + abs(c[k]!); }
      if (abs(p) < 4e-16 * m) continue; let s = O; for (let j = 0; j < n; j++) if (j !== i) { const q = sub(r[i]!, r[j]!); if (q[0] || q[1]) s = add(s, div(I, q)); }
      const w: Complex = d[0] || d[1] ? div(p, d) : [1e-3, 1e-3], h = div(w, sub(I, mul(w, s))); r[i] = sub(r[i]!, h); big = Math.max(big, abs(h) / Math.max(abs(r[i]!), 1e-3));
    }
    if (big < 1e-14) break;
  }
  return r;
}
export function shoot(x: Complex, z: readonly Complex[], e: readonly number[]): { at: Complex; det: number; s: Complex } { let a = O, s = O; z.forEach((q, k) => { const d = sub(x, q); a = add(a, div([e[k]!, 0], con(d))); s = add(s, div([e[k]!, 0], mul(d, d))); }); return { at: sub(x, a), det: 1 - (s[0] * s[0] + s[1] * s[1]), s }; }
export function imagesOf(zeta: Complex, z: readonly Complex[], e: readonly number[], store?: { r?: Complex[] }): { at: Complex; light: number }[] {
  let c = imagePolynomial(zeta, z, e); if (abs(c[c.length - 1]!) < 1e-13) { zeta = add(zeta, [1e-9, 1e-9]); c = imagePolynomial(zeta, z, e); } const r = rootsOf(c, store?.r), out: { at: Complex; light: number }[] = []; if (store) store.r = r;
  for (const from of r) {
    let x = from, m = shoot(x, z, e), ok = false; if (abs(sub(m.at, zeta)) > 1e-3 + 1e-2 * Math.abs(m.det)) continue;
    for (let it = 0; it < 8; it++) { const f = sub(zeta, m.at); if (abs(f) < 1e-13 * (1 + abs(zeta))) { ok = true; break; } if (!m.det) break; const h = by(sub(f, mul(con(m.s), con(f))), 1 / m.det); if (abs(h) > .1) break; x = add(x, h); m = shoot(x, z, e); }
    if (!ok && abs(sub(m.at, zeta)) >= 1e-10 || abs(sub(x, from)) > 1e-4 + 1e-6 || out.some(o => abs(sub(o.at, x)) < 1e-11)) continue; out.push({ at: x, light: 1 / m.det });
  }
  return out;
}
export function pointLight(path: readonly Complex[], z: readonly Complex[], e: readonly number[]): number[] {
  const n = z.length, store: { r?: Complex[] } = {}; return path.map(p => { let i = imagesOf(p, z, e, store); if (i.length % 2 !== (n + 1) % 2 || i.length < n + 1) { store.r = undefined; i = imagesOf(p, z, e, store); } return i.reduce((a, x) => a + Math.abs(x.light), 0); });
}
export function criticalCurve(z: readonly Complex[], e: readonly number[], count = 720): { crit: Complex[]; caus: Complex[] } {
  const sq = (j: number): Complex[] => poly([by(z[j]!, -1), I], [by(z[j]!, -1), I]), P2 = z.reduce<Complex[]>((a, _, j) => poly(a, sq(j)), [I]); let S: Complex[] = []; z.forEach((_, i) => { S = plus(S, z.reduce<Complex[]>((a, _, j) => j === i ? a : poly(a, sq(j)), [[e[i]!, 0]])); });
  const crit: Complex[] = []; let r: Complex[] | undefined; for (let p = 0; p < count; p++) { const a = 2 * Math.PI * p / count, w: Complex = [Math.cos(a), Math.sin(a)]; r = rootsOf(plus(P2.map(q => mul(q, w)), S, -1), r); crit.push(...r); } return { crit, caus: crit.map(x => shoot(x, z, e).at) };
}
export function fillLight(zeta: Complex, rho: number, gam: number, z: readonly Complex[], e: readonly number[], h: number, curve: { crit: readonly Complex[]; caus: readonly Complex[] }, most = 2.5e6): number {
  const seen = new Set<number>(), stack: number[] = [], org = z[z.length - 1]!, W = 2 ** 24, put = (a: number, b: number) => { const k = (a + W) * 2 * W + b + W; if (!seen.has(k)) { seen.add(k); stack.push(a, b); } }, from = (x: Complex) => put(Math.floor((x[0] - org[0]) / h), Math.floor((x[1] - org[1]) / h));
  for (const i of imagesOf(zeta, z, e)) from(i.at); curve.caus.forEach((c, j) => { if (abs(sub(c, zeta)) <= rho * 1.02) from(curve.crit[j]!); }); let tot = 0;
  while (stack.length && seen.size < most) {
    const b = stack.pop()!, a = stack.pop()!, m = shoot([org[0] + (a + .5) * h, org[1] + (b + .5) * h], z, e), y = sub(m.at, zeta), d = abs(y), w: Complex = d > 0 ? by(y, 1 / d) : I, g = con(add(con(w), mul(m.s, w))), gx = Math.abs(g[0]) * h, gy = Math.abs(g[1]) * h, lo = Math.min(gx, gy), hi = Math.max(gx, gy), t = rho - d;
    if (t <= -(lo + hi) / 2) continue; let cov = 1; if (t < (lo + hi) / 2) { const q = Math.abs(t), c = q <= (hi - lo) / 2 ? .5 - q / hi : lo > 0 ? ((lo + hi) / 2 - q) ** 2 / (2 * lo * hi) : 0; cov = t > 0 ? 1 - c : c; }
    if (t > 4 * (lo + hi)) tot += 1 - gam * (1 - 1.5 * Math.sqrt(Math.max(1 - (d / rho) ** 2, 0)));
    else { const l = Math.max(lo, .02 * hi), p2 = (l + hi) / 2, m2 = (hi - l) / 2; let s = 0; for (const [v, k] of [[t + p2, 1], [t + m2, -1], [t - m2, -1], [t - p2, 1]] as const) if (v > 0) s += k * v ** 2.5; s *= .37712361663282534 / (l * hi * Math.sqrt(rho)) * Math.sqrt(1 - Math.min(Math.max(t, 0) / rho, 1) / 2); tot += cov * (1 - gam) + 1.5 * gam * s; }
    for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) put(a + p, b + q);
  }
  return tot * h * h / (Math.PI * rho * rho);
}
export function starLightCurve(path: readonly Complex[], rho: number, gam: number, z: readonly Complex[], e: readonly number[], cells = 24, near = 3): number[] {
  const K = Array.from({ length: 8 }, (_, i): Complex => [Math.cos(Math.PI / 4 * i), Math.sin(Math.PI / 4 * i)]), at = (k: Complex) => pointLight(path.map(p => add(p, k)), z, e), A0 = at(O), ring = K.map(k => at(by(k, rho))), inner = [0, 2, 4, 6].map(i => at(by(K[i]!, .5 * rho))), curve = criticalCurve(z, e, 4000);
  return path.map((p, i) => {
    const mean = (l: number[][]) => l.reduce((a, x) => a + x[i]!, 0) / l.length - A0[i]!, pl = mean([0, 2, 4, 6].map(k => ring[k]!)), cr = mean([1, 3, 5, 7].map(k => ring[k]!)), half = mean(inner), A2 = (16 * half - pl) / 3, A4 = (pl + cr) / 2 - A2, sum = A0[i]! + A2 / 2 * (1 - gam / 5) + A4 / 3 * (1 - 11 * gam / 35); let dist = Infinity; for (const c of curve.caus) dist = Math.min(dist, abs(sub(c, p)));
    let far = Math.min(Math.max(Math.min(dist / rho - near, 2 - 1e3 * Math.abs(A4) / A0[i]!), 0), 1); far = far * far * (3 - 2 * far); return far < 1 ? far * sum + (1 - far) * fillLight(p, rho, gam, z, e, rho / cells, curve) : sum;
  });
}
export const twoLenses = (s: number, q: number): { z: Complex[]; e: number[] } => ({ z: [[-s * q / (1 + q), 0], [s / (1 + q), 0]], e: [1 / (1 + q), q / (1 + q)] });
export const straight = (t: number, t0: number, u0: number, te: number, alpha: number): Complex => mul([(t - t0) / te, u0], [Math.cos(alpha), Math.sin(alpha)]);
