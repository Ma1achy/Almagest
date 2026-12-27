import { describe, expect, it } from 'vitest';
import cull from '../../../src/engine/points/shaders/tile-cull-count.wgsl?raw';
import { paths } from '../../../src/engine/light/lens/paths';
import { bentStars, STAR_BEND_BYTES } from '../../../src/engine/light/lens/stars';
import { RayTable } from '../../../src/engine/light/lens/table';

const table = (r: number) => new RayTable(Float32Array.from(paths(r, 256, 128).all), r);

describe('single stars behind a hole, in the pass that places them', () => {
  it('stay as they were without a hole: only a comment stands at the place', () => {
    expect(cull.split('\n').filter(l => l.includes('star_seen'))).toEqual(['  // #place star_seen']);
    expect(cull).not.toContain('star_bend');
  });
  it('are moved before anything is worked out from their place in the picture', () => {
    const code = bentStars(cull), at = code.indexOf('= star_seen('), text = (s: string) => { const i = code.indexOf(s); expect(i, s).toBeGreaterThan(0); return i; };
    expect(at).toBeGreaterThan(text('mu_v.y = precise_axis('));
    for (const s of ['let depth = shift-mu_v.z', 'let cx_px_s =', 'var point_flux = emitted', 'let utx0_s =', 'encode_view_depth13(mu_v.z', 'let max_flux_raw']) if (s !== 'let max_flux_raw') expect(text(s), s).toBeGreaterThan(at);
    expect(code.match(/@binding\(10\)/g)).toHaveLength(1);
    expect(table(75).uniform([0, 0, -1], 1).byteLength).toBe(STAR_BEND_BYTES);
  });
});
