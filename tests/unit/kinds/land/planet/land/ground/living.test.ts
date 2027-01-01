import { describe, expect, it } from 'vitest';
import { groundEye } from '../../../../../../../src/engine/render/matter/surface/ground';
import { LIVE } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { EARTH, groundProbe, PATTERN, R } from './matter';
import { leaves, living } from './samples';

const { run, mean } = groundProbe(LIVE, EARTH);

describe('living ground', () => {
  it('keeps the mean spectrum of leaf litter at a one-millimetre footprint', () => {
    const cover = [0, 0, 0, 0, 0, 0, 1, 0];
    const count = leaves.length / 4;
    const out = run(count, leaves, PATTERN(cover, 0), 10, groundEye([0, 0, 1], R, 0, EARTH));
    const ratios = [.65, .55, .45].map((wavelengthUm, channel) => {
      let reflectance = 0;
      for (let i = 0; i < count; i++) reflectance += out[10 * i + channel]! / count;
      return reflectance / mean(cover, wavelengthUm);
    });
    console.log('leaves at 1 mm, red, green and blue over the page', ratios.map(value => value.toFixed(3)).join(' '));
    expect(Math.max(...ratios.map(value => Math.abs(value - 1)))).toBeLessThan(.06);
  });

  // source: the land at 0 N 170 W of the wet world, as its page has it.
  const here = [.02, .06, .01, .11, 0, 0, .8, 0], lum = (o: Float32Array, i: number) => (o[10 * i]! + o[10 * i + 1]! + o[10 * i + 2]!) / 3;
  it('has a build for its leaves, keeps the colour of its page at every distance, and is even at none that a person sees', () => {
    const rows: string[] = [], seen: number[] = [], most: number[] = [];
    // source: two kilometres of ground: soils lie in fields of 32 m, and 90 m hold too few of them to have the shares of the page.
    for (const [fp, samples] of living) {
      const N = 1800, out = run(N, samples, PATTERN(here, .014), 10, groundEye([0, 0, 1], R, 0, EARTH)), m = [0, 1, 2].map(c => { let a = 0; for (let i = 0; i < N; i++) a += out[10 * i + c]! / N; return a; }), mid = (m[0]! + m[1]! + m[2]!) / 3; let s = 0; for (let i = 0; i < N; i++) s += (lum(out, i) / mid - 1) ** 2 / N;
      const over = [.65, .55, .45].map((um, c) => m[c]! / mean(here, um)); rows.push(`${fp} m a pixel: over the page ${over.map(x => x.toFixed(2)).join(' ')}, differs by ${Math.sqrt(s).toFixed(3)}`); seen.push(Math.sqrt(s)); most.push(Math.max(...over.map(x => Math.abs(x - 1))));
    }
    console.log(rows.join('\n')); expect(Math.max(...most), rows.join('\n')).toBeLessThan(.12); expect(seen[0]).toBeGreaterThan(.3); for (const s of seen.slice(0, 7)) expect(s).toBeGreaterThan(.08); expect(seen.at(-1)).toBeLessThan(.02);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeLessThan(1.25 * seen[i - 1]! + .02);
  });
});
