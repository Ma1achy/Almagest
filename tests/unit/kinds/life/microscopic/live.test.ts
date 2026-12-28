import { describe, expect, it } from 'vitest';
import { inIce } from '../../../../../src/kinds/life/microscopic/cell/bacterium';
import { plastid } from '../../../../../src/kinds/life/microscopic/tissues/leaf';
import { makePage, windowOf } from '../../../../../src/kinds/life/microscopic/view/pages';
import { pond } from '../../../../../src/kinds/life/microscopic/ground/pond';

describe('the layer of the small world', () => {
  it('gives every maker its own window and nothing else', () => {
    const same = (stage: string, thing: 'leaf' | 'pond', field: number, make: (w: ReturnType<typeof windowOf>) => { a: Float64Array }) => { const p = { thing, stage, x: 0, y: 0, turn: 0, field, w: 24, h: 18 }, a = make(windowOf(p)).a, b = makePage(p).rgba; for (let i = 0; i < 24 * 18; i++) for (let k = 0; k < 3; k++) expect(Math.abs(Math.min(Math.max(a[3 * i + k]!, 0), 1) * 255 - b[4 * i + k]!)).toBeLessThanOrEqual(1); };
    same('pond', 'pond', 1e-4, w => pond(w, 'dark', true)); same('plastid', 'leaf', 3e-6, w => plastid(w)); same('ice', 'pond', 1e-6, w => inIce(w));
  });
});
