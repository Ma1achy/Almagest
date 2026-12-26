/**
 * The one buffer that every kind's rows, pieces and made meshes lie in. A copy is kept here, so that it can grow, and be made again after the device was
 * lost, without asking anybody. Sizes are in words of 32 bits.
 */
/** As much as every graphics card binds at once. It grows only as things ask. */
export const POOL_MOST_WORDS = 32 * 2 ** 20;   // 128 MB
const FIRST_WORDS = 2 ** 18, GAP = 4096;

/** Free places by first fit. */
export class Room {
  private free: { at: number; words: number }[] = [];
  constructor(from: number, private end: number) { this.free.push({ at: from, words: end - from }); }
  /** `step`: the place is a whole number of these. -1: no room. */
  take(words: number, step = 1): number {
    for (let i = 0; i < this.free.length; i++) {
      const f = this.free[i]!, at = Math.ceil(f.at / step) * step, before = at - f.at, after = f.words - before - words;
      if (after < 0) continue;
      this.free.splice(i, 1, ...before ? [{ at: f.at, words: before }] : [], ...after ? [{ at: at + words, words: after }] : []);
      return at;
    }
    return -1;
  }
  give(at: number, words: number): void {
    if (!words) return;
    let i = this.free.findIndex(f => f.at > at);
    if (i < 0) i = this.free.length;
    this.free.splice(i, 0, { at, words });
    for (const k of [i, i - 1]) { const a = this.free[k], b = this.free[k + 1]; if (a && b && a.at + a.words === b.at) this.free.splice(k, 2, { at: a.at, words: a.words + b.words }); }
  }
  grow(end: number): void { this.give(this.end, end - this.end); this.end = end; }
  get left(): number { return this.free.reduce((a, f) => a + f.words, 0); }
}

export class Pool {
  words: Uint32Array<ArrayBuffer>;
  buffer: GPUBuffer | null = null;
  /** Goes up when `buffer` is another one: bind again. */
  version = 0;
  private readonly room: Room;
  private dirty: { from: number; to: number }[] = [];

  /** `kept`: words at the front that nobody may take. */
  constructor(private readonly device: GPUDevice, kept: number, private most = POOL_MOST_WORDS) {
    const size = Math.max(FIRST_WORDS, 2 ** Math.ceil(Math.log2(kept + 1)));
    this.words = new Uint32Array(Math.min(size, most));
    this.room = new Room(kept, this.words.length);
  }
  /** -1 when even the largest pool has no room: the caller draws something smaller. */
  take(words: number, step = 1): number {
    let at = this.room.take(words, step);
    while (at < 0 && this.words.length < this.most) {
      const size = Math.min(this.most, 2 * this.words.length), next = new Uint32Array(size);
      next.set(this.words); this.words = next; this.room.grow(size);
      this.dirty = [{ from: 0, to: size }];
      at = this.room.take(words, step);
    }
    return at;
  }
  /** How large it may grow. What it has already it keeps. */
  allow(words: number): void { this.most = Math.max(words, this.words.length); }
  give(at: number, words: number): void { this.room.give(at, words); }
  /** These words were changed. */
  touch(at: number, words: number): void {
    if (!words) return;
    const last = this.dirty[this.dirty.length - 1];
    // What lies close together goes in one piece.
    if (last && at >= last.from && at <= last.to + GAP) last.to = Math.max(last.to, at + words); else this.dirty.push({ from: at, to: at + words });
  }
  put(at: number, words: Uint32Array): void { this.words.set(words, at); this.touch(at, words.length); }
  /** Everything changed goes to the graphics card. Call once a frame, before it is drawn. */
  send(retire: (old: GPUBuffer) => void): void {
    if (this.buffer?.size !== this.words.byteLength) {
      if (this.buffer) retire(this.buffer);
      this.buffer = this.device.createBuffer({ label: 'items', size: this.words.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      this.version++; this.dirty = [{ from: 0, to: this.words.length }];
    }
    for (const d of this.dirty) this.device.queue.writeBuffer(this.buffer, 4 * d.from, this.words, d.from, d.to - d.from);
    this.dirty = [];
  }
  get usedWords(): number { return this.words.length - this.room.left; }
  get mostWords(): number { return this.most; }
  /** Of all it may ever have. */
  get freeWords(): number { return this.most - this.usedWords; }
  destroy(): void { this.buffer?.destroy(); this.buffer = null; }
}
