export class FloatArena {
  private buf: ArrayBuffer;
  f32: Float32Array<ArrayBuffer>;
  u32: Uint32Array<ArrayBuffer>;
  length = 0;

  constructor(initialFloats = 1024) {
    const cap = Math.max(16, initialFloats);
    this.buf = new ArrayBuffer(cap * 4);
    this.f32 = new Float32Array(this.buf);
    this.u32 = new Uint32Array(this.buf);
  }

  reset(): void {
    this.length = 0;
  }

  get vec4Count(): number {
    return this.length >>> 2;
  }

  ensure(extraFloats: number): void {
    const need = this.length + extraFloats;
    if (need <= this.f32.length) return;
    let cap = this.f32.length;
    while (cap < need) cap *= 2;
    const nextBuf = new ArrayBuffer(cap * 4);
    const nextF32 = new Float32Array(nextBuf);
    nextF32.set(this.f32.subarray(0, this.length));
    this.buf = nextBuf;
    this.f32 = nextF32;
    this.u32 = new Uint32Array(nextBuf);
  }

  push4(a: number, b: number, c: number, d: number): void {
    this.ensure(4);
    const n = this.length;
    this.f32[n] = a;
    this.f32[n + 1] = b;
    this.f32[n + 2] = c;
    this.f32[n + 3] = d;
    this.length = n + 4;
  }

  push4u(a: number, b: number, c: number, u: number): void {
    this.ensure(4);
    const n = this.length;
    this.f32[n] = a;
    this.f32[n + 1] = b;
    this.f32[n + 2] = c;
    this.u32[n + 3] = u >>> 0;
    this.length = n + 4;
  }

  push4Bits(a: number, b: number, c: number, d: number, uMask: number): void {
    this.ensure(4);
    const n = this.length;
    if (uMask & 1) this.u32[n] = a >>> 0; else this.f32[n] = a;
    if (uMask & 2) this.u32[n + 1] = b >>> 0; else this.f32[n + 1] = b;
    if (uMask & 4) this.u32[n + 2] = c >>> 0; else this.f32[n + 2] = c;
    if (uMask & 8) this.u32[n + 3] = d >>> 0; else this.f32[n + 3] = d;
    this.length = n + 4;
  }

  pushSlice(src: ArrayLike<number>): void {
    const count = src.length;
    if (!count) return;
    this.ensure(count);
    if (src instanceof Float32Array) {
      this.f32.set(src, this.length);
    } else {
      const dst = this.f32;
      const base = this.length;
      for (let i = 0; i < count; i++) dst[base + i] = src[i]!;
    }
    this.length += count;
  }

  usedView(minFloats = 4): Float32Array<ArrayBuffer> {
    if (this.length === 0) {
      this.ensure(minFloats);
      this.f32.fill(0, 0, minFloats);
      return this.f32.subarray(0, minFloats);
    }
    return this.f32.subarray(0, this.length);
  }

  copyUsed(minFloats = 4): Float32Array<ArrayBuffer> {
    const out = new Float32Array(Math.max(minFloats, this.length));
    if (this.length) out.set(this.f32.subarray(0, this.length));
    return out;
  }
}

export class UintArena {
  private buf: ArrayBuffer;
  u32: Uint32Array<ArrayBuffer>;
  length = 0;

  constructor(initialWords = 1024) {
    const cap = Math.max(16, initialWords);
    this.buf = new ArrayBuffer(cap * 4);
    this.u32 = new Uint32Array(this.buf);
  }

  reset(): void {
    this.length = 0;
  }

  ensure(extraWords: number): void {
    const need = this.length + extraWords;
    if (need <= this.u32.length) return;
    let cap = this.u32.length;
    while (cap < need) cap *= 2;
    const nextBuf = new ArrayBuffer(cap * 4);
    const nextU32 = new Uint32Array(nextBuf);
    nextU32.set(this.u32.subarray(0, this.length));
    this.buf = nextBuf;
    this.u32 = nextU32;
  }

  push(value: number): void {
    this.ensure(1);
    this.u32[this.length++] = value >>> 0;
  }

  usedView(minWords = 4): Uint32Array<ArrayBuffer> {
    if (this.length === 0) {
      this.ensure(minWords);
      this.u32.fill(0, 0, minWords);
      return this.u32.subarray(0, minWords);
    }
    return this.u32.subarray(0, this.length);
  }

  copyUsed(minWords = 4): Uint32Array<ArrayBuffer> {
    const out = new Uint32Array(Math.max(minWords, this.length));
    if (this.length) out.set(this.u32.subarray(0, this.length));
    return out;
  }
}
