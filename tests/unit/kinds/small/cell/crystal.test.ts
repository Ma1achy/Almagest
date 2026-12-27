import { expect, it } from 'vitest';
import OLD from './crystal.json';
import { charge, felt, spot } from '../../../../../src/kinds/small/cell/crystal';
import { OLD_BED } from '../../../../../src/kinds/small/sand';

// crystal.json: clip.py of cloud/inner-zoom, `probe` and `drawn`, at 64 by 48; forty places of each picture.
it('ends at the same atom', () => { const s = spot(OLD_BED); s.a.forEach((x, i) => expect(x).toBeCloseTo(OLD.a[i]!, 1)); expect(s.z0).toBeCloseTo(OLD.z0, 1); });
it.each(OLD.pictures.map(p => [`${p.kind}, ${p.field.toPrecision(3)} m`, p] as const))('%s', (_, p) => {
  const probe = p.kind === 'probe', w = { field: p.field * (probe ? 1e9 : 1e10), w: 64, h: 48, cx: 0, cy: 0 }, r = probe ? felt(w, OLD_BED) : charge(w, OLD_BED), off = p.at.map(([x, y, ...v]) => Math.max(...v.map((c, b) => Math.abs(c - r.a[3 * (y! * 64 + x!) + b]!)))).sort((a, b) => a - b);
  // The address may lie two picometres beside the old one (sand.test.ts): a hair of the narrowest probe pictures.
  expect(off[36]).toBeLessThan(0.02);
});
