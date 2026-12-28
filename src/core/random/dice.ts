// source: NumPy default_rng (PCG64, SeedSequence)
const M64 = (1n << 64n) - 1n, M128 = (1n << 128n) - 1n, STEP = 0x2360ED051FC65DA44385DF649FCCF645n;
function pool(entropy: readonly number[]): Uint32Array {
  const out = new Uint32Array(4); let k = 0x43b0d7e5;
  const hash = (v: number) => { v = (v ^ k) >>> 0; k = Math.imul(k, 0x931e8875) >>> 0; v = Math.imul(v, k) >>> 0; return (v ^ v >>> 16) >>> 0; },
    mix = (x: number, y: number) => { const r = Math.imul(0xca01f9dd, x) - Math.imul(0x4973f715, y) >>> 0; return (r ^ r >>> 16) >>> 0; };
  for (let i = 0; i < 4; i++) out[i] = hash(entropy[i] ?? 0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) out[j] = mix(out[j]!, hash(out[i]!));
  for (let i = 4; i < entropy.length; i++) for (let j = 0; j < 4; j++) out[j] = mix(out[j]!, hash(entropy[i]!));
  return out;
}
// source: Marsaglia and Tsang 2000, normal law in 256 equal-area strips
const R = 3.6541528853610088, N52 = 2 ** 52, law = (x: number) => Math.exp(-.5 * x * x), AREA = .004928673233974655;
const wide = new Float64Array(256), sure = new Float64Array(256), high = new Float64Array(256);
wide[255] = R; for (let i = 254; i > 0; i--) wide[i] = Math.sqrt(-2 * Math.log(AREA / wide[i + 1]! + law(wide[i + 1]!)));
wide[0] = AREA / law(R);
high[0] = 1;
for (let i = 1; i < 256; i++) { high[i] = law(wide[i]!); sure[i] = i > 1 ? Math.floor(wide[i - 1]! / wide[i]! * N52) : 0; }
sure[0] = Math.floor(R / wide[0]! * N52);

function logGamma(x: number): number {
  const A = [
    8.333333333333333e-02,
    -2.777777777777778e-03,
    7.936507936507937e-04,
    -5.952380952380952e-04,
    8.417508417508418e-04,
    -1.917526917526918e-03,
    6.410256410256410e-03,
    -2.955065359477124e-02,
    1.796443723688307e-01,
    -1.39243221690590e+00
  ];
  if (x === 1 || x === 2) return 0;
  const n = x < 7 ? Math.floor(7 - x) : 0; let x0 = x + n; const x2 = 1 / x0 / x0; let g = A[9]!;
  for (let k = 8; k >= 0; k--) g = g * x2 + A[k]!;
  let l = g / x0 + .5 * Math.log(2 * Math.PI) + (x0 - .5) * Math.log(x0) - x0;
  for (let k = 1; k <= n; k++) { l -= Math.log(x0 - 1); x0 -= 1; }
  return l;
}
type UnitInterval = number;
export class Dice {
  private state = 0n; private readonly inc: bigint;
  constructor(...entropy: number[]) {
    const p = pool(entropy), w: bigint[] = []; let k = 0x8b51f9dd;
    for (let i = 0; i < 8; i++) { let v = (p[i % 4]! ^ k) >>> 0; k = Math.imul(k, 0x58f38ded) >>> 0; v = Math.imul(v, k) >>> 0; w.push(BigInt((v ^ v >>> 16) >>> 0)); }
    const v = [0, 1, 2, 3].map(i => w[2 * i]! | w[2 * i + 1]! << 32n) as [bigint, bigint, bigint, bigint];
    this.inc = ((v[2] << 64n | v[3]) << 1n | 1n) & M128; this.next(); this.state = this.state + (v[0] << 64n | v[1]) & M128; this.next();
  }
  private next(): bigint { this.state = this.state * STEP + this.inc & M128; const x = (this.state >> 64n ^ this.state) & M64, r = this.state >> 122n; return (x >> r | x << (64n - r)) & M64; }
  private spare: number | null = null;
  below(most: number): number {
    for (;;) {
      let x = this.spare;
      if (x === null) { const v = this.next(); x = Number(v & 0xffffffffn); this.spare = Number(v >> 32n); } else this.spare = null;
      const m = BigInt(x) * BigInt(most);
      if (Number(m & 0xffffffffn) >= (2 ** 32 - most) % most) return Number(m >> 32n);
    }
  }
  one(): UnitInterval { return Number(this.next() >> 11n) / 2 ** 53; }
  between(a: number, b: number): number { return a + (b - a) * this.one(); }
  normal(): number {
    for (;;) {
      let r = this.next(); const i = Number(r & 255n); r >>= 8n; const minus = r & 1n, a = Number(r >> 1n & (1n << 52n) - 1n), x = (minus ? -a : a) * (wide[i]! / N52);
      if (a < sure[i]!) return x;
      if (i) { if ((high[i - 1]! - high[i]!) * this.one() + high[i]! < law(x)) return x; continue; }
      for (;;) { const xx = -Math.log1p(-this.one()) / R, yy = -Math.log1p(-this.one()); if (yy + yy > xx * xx) return Number(BigInt(a) >> 8n & 1n) ? -(R + xx) : R + xx; }
    }
  }
  count(mean: number): number {
    if (mean < 10) { if (mean === 0) return 0; const end = Math.exp(-mean); let n = 0, p = 1; for (;;) { p *= this.one(); if (p > end) n++; else return n; } }
    const s = Math.sqrt(mean), b = .931 + 2.53 * s, a = -.059 + .02483 * b, inverse = 1.1239 + 1.1328 / (b - 3.4), v = .9277 - 3.6224 / (b - 2);
    for (;;) {
      const U = this.one() - .5, V = this.one(), us = .5 - Math.abs(U), k = Math.floor((2 * a / us + b) * U + mean + .43);
      if (us >= .07 && V <= v) return k;
      if (k < 0 || us < .013 && V > us) continue;
      if (Math.log(V) + Math.log(inverse) - Math.log(a / (us * us) + b) <= -mean + k * Math.log(mean) - logGamma(k + 1)) return k;
    }
  }
}


export class PcgGenerator extends Dice {
  constructor(seed: number | readonly number[]) {
    super(...typeof seed === 'number' ? [seed] : seed);
  }
  random() { return this.one(); }
  gauss() { return this.normal(); }
  poisson(mean: number) { return this.count(mean); }
  integer(upperExclusive: number) { return this.below(upperExclusive); }
}
