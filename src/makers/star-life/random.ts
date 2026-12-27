// source: IEEE-754 deterministic elementary functions using only +, -, *, / and Math.sqrt, plus NumPy PCG64 SeedSequence generator for parity with cloud/star-life reference tables.
export const sqrtExact = Math.sqrt;
const LN_TWO = 0.6931471805599453;

export function expExact(value: number): number {
  if (value > 709) return Infinity;
  if (value < -745) return 0;
  const powerOfTwo = Math.round(value / LN_TWO);
  const remainder = value - powerOfTwo * LN_TWO;
  let series = 1;
  for (let term = 14; term > 0; term--) series = 1 + series * remainder / term;
  let scale = 1;
  let bits = Math.abs(powerOfTwo);
  let base = powerOfTwo < 0 ? 0.5 : 2;
  while (bits) {
    if (bits & 1) scale *= base;
    base *= base;
    bits >>= 1;
  }
  return series * scale;
}

export function lnExact(value: number): number {
  if (!(value > 0)) return -Infinity;
  let powerOfTwo = 0;
  let mantissa = value;
  while (mantissa > 1.4142135623730951) {
    mantissa /= 2;
    powerOfTwo++;
  }
  while (mantissa < 0.7071067811865476) {
    mantissa *= 2;
    powerOfTwo--;
  }
  const ratio = (mantissa - 1) / (mantissa + 1);
  const ratioSq = ratio * ratio;
  let series = 0;
  for (let odd = 23; odd > 0; odd -= 2) series = series * ratioSq + 1 / odd;
  return 2 * ratio * series + powerOfTwo * LN_TWO;
}

// source: MurmurHash3-style 32-bit integer avalanche mixer from cloud/star-life num.ts.
export function wordHash(...words: number[]): number {
  let state = 0x9e3779b9;
  for (const word of words) {
    state = Math.imul(state ^ (word | 0), 0x85ebca6b);
    state ^= state >>> 13;
    state = Math.imul(state, 0xc2b2ae35);
    state ^= state >>> 16;
  }
  state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d);
  return (state ^ (state >>> 13)) >>> 0;
}

export const unitDraw = (...words: number[]): number => (wordHash(...words) + 0.5) / 4294967296;

export const exponentialWait = (mean: number, ...words: number[]): number => -mean * lnExact(unitDraw(...words));

export function boundedBell(...words: number[]): number {
  let sum = -6;
  for (let index = 0; index < 12; index++) sum += unitDraw(...words, 7000 + index);
  return sum;
}

export const clampRange = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

export function smoothStep(edge0: number, edge1: number, value: number): number {
  const scaled = clampRange((value - edge0) / (edge1 - edge0), 0, 1);
  return scaled * scaled * (3 - 2 * scaled);
}

const lowWordProduct = (left: number, right: number): number => Math.imul(left, right) >>> 0;

function highWordProduct(left: number, right: number): number {
  const leftLo = left & 0xffff;
  const leftHi = left >>> 16;
  const rightLo = right & 0xffff;
  const rightHi = right >>> 16;
  const midA = leftHi * rightLo + ((leftLo * rightLo) >>> 16);
  const midB = leftLo * rightHi + (midA % 65536);
  return leftHi * rightHi + Math.floor(midA / 65536) + Math.floor(midB / 65536);
}

// source: Melissa O'Neill PCG64 128-bit multiplier and NumPy SeedSequence (4-word pool) + Marsaglia-Tsang 256-step ziggurat.
const PCG_MULT_0 = 0x9fccf645;
const PCG_MULT_1 = 0x4385df64;
const PCG_MULT_2 = 0x1fc65da4;
const PCG_MULT_3 = 0x2360ed05;

