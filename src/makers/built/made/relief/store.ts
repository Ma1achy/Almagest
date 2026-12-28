// source: cloud/buildings 18d744f11 planet-land/store.ts
import { attempt, type Result } from '../../../../core/result';
import { noteFault } from '../../../../core/workers/spawn';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from '../node.ts';
import { SIDE, type Map2 } from '../../../land/terrain-processes/relief/surface.ts';

const PLANES = ['h', 'A', 'U', 'water', 'arm', 'ice', 'fresh', 'past', 'now'] as const;
export const VERSION = 'v21';
type StoreFault = { kind: 'relief-cache'; path: string; operation: string; cause: unknown };
function access<T>(path: string, operation: string, call: () => T): Result<T, StoreFault> {
  return attempt(call, cause => ({ kind: 'relief-cache', path, operation, cause }));
}
function tell(fault: StoreFault) {
  noteFault(`Could not ${fault.operation} the relief cache. Using computed terrain.`, `${fault.path} — ${String(fault.cause)}`);
}
export class Store {
  private readonly dir: string;
  private writable: boolean;
  constructor(root: string, name: string) {
    this.dir = `${root}/${name}-${VERSION}`;
    const opened = access(this.dir, 'open', () => mkdirSync(this.dir, { recursive: true }));
    this.writable = opened.ok;
    if (!opened.ok) tell(opened.error);
  }
  private save(path: string, data: Uint8Array) {
    if (!this.writable) return;
    const lock = path + '.lock';
    const held = access(lock, 'lock', () => openSync(lock, 'wx'));
    if (!held.ok) {
      tell(held.error);
      if (!(held.error.cause instanceof Error && 'code' in held.error.cause && held.error.cause.code === 'EEXIST')) this.writable = false;
      return;
    }
    const saved = access(path, 'write', () => {
      closeSync(held.value);
      writeFileSync(path + '.tmp', data);
      renameSync(path + '.tmp', path);
    });
    const unlocked = access(lock, 'unlock', () => unlinkSync(lock));
    if (!saved.ok) tell(saved.error);
    if (!unlocked.ok) tell(unlocked.error);
  }
  once(k: string, make: () => Float32Array[]): Float32Array[] {
    const path = `${this.dir}/${k}.arr`;
    if (existsSync(path)) {
      const read = access(path, 'read', () => {
        const r = readFileSync(path), a = r.buffer.slice(r.byteOffset, r.byteOffset + r.byteLength);
        const header = new Int32Array(a, 0, 16), out: Float32Array[] = [];
        let offset = header.byteLength;
        for (let i = 0; i < header[0]!; i++) {
          const field = new Float32Array(a, offset, header[i + 1]!);
          offset += field.byteLength;
          out.push(field);
        }
        return out;
      });
      if (read.ok) return read.value;
      tell(read.error);
    }
    const fields = make();
    if (this.writable) {
      const header = new Int32Array(16);
      header[0] = fields.length;
      fields.forEach((x, i) => { header[i + 1] = x.length; });
      const data = new Uint8Array(fields.reduce((n, x) => n + x.byteLength, header.byteLength));
      data.set(new Uint8Array(header.buffer));
      let offset = header.byteLength;
      for (const x of fields) {
        data.set(new Uint8Array(x.buffer, x.byteOffset, x.byteLength), offset);
        offset += x.byteLength;
      }
      this.save(path, data);
    }
    return fields;
  }
  has(k: string): boolean { return existsSync(`${this.dir}/${k}.bin`); }
  get(k: string): Map2 | null {
    const path = `${this.dir}/${k}.bin`;
    if (!this.has(k)) return null;
    const map = access(path, 'read', () => this.read(path));
    if (map.ok) return map.value;
    tell(map.error);
    return null;
  }
  put(k: string, m: Map2): void {
    if (!this.writable) return;
    const p = `${this.dir}/${k}`, N = SIDE * SIDE, b = new Float32Array(16 + N * (PLANES.length + 1)); const head = new Float64Array(b.buffer, 0, 8); head.set([m.level, m.f, m.i, m.j, m.dx, m.step, m.u0, m.v0]);
    PLANES.forEach((q, n) => b.set(m[q], 16 + n * N)); new Int32Array(b.buffer, (16 + PLANES.length * N) * 4, N).set(m.rec);
    this.save(p + '.bin', new Uint8Array(b.buffer));
  }
  private read(p: string): Map2 {
    const r = readFileSync(p), a = r.buffer.slice(r.byteOffset, r.byteOffset + r.byteLength), h = new Float64Array(a, 0, 8), N = SIDE * SIDE, pl = (n: number) => new Float32Array(a, (16 + n * N) * 4, N);
    return { level: h[0]!, f: h[1]!, i: h[2]!, j: h[3]!, dx: h[4]!, step: h[5]!, u0: h[6]!, v0: h[7]!, n: SIDE, h: pl(0), A: pl(1), U: pl(2), water: pl(3), arm: pl(4), ice: pl(5), fresh: pl(6), past: pl(7), now: pl(8), rec: new Int32Array(a, (16 + PLANES.length * N) * 4, N), seconds: 0 };
  }
}
