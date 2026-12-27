// @ts-nocheck
// The old makers' own text (cloud/buildings 18d744f11, photoreal/tools/objects/planet-land/store.ts): only where it imports from is changed, and what it asked of files. Do not edit; ask it from outside.
// Disk cache of land maps, safe with several workers: the first to ask makes a map, the others wait for its file.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from '../node.ts';
import { SIDE, type Map2 } from './surface.ts';

const NAP = new Int32Array(new ArrayBuffer(4)), PLANES = ['h', 'A', 'U', 'water', 'arm', 'ice', 'fresh', 'past', 'now'] as const;
/** Bump when the law or its constants change. */ export const VERSION = 'v21';
export class Store {
  dir: string;
  constructor(root: string, name: string) { this.dir = `${root}/${name}-${VERSION}`; mkdirSync(this.dir, { recursive: true }); }
  /** Any list of arrays under one name, made once. */
  once(k: string, make: () => Float32Array[]): Float32Array[] {
    const p = `${this.dir}/${k}`;
    for (;;) {
      if (existsSync(p + '.arr')) { const r = readFileSync(p + '.arr'), a = r.buffer.slice(r.byteOffset, r.byteOffset + r.byteLength), H = new Int32Array(a, 0, 16), out: Float32Array[] = []; let o = 64; for (let i = 0; i < H[0]!; i++) { out.push(new Float32Array(a, o, H[i + 1]!)); o += 4 * H[i + 1]!; } return out; }
      try { closeSync(openSync(p + '.lock', 'wx')); } catch { Atomics.wait(NAP, 0, 0, 40); continue; }
      const v = make(), H = new Int32Array(16); H[0] = v.length; v.forEach((x, i) => { H[i + 1] = x.length; }); writeFileSync(p + '.tmp', Buffer.concat([Buffer.from(H.buffer), ...v.map(x => Buffer.from(x.buffer, x.byteOffset, x.byteLength))])); renameSync(p + '.tmp', p + '.arr'); try { unlinkSync(p + '.lock'); } catch { /* */ } return v;
    }
  }
  has(k: string): boolean { return existsSync(`${this.dir}/${k}.bin`); }
  /** The stored map; or null, and then the caller holds the lock and must `put`. */
  get(k: string): Map2 | null {
    const p = `${this.dir}/${k}`;
    for (;;) {
      if (existsSync(p + '.bin')) return this.read(p + '.bin');
      try { closeSync(openSync(p + '.lock', 'wx')); if (existsSync(p + '.bin')) { unlinkSync(p + '.lock'); continue; } return null; } catch { try { if (Date.now() - statSync(p + '.lock').mtimeMs > 120e3) unlinkSync(p + '.lock'); } catch { /* gone */ } Atomics.wait(NAP, 0, 0, 40); }
    }
  }
  put(k: string, m: Map2): void {
    const p = `${this.dir}/${k}`, N = SIDE * SIDE, b = new Float32Array(16 + N * (PLANES.length + 1)); const head = new Float64Array(b.buffer, 0, 8); head.set([m.level, m.f, m.i, m.j, m.dx, m.step, m.u0, m.v0]);
    PLANES.forEach((q, n) => b.set(m[q], 16 + n * N)); new Int32Array(b.buffer, (16 + PLANES.length * N) * 4, N).set(m.rec);
    writeFileSync(p + '.tmp', new Uint8Array(b.buffer)); renameSync(p + '.tmp', p + '.bin'); try { unlinkSync(p + '.lock'); } catch { /* not ours */ }
  }
  private read(p: string): Map2 {
    const r = readFileSync(p), a = r.buffer.slice(r.byteOffset, r.byteOffset + r.byteLength), h = new Float64Array(a, 0, 8), N = SIDE * SIDE, pl = (n: number) => new Float32Array(a, (16 + n * N) * 4, N);
    return { level: h[0]!, f: h[1]!, i: h[2]!, j: h[3]!, dx: h[4]!, step: h[5]!, u0: h[6]!, v0: h[7]!, n: SIDE, h: pl(0), A: pl(1), U: pl(2), water: pl(3), arm: pl(4), ice: pl(5), fresh: pl(6), past: pl(7), now: pl(8), rec: new Int32Array(a, (16 + PLANES.length * N) * 4, N), seconds: 0 };
  }
}
