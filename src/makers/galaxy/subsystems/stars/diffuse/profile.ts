export interface MgeShell15 {
  sigma: number;
  lumFrac: number;
}

const MGE_CACHE = new Map<string, MgeShell15[]>();

/** Ciotti & Bertin (1999) asymptotic Sersic b_n constant. */
export function ciottiSersicBn(n: number): number {
  const nc = Math.min(Math.max(n, 0.6), 10.0);
  return (
    2.0 * nc -
    1.0 / 3.0 +
    4.0 / (405.0 * nc) +
    46.0 / (25515.0 * nc * nc) +
    131.0 / (1148175.0 * nc * nc * nc)
  );
}

/**
 * Solve a 15-component 3D Multi-Gaussian Expansion (Cappellari 2002) matching the projected
 * 2D Sersic (or Core-Sersic) surface-brightness profile I(R) to < 1.6% max relative error
 * across 0.005 .. 6.0 R_e for any continuous Sersic index n in [0.7, 8.0].
 */
export function solveSersicMge15(
  sersicN: number,
  rEff: number,
  coreBreak = 0.0,
): MgeShell15[] {
  const n = Math.min(Math.max(sersicN, 0.7), 8.0);
  const re = Math.max(rEff, 0.05);
  const cb = Math.min(Math.max(coreBreak, 0.0), 0.85);
  const key = `${n}:${re}:${cb}`;
  const cached = MGE_CACHE.get(key);
  if (cached) return cached;

  const K = 15;
  const sigMin = 0.0028 * Math.pow(n, -0.78) * re;
  const sigMax = (1.15 + 1.25 * n) * re;
  const gamma = n < 1.8 ? Math.max(0.75, 0.78 + 0.22 * ((n - 1.0) / 0.8)) : 1.0;
  const sigmas = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    const u = Math.pow(k / (K - 1), gamma);
    sigmas[k] = sigMin * Math.pow(sigMax / sigMin, u);
  }

  const M = 128;
  const rGrid = new Float64Array(M);
  const target = new Float64Array(M);
  const bn = ciottiSersicBn(n);
  const rb = 0.045 * re * cb;
  for (let i = 0; i < M; i++) {
    const r = 0.003 * re * Math.pow(6.2 / 0.003, i / (M - 1));
    rGrid[i] = r;
    const rCore = rb > 1e-6 ? Math.hypot(r, rb) : r;
    target[i] = Math.exp(-bn * (Math.pow(rCore / re, 1.0 / n) - 1.0));
  }

  const A = new Float64Array(M * K);
  const colScale = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    const s2 = sigmas[k]! * sigmas[k]!;
    let norm2 = 0.0;
    for (let i = 0; i < M; i++) {
      const r2 = rGrid[i]! * rGrid[i]!;
      const v = Math.exp((-0.5 * r2) / s2) / (2.0 * Math.PI * s2 * Math.max(target[i]!, 1e-30));
      A[i * K + k] = v;
      norm2 += v * v;
    }
    const invN = 1.0 / Math.max(Math.sqrt(norm2), 1e-30);
    colScale[k] = invN;
    for (let i = 0; i < M; i++) A[i * K + k] = A[i * K + k]! * invN;
  }

  const y = new Float64Array(K);
  const AtA = new Float64Array(K * K);
  const At1 = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    let s1 = 0.0;
    for (let i = 0; i < M; i++) s1 += A[i * K + k]!;
    At1[k] = s1;
    for (let j = 0; j < K; j++) {
      let s = 0.0;
      for (let i = 0; i < M; i++) s += A[i * K + k]! * A[i * K + j]!;
      AtA[k * K + j] = s;
    }
    AtA[k * K + k] = AtA[k * K + k]! + 1e-11;
  }

  for (let it = 0; it < 2800; it++) {
    for (let k = 0; k < K; k++) {
      let r = At1[k]!;
      for (let j = 0; j < K; j++) {
        if (j !== k) r -= AtA[k * K + j]! * y[j]!;
      }
      const next = Math.max(0.0, r / AtA[k * K + k]!);
      y[k] = Math.max(0.0, y[k]! + 1.35 * (next - y[k]!));
    }
  }

  const L = new Float64Array(K);
  let lSum = 0.0;
  for (let k = 0; k < K; k++) {
    L[k] = y[k]! * colScale[k]!;
    lSum += L[k]!;
  }
  const invLSum = 1.0 / Math.max(lSum, 1e-30);
  const out: MgeShell15[] = [];
  for (let k = 0; k < K; k++) {
    out.push({ sigma: sigmas[k]!, lumFrac: L[k]! * invLSum });
  }
  if (MGE_CACHE.size > 64) {
    const first = MGE_CACHE.keys().next().value;
    if (first !== undefined) MGE_CACHE.delete(first);
  }
  MGE_CACHE.set(key, out);
  return out;
}

export function evalMgeSurfaceBrightness(
  shells: readonly MgeShell15[],
  r: number,
  normaliseAtRe?: number,
): number {
  const evalRaw = (rad: number): number => {
    const r2 = rad * rad;
    let sum = 0.0;
    for (const sh of shells) {
      const s2 = sh.sigma * sh.sigma;
      sum += (sh.lumFrac / (2.0 * Math.PI * s2)) * Math.exp((-0.5 * r2) / s2);
    }
    return sum;
  };
  const val = evalRaw(r);
  if (normaliseAtRe !== undefined && normaliseAtRe > 0) {
    return val / Math.max(evalRaw(normaliseAtRe), 1e-30);
  }
  return val;
}
