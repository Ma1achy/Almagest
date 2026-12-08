/**
 * With `lensAuto` a source inside the caustic of the quad preset has four images (ADR 0126): the
 * solver seeds the ring's far side and its cross from the primary image, so a source near the centre
 * (whose β and α(β) are both small) finds them. The oracle is a grid of f64 Newton starts.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { packNoise } from '../../src/core/noise';
import { expandCap, vectorInputs } from '../../src/fallback/kernels/vector';
import { lensCounter, lensRoot, lensSide } from '../../src/fallback/kernels/lens-sky';
import { writeRow } from '../../src/model/dynvec';
import { DRAWING_WORDS } from '../../src/marks/vector';
import { VINST_WORDS, WarpKind, packedLibrary } from '../../src/model/vectors';
import { META } from './support/vectors';
import { deflection, lensModel, skyLens } from '../../src/sim/lens';
import { cameraOf, PLATE } from '../../src/view/camera';

function setup(extra: Record<string, number>) {
  const P = presetParams('Lens: a quad', 7, { lensField: 1, ...extra });
  const L = skyLens(P, cameraOf(P));
  if (!L) throw new Error('no lens');
  return { P, L, M: lensModel(P, 1.3) };
}

/** the roots of the lens equation off the lens centre (the bright images), in f64 */
function brightRoots(
  M: ReturnType<typeof lensModel>,
  R: number,
  b: readonly [number, number],
): number[][] {
  const roots: number[][] = [];
  for (let gx = -3; gx <= 3; gx += 0.75)
    for (let gy = -3; gy <= 3; gy += 0.75) {
      let tx = gx * R;
      let ty = gy * R;
      for (let k = 0; k < 40; k++) {
        const al = deflection(M, tx, ty);
        const h = 1e-4;
        const ax = deflection(M, tx + h, ty);
        const ay = deflection(M, tx, ty + h);
        const A11 = 1 - (ax[0] - al[0]) / h;
        const A12 = -(ay[0] - al[0]) / h;
        const A21 = -(ax[1] - al[1]) / h;
        const A22 = 1 - (ay[1] - al[1]) / h;
        const rx = tx - al[0] - b[0];
        const ry = ty - al[1] - b[1];
        const det = A11 * A22 - A12 * A21 || 1e-9;
        let s1 = (A22 * rx - A12 * ry) / det;
        let s2 = (-A21 * rx + A11 * ry) / det;
        const sl = Math.hypot(s1, s2);
        if (sl > 0.5) {
          s1 *= 0.5 / sl;
          s2 *= 0.5 / sl;
        }
        tx -= s1;
        ty -= s2;
      }
      const al = deflection(M, tx, ty);
      if (
        Math.hypot(tx - al[0] - b[0], ty - al[1] - b[1]) < 1e-5 &&
        Math.hypot(tx, ty) > 0.5 * R &&
        !roots.some((q) => Math.hypot((q[0] ?? 0) - tx, (q[1] ?? 0) - ty) < 0.02)
      )
        roots.push([tx, ty]);
    }
  return roots;
}

describe('the quad preset under lensAuto (ADR 0126)', () => {
  const count = (lensAuto: number) => {
    const { P, L, M } = setup({ lensAuto });
    let quads = 0;
    let found4 = 0;
    for (let i = 0; i < 120; i++) {
      const r = 0.3 * Math.sqrt((i + 0.5) / 120) * P.lensR * L.scale;
      const a = i * 2.39996;
      const sx = PLATE / 2 + r * Math.cos(a);
      const sy = PLATE / 2 + r * Math.sin(a);
      const dx = (sx - PLATE / 2) / L.scale;
      const dy = (sy - PLATE / 2) / L.scale;
      const b = [dx * L.cos + dy * L.sin, -dx * L.sin + dy * L.cos] as const;
      if (brightRoots(M, P.lensR, b).length < 4) continue;
      quads++;
      const n =
        1 +
        (lensCounter(L, sx, sy, false) ? 1 : 0) +
        (lensSide(L, sx, sy, 0, false) ? 1 : 0) +
        (lensSide(L, sx, sy, 1, false) ? 1 : 0);
      if (n >= 4) found4++;
    }
    return { quads, found4 };
  };

  it('finds all four images for most sources that have them', () => {
    const { quads, found4 } = count(1);
    expect(quads).toBeGreaterThan(15);
    expect(found4 / quads).toBeGreaterThan(0.8);
  });

  it('leaves v21 solving as it was with lensAuto at 0 (no side images exist)', () => {
    const { P, L } = setup({ lensAuto: 0 });
    expect(L.natural).toBeFalsy();
    const sx = PLATE / 2 + 0.05 * P.lensR * L.scale;
    expect(lensCounter(L, sx, PLATE / 2, false)).toBeDefined();
  });
});

describe('a lensed drawing at the side images (ADR 0126)', () => {
  const lib = packedLibrary(META.vectors);
  const BIG = (() => {
    let best = 0;
    for (let d = 0; d < lib.nDrawings; d++)
      if ((lib.table[d * DRAWING_WORDS + 7] ?? 0) > (lib.table[best * DRAWING_WORDS + 7] ?? 0))
        best = d;
    return best;
  })();

  /** the drawing's stroke ends at root `idx`, and the root of each end's own source place */
  function ends(idx: number, x: number, y: number, size: number) {
    const { L } = setup({ lensAuto: 1 });
    const n = lib.table[BIG * DRAWING_WORDS + 7] ?? 0;
    const spec = { rows: 1, strideCaps: n, strideDots: 0, strideBlobs: 0 };
    const run = (warp: number) => {
      const fl = new Float32Array(VINST_WORDS);
      const u = new Uint32Array(fl.buffer);
      writeRow(fl, u, 0, spec, {
        m: [size, 0, 0, size],
        x,
        y,
        ps: 0.42,
        drawing: BIG,
        warp,
        k: 1,
        root: idx,
      });
      // the post hook as the identity, as lens-warp.test.ts does
      fl.set([1, idx, 0, 0], 8);
      fl.set([1, 0, 0, 1], 12);
      const X = vectorInputs(
        lib,
        {
          inst: fl.buffer,
          streamSegs: new ArrayBuffer(32),
          uniform: { n_inst: 1, n_cap_slots: n, wobble: 0, pen_line: 2.4 },
        } as never,
        new Uint32Array(24),
        new Float32Array(24),
        packNoise(),
        undefined,
        L,
      );
      const out = new Float32Array(n * 8);
      const keep: number[] = [];
      for (let i = 0; i < n; i++) keep.push(expandCap(X, i, out));
      return { out, keep };
    };
    const warped = run(WarpKind.lensCounter);
    const plain = run(WarpKind.post);
    let kept = 0;
    let worst = 0;
    for (let i = 0; i < n; i++) {
      if (warped.keep[i] !== 0 || plain.keep[i] !== 0) continue;
      const r = lensRoot(L, plain.out[i * 8] ?? 0, plain.out[i * 8 + 1] ?? 0, idx, false, 1);
      if (!r) continue;
      kept++;
      worst = Math.max(
        worst,
        Math.hypot((warped.out[i * 8] ?? 0) - r.x, (warped.out[i * 8 + 1] ?? 0) - r.y),
      );
    }
    return { kept, worst };
  }

  it('puts every vertex at its own root of the lens equation, for the counter and each side image', () => {
    for (const idx of [0, 1, 2]) {
      const r = ends(idx, PLATE / 2 + 3, PLATE / 2 + 1, 5);
      expect(r.kept).toBeGreaterThan(5);
      expect(r.worst).toBeLessThan(1e-3);
    }
  });
});
