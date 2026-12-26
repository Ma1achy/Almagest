// What takes seconds to make, tried once in the whole suite: the slow levels of all kinds, and what a deer's levels owe one another.
import { expect, it } from 'vitest';
import type { Made } from '../../../src/engine/kind';
import { onSite } from '../../../src/engine/scene';
import { form } from '../../../src/makers/fauna/core';
import { KINDS } from '../../../src/kinds/index';
import { redDeer, someDeer } from '../../../src/kinds/red-deer/index';
import { freeTests, isSlow } from '../kinds/free';
import { posed } from '../engine/pose';

freeTests(KINDS.filter(isSlow), true);
const place = onSite(0, [0, 0, 0], 0).place;
it('a deer gets finer without moving its outline, and says how much it holds', () => {
    const item = someDeer(1, place, 'hind').data, at = redDeer.levels.map((l, i) => i ? Object.entries(redDeer.jobs!).filter(([n]) => n === l.needs!.job || n === l.more![0]!.needs?.job).map(([, j]) => j.run(item.form) as Made) : []);
    at.forEach((m, i) => { const bytes = m.reduce((a, x) => a + x.index.byteLength + x.words.byteLength, 0); if (i) expect(bytes, `level ${i}`).toBeLessThan(redDeer.levels[i]!.bytes(item)); });
    const { who } = item.form, a = form(who, { fine: 3, splits: 0, tufts: 0 }), b = form(who, { fine: 3, splits: 1, tufts: 0 }), skin = (x: typeof a) => { const n: number[] = []; for (let i = 0; i < x.words.length; i += 8) if (x.words[i + 5]! >>> 24 === 0) n.push(i); return n; }, fa = new Float32Array(a.words.buffer), fb = new Float32Array(b.words.buffer);
    const off = skin(a).map(i => Math.hypot(...[0, 1, 2].map(k => fa[i + k]! - fb[i + k]!))).sort((x, y) => x - y); expect(off[Math.floor(off.length * 0.99)]).toBeLessThan(0.004);
}, 300_000);
it('stag and calf stand on the ground all through their round', () => {
  for (const id of ['stag', 'calf'] as const) for (let k = 0; k < 13; k++) { const item = someDeer(1, place, id, k / 13), z = posed(redDeer, { ...item, pieces: [{ number: 0 }], groups: undefined }, 2, 1, 1200)[0]!.map(x => x.p[2]); expect(Math.min(...z), `${id} ${k}`).toBeGreaterThan(-0.03); expect(Math.min(...z), `${id} ${k}`).toBeLessThan(0.03); }
}, 300_000);
