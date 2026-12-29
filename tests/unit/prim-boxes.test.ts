import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VT_PRIM_FLOATS, VtNodeWord, VtPrimKind } from '../../src/photometric/volume/layout';
import { attachPrims, boxed, type VtPrimSource } from '../../src/photometric/volume/prims';
import { VtTree } from '../../src/photometric/volume/tree';

type V3 = [number, number, number];
let state = 7; const random = () => ((state = Math.imul(state ^ state >>> 15, 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 2 ** 32), span = (a: number, b: number) => a + (b - a) * random();
const KINDS = [VtPrimKind.HII, VtPrimKind.SHELL, VtPrimKind.PN, VtPrimKind.SUM];
const ball = (kind: number, c: V3, e: number, far?: number): VtPrimSource => ({ kind, centre: c, params: [state % 1000, 1, e, 0], lo: c.map(x => x - e) as V3, hi: c.map(x => x + e) as V3, ...far && { far } });
const some = (n: number, edge = 1.6) => Array.from({ length: n }, (_, i) => { const e = 0.002 * 100 ** random(); return ball(KINDS[i % 4]!, [span(0, edge), span(0, edge), span(-0.1, 0.1)], e, i % 3 ? undefined : 2 * e); });
const of = (p: VtPrimSource) => Math.max(p.far ?? 0, p.params![2]!);
/** vt_box_missed, in double precision and without the room for rounding. */
const missed = (b: VtPrimSource, o: V3, d: V3, t0: number, t1: number, fp: (t: number) => number) => {
  const half = b.params!.slice(1), oc = o.map((x, a) => x - b.centre[a]!), vv = d.reduce((s, x) => s + x * x, 0), ts = -oc.reduce((s, x, a) => s + x * d[a]!, 0) / vv, room = 2.75 * fp(Math.max(ts, 0) + Math.hypot(...half) / Math.sqrt(vv));
  let from = t0 - ts, to = t1 - ts;
  for (let a = 0; a < 3; a++) { const n = oc[a]! + ts * d[a]!, h = half[a]! + room, x = (-h - n) / d[a]!, y = (h - n) / d[a]!; from = Math.max(from, Math.min(x, y)); to = Math.min(to, Math.max(x, y)); }
  return from > to;
};

describe('boxes in a node\'s list', () => {
  it('hold every prim once, count what follows them, and leave other kinds first and in order', () => {
    for (const n of [0, 3, 4, 8, 9, 40, 700]) {
      const plain = [ball(VtPrimKind.CAVITY, [0, 0, 0], 1), ball(VtPrimKind.CLOUD, [1, 0, 0], .1), ball(VtPrimKind.CLUSTER, [0, 1, 0], .1), ball(VtPrimKind.CLOUD, [0, 0, 1], .1)], prims = [...plain, ...some(n)], list = boxed(prims, 1.6), real = list.filter(p => p.kind !== VtPrimKind.BOX);
      expect(list.slice(0, 4)).toEqual(plain); expect(new Set(real)).toEqual(new Set(prims)); expect(real.length).toBe(prims.length); expect(list.length).toBeLessThan(1.45 * prims.length + 1);
      list.forEach((b, i) => { if (b.kind !== VtPrimKind.BOX) return; const held = list.slice(i + 1, i + 1 + b.params![0]!); expect(held.length).toBe(b.params![0]!);
        for (const p of held) for (let a = 0; a < 3; a++) expect(Math.abs(p.centre[a]! - b.centre[a]!) + (p.kind === VtPrimKind.BOX ? p.params![1 + a]! : of(p))).toBeLessThanOrEqual(b.params![1 + a]! * (1 + 1e-5)); });
    }
  });

  it('are passed over only by rays that none of what they hold can light, and spare most of the reading', () => {
    const list = boxed(some(900), 1.6), prims = list.filter(p => p.kind !== VtPrimKind.BOX); let read = 0, rays = 0;
    for (let k = 0; k < 4000; k++) {
      const eye: V3 = k % 2 ? [span(-3, 3), span(-3, 3), span(1, 40)] : [span(0, 1.6), span(0, 1.6), span(-.1, .1)], at: V3 = [span(0, 1.6), span(0, 1.6), span(-.1, .1)], d = at.map((x, a) => x - eye[a]!) as V3, L = Math.hypot(...d), rate = k % 4 < 2 ? 0.0005 : 0.004;
      const t0 = k % 3 ? 0 : span(0, 1), t1 = k % 3 ? 1e30 : t0 + span(0, 1), fp = (t: number) => rate * L * t, seen = new Set<VtPrimSource>();
      for (let i = 0; i < list.length; i++) { read++; const q = list[i]!; if (q.kind === VtPrimKind.BOX) { if (missed(q, eye, d, t0, t1, fp)) i += q.params![0]!; } else seen.add(q); }
      rays++;
      for (const p of prims) {
        // Light within its own width and 30 squared widths of a quarter pixel each, and on this part of the ray.
        const oc = eye.map((x, a) => x - p.centre[a]!), ts = -oc.reduce((s, x, a) => s + x * d[a]!, 0) / (L * L), dd = oc.reduce((s, x, a) => s + (x + ts * d[a]!) ** 2, 0), f = fp(Math.max(ts, 0)), r2 = of(p) ** 2 + 7.5 * f * f;
        if (dd > r2) continue; const reach = Math.sqrt(r2 - dd) / L; if (ts + reach <= t0 || ts - reach >= t1) continue;
        expect(seen.has(p)).toBe(true);
      }
    }
    expect(read / rays).toBeLessThan(0.35 * prims.length);
  });

  it('stand in the buffer as the shader reads them', () => {
    const tree = new VtTree(); tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-1, -1, -1], aabbHi: [1, 1, 1], rootLevel: 0, maxLevel: 4, kpcPerUnit: 1, tableRow: 0, eyeRow: 0 });
    const out = attachPrims(tree, 0, some(300, 1)), kinds = new Uint32Array(out.buffer);
    for (let n = 0; n < tree.count; n++) {
      const w = tree.word(n, VtNodeWord.prims), first = w & 0xfffff, count = w >>> 20;
      for (let i = 0; i < count; i++) if (kinds[VT_PRIM_FLOATS * (first + i) + 3] === VtPrimKind.BOX) expect(i + out[VT_PRIM_FLOATS * (first + i) + 16]!).toBeLessThan(count);
    }
  });

  it('are known to every loop over a list', () => {
    const all = ['dust-volume-march', 'volume/vt-sample', 'volume/gather', 'volume/hii-march', 'volume/flow'].map(f => readFileSync(new URL(`../../src/shaders/photometric/${f}.wgsl`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')).join('\n');
    const loops = all.split(/let q = vt_prims_buf\[pr\.x \+ \w\];/).slice(1).map(x => x.slice(0, 500));
    // The cavities' loop ends at the first other kind; vt_prims takes clouds and clusters only, and they lie in no box.
    expect(loops.length).toBe(8); expect(loops.filter(x => !x.includes('VT_PRIM_BOX')).map(x => /VT_PRIM_(CAVITY|CLOUD)/.exec(x)![1])).toEqual(['CAVITY', 'CLOUD']);
  });
});
