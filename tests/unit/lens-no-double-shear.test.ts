/**
 * A deep-field drawing is not sheared as well as lensed (ADR 0107): v21's weak shear about a mass
 * (`massive`) stands in for a lens the engine does not solve; with `lensField` the real lens bends
 * every vertex, so the shear is skipped.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { CpuStipple } from '../../src/fallback/stipple';
import { buildScene } from '../../src/model/scene';
import { cameraOf } from '../../src/view/camera';
import { META } from './support/vectors';

/** the rows of the deep field's drawings with `massive` as given */
function rows(extra: Record<string, number>, massive: boolean) {
  const P = presetParams('Lens: Einstein ring', 7, { field: 1, ...extra });
  const scene = buildScene(P, META);
  if (!scene.sky) throw new Error('no sky');
  scene.sky.massive = massive;
  const out = new CpuStipple(scene).view(cameraOf(P)).sky;
  if (!out || out.nRows === 0) throw new Error('no rows');
  return new Float32Array(out.rows, 0, out.nRows * 16);
}

describe('the weak shear and the real lens', () => {
  it('is applied without the lens (v21): a massive galaxy shears the drawings', () => {
    const a = rows({}, true);
    const b = rows({}, false);
    expect(a.length).toBe(b.length);
    expect(a.some((x, i) => x !== b[i])).toBe(true);
  });

  it('is skipped with the lens on, so the drawings are lensed once', () => {
    const a = rows({ lensField: 1 }, true);
    const b = rows({ lensField: 1 }, false);
    expect(a.length).toBe(b.length);
    expect(a.every((x, i) => x === b[i])).toBe(true);
  });
});

describe('a magnified image keeps its surface brightness (ADR 0107)', () => {
  const view = (extra: Record<string, number>) => {
    const P = presetParams('Lens: Einstein ring', 7, { field: 1, ...extra });
    const out = new CpuStipple(buildScene(P, META)).view(cameraOf(P, 0.4)).sky;
    if (!out) throw new Error('no sky');
    return out;
  };

  it('draws exactly the dots of the visible galaxies without the lens', () => {
    const o = view({});
    expect(o.nDots).toBe(o.visible.reduce((a, v) => a + v.np, 0));
  });

  it('draws more with the lens: counter-images and copies of the magnified ones', () => {
    const o = view({ lensField: 1 });
    const prim = o.visible.reduce((a, v) => a + v.np, 0);
    expect(o.nDots).toBeGreaterThan(prim);
    // the copies are drawn too: more than a counter-image pass alone could add (one per dot at most)
    expect(o.nDots).toBeLessThan(prim * 5);
  });
});