function seedSequenceWords(seedInput: number | readonly number[]): Uint32Array {
  const entropy = typeof seedInput === 'number' ? [seedInput] : seedInput;
  const pool = new Uint32Array(4);
  let hashConst = 0x43b0d7e5;
  const mixEntropy = (word: number): number => {
    let mixed = (word ^ hashConst) >>> 0;
    hashConst = lowWordProduct(hashConst, 0x931e8875);
    mixed = lowWordProduct(mixed, hashConst);
    return (mixed ^ (mixed >>> 16)) >>> 0;
  };
  const combineWords = (dst: number, src: number): number => {
    const diff = (lowWordProduct(0xca01f9dd, dst) - lowWordProduct(0x4973f715, src)) >>> 0;
    return (diff ^ (diff >>> 16)) >>> 0;
  };
  for (let slot = 0; slot < 4; slot++) pool[slot] = mixEntropy(entropy[slot] ?? 0);
  for (let src = 0; src < 4; src++) {
    for (let dst = 0; dst < 4; dst++) {
      if (src !== dst) pool[dst] = combineWords(pool[dst]!, mixEntropy(pool[src]!));
    }
  }
  const expanded = new Uint32Array(8);
  let outConst = 0x8b51f9dd;
  for (let outIdx = 0; outIdx < 8; outIdx++) {
    let word = (pool[outIdx % 4]! ^ outConst) >>> 0;
    outConst = lowWordProduct(outConst, 0x58f38ded);
    word = lowWordProduct(word, outConst);
    expanded[outIdx] = word ^ (word >>> 16);
  }
  return expanded;
}

const ZIGGURAT = (() => {
  const twoTo52 = 2 ** 52;
  const tailCut = 3.6541528853610087963519472518;
  const area = 0.00492867323399;
  const thresholds = new Float64Array(256);
  const widths = new Float64Array(256);
  const heights = new Float64Array(256);
  let currentX = tailCut;
  let prevX = tailCut;
  const baseRatio = area / Math.exp(-0.5 * currentX * currentX);
  thresholds[0] = Math.floor(currentX / baseRatio * twoTo52);
  thresholds[1] = 0;
  widths[0] = baseRatio / twoTo52;
  widths[255] = currentX / twoTo52;
  heights[0] = 1;
  heights[255] = Math.exp(-0.5 * currentX * currentX);
  for (let step = 254; step >= 1; step--) {
    currentX = Math.sqrt(-2 * Math.log(area / currentX + Math.exp(-0.5 * currentX * currentX)));
    thresholds[step + 1] = Math.floor(currentX / prevX * twoTo52);
    prevX = currentX;
    heights[step] = Math.exp(-0.5 * currentX * currentX);
    widths[step] = currentX / twoTo52;
  }
  return { tailCut, thresholds, widths, heights };
})();

export class PcgGenerator {
  private state0 = 0;
  private state1 = 0;
  private state2 = 0;
  private state3 = 0;
  private readonly inc0: number;
  private readonly inc1: number;
  private readonly inc2: number;
  private readonly inc3: number;
  private drawHi = 0;
  private drawLo = 0;
  private spareWord: number | null = null;

  constructor(seed: number | readonly number[]) {
    const words = seedSequenceWords(seed);
    const init0 = words[2]!;
    const init1 = words[3]!;
    const init2 = words[0]!;
    const init3 = words[1]!;
    const seq0 = words[6]!;
    const seq1 = words[7]!;
    const seq2 = words[4]!;
    const seq3 = words[5]!;
    this.inc0 = ((seq0 << 1) | 1) >>> 0;
    this.inc1 = ((seq1 << 1) | (seq0 >>> 31)) >>> 0;
    this.inc2 = ((seq2 << 1) | (seq1 >>> 31)) >>> 0;
    this.inc3 = ((seq3 << 1) | (seq2 >>> 31)) >>> 0;
    this.advanceState();
    this.add128(init0, init1, init2, init3);
    this.advanceState();
  }

  private add128(word0: number, word1: number, word2: number, word3: number): void {
    let carry = this.state0 + word0;
    this.state0 = carry >>> 0;
    carry = this.state1 + word1 + (carry > 0xffffffff ? 1 : 0);
    this.state1 = carry >>> 0;
    carry = this.state2 + word2 + (carry > 0xffffffff ? 1 : 0);
    this.state2 = carry >>> 0;
    this.state3 = (this.state3 + word3 + (carry > 0xffffffff ? 1 : 0)) >>> 0;
  }

