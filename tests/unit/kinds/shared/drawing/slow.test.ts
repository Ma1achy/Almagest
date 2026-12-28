import { expect, it } from 'vitest';
import type { Made } from '../../../../../src/makers/shared/records/things';
import { onSite } from '../../../../../src/engine/run/things/scene';
import { form } from '../../../../../src/makers/life/fauna/core';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { redDeer, someDeer } from '../../../../../src/kinds/life/red-deer/world';
import { freeTests, isSlow } from './free';

freeTests(WORLD_KINDS.filter(isSlow), true);
const place = onSite(0, [0, 0, 0], 0).place;
it('a deer gets finer without moving its outline, and says how much it holds', () => {
    const item = someDeer(1, place, 'hind').data, at = redDeer.levels.map((l, i) => i ? Object.entries(redDeer.jobs!).filter(([n]) => n === l.needs!.job || n === l.more![0]!.needs?.job).map(([, j]) => j.run(item.form) as Made) : []);
    at.forEach((m, i) => { const bytes = m.reduce((a, x) => a + x.index.byteLength + x.words.byteLength, 0); if (i) expect(bytes, `level ${i}`).toBeLessThan(redDeer.levels[i]!.bytes(item)); });
    const { who } = item.form, a = form(who, { fine: 3, splits: 0, tufts: 0 }), b = form(who, { fine: 3, splits: 1, tufts: 0 }), skin = (x: typeof a) => { const n: number[] = []; for (let i = 0; i < x.words.length; i += 8) if (x.words[i + 5]! >>> 24 === 0) n.push(i); return n; }, fa = new Float32Array(a.words.buffer), fb = new Float32Array(b.words.buffer);
    const off = skin(a).map(i => Math.hypot(...[0, 1, 2].map(k => fa[i + k]! - fb[i + k]!))).sort((x, y) => x - y); expect(off[Math.floor(off.length * 0.99)]).toBeLessThan(0.004);
}, 300_000);