  private advanceState(): void {
    const s0 = this.state0;
    const s1 = this.state1;
    const s2 = this.state2;
    const s3 = this.state3;
    let accum = highWordProduct(s0, PCG_MULT_0) + lowWordProduct(s0, PCG_MULT_1);
    let upper = Math.floor(accum / 4294967296);
    accum = (accum >>> 0) + lowWordProduct(s1, PCG_MULT_0);
    upper += Math.floor(accum / 4294967296);
    const next1 = accum >>> 0;
    accum = upper + highWordProduct(s0, PCG_MULT_1) + highWordProduct(s1, PCG_MULT_0) +
      lowWordProduct(s0, PCG_MULT_2) + lowWordProduct(s1, PCG_MULT_1) + lowWordProduct(s2, PCG_MULT_0);
    upper = Math.floor(accum / 4294967296);
    const next2 = accum >>> 0;
    const next3 = (
      upper +
      highWordProduct(s0, PCG_MULT_2) + highWordProduct(s1, PCG_MULT_1) + highWordProduct(s2, PCG_MULT_0) +
      lowWordProduct(s0, PCG_MULT_3) + lowWordProduct(s1, PCG_MULT_2) + lowWordProduct(s2, PCG_MULT_1) + lowWordProduct(s3, PCG_MULT_0)
    ) % 4294967296;
    this.state0 = lowWordProduct(s0, PCG_MULT_0);
    this.state1 = next1;
    this.state2 = next2;
    this.state3 = next3 >>> 0;
    this.add128(this.inc0, this.inc1, this.inc2, this.inc3);
  }

  private next64(): void {
    this.advanceState();
    const xoredHi = (this.state3 ^ this.state1) >>> 0;
    const xoredLo = (this.state2 ^ this.state0) >>> 0;
    let rot = this.state3 >>> 26;
    let hiPart = xoredHi;
    let loPart = xoredLo;
    if (rot >= 32) {
      hiPart = xoredLo;
      loPart = xoredHi;
      rot -= 32;
    }
    if (rot) {
      this.drawHi = ((hiPart >>> rot) | (loPart << (32 - rot))) >>> 0;
      this.drawLo = ((loPart >>> rot) | (hiPart << (32 - rot))) >>> 0;
    } else {
      this.drawHi = hiPart;
      this.drawLo = loPart;
    }
  }

  random(): number {
    this.next64();
    return (this.drawHi * 2097152 + (this.drawLo >>> 11)) / 9007199254740992;
  }

  private nextWord32(): number {
    if (this.spareWord !== null) {
      const saved = this.spareWord;
      this.spareWord = null;
      return saved;
    }
    this.next64();
    this.spareWord = this.drawHi;
    return this.drawLo;
  }

  // source: Lemire 2019 nearly-divisionless bounded integer draw as used by NumPy Generator.integers.
  integer(upperExclusive: number): number {
    let word = this.nextWord32();
    let low = lowWordProduct(word, upperExclusive);
    if (low < upperExclusive) {
      const threshold = (4294967296 - upperExclusive) % upperExclusive;
      while (low < threshold) {
        word = this.nextWord32();
        low = lowWordProduct(word, upperExclusive);
      }
    }
    return highWordProduct(word, upperExclusive);
  }

  gauss(): number {
    for (;;) {
      this.next64();
      const layer = this.drawLo & 255;
      const negative = (this.drawLo >>> 8) & 1;
      const lowBits = ((this.drawLo >>> 9) | ((this.drawHi & 0x1ff) << 23)) >>> 0;
      const mantissa = ((this.drawHi >>> 9) & 0xfffff) * 4294967296 + lowBits;
      const sample = (negative ? -mantissa : mantissa) * ZIGGURAT.widths[layer]!;
      if (mantissa < ZIGGURAT.thresholds[layer]!) return sample;
      if (layer === 0) {
        for (;;) {
          const tailX = -0.27366123732975827203338247596 * Math.log1p(-this.random());
          const tailY = -Math.log1p(-this.random());
          if (tailY + tailY > tailX * tailX) {
            return Math.floor(mantissa / 256) % 2 ? -(ZIGGURAT.tailCut + tailX) : ZIGGURAT.tailCut + tailX;
          }
        }
      }
      const wedge = (ZIGGURAT.heights[layer - 1]! - ZIGGURAT.heights[layer]!) * this.random() + ZIGGURAT.heights[layer]!;
      if (wedge < Math.exp(-0.5 * sample * sample)) return sample;
    }
  }
}

export function linearInterp(query: number, knotsX: Float64Array | Float32Array, knotsY: Float64Array | Float32Array): number {
  const count = knotsX.length;
  if (query > knotsX[count - 1]!) return knotsY[count - 1]!;
  if (query <= knotsX[0]!) return knotsY[0]!;
  let low = 0;
  let high = count - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (knotsX[mid]! <= query) low = mid;
    else high = mid;
  }
  if (query === knotsX[high]) return knotsY[high]!;
  const span = knotsX[high]! - knotsX[low]!;
  return knotsY[low]! + (knotsY[high]! - knotsY[low]!) / span * (query - knotsX[low]!);
}
