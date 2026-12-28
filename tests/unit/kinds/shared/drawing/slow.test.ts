import { expect, it } from 'vitest';
import type { Made } from '../../../../../src/makers/shared/records/things';
import { onSite } from '../../../../../src/engine/run/things/scene';
import { form } from '../../../../../src/makers/life/fauna/core';
import { redDeer, someDeer } from '../../../../../src/kinds/life/red-deer/world';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { freeTests, isSlow } from './free';

const together: readonly string[] = ['far-wood', 'fungi', 'ossar', 'sea-life', 'small-life', 'alien-things', 'place-things', 'rock-place', 'sea-isle', 'works'];
freeTests(WORLD_KINDS.filter(k => isSlow(k) && together.includes(k.id)), true);

it('has a test file for every kind with a slow job', () => {
  const files = Object.keys(import.meta.glob('./parts/jobs/*/*.test.ts')).map(path => path.split('/').at(-1)!.slice(0, -'.test.ts'.length));
  expect([...files, ...together].sort()).toEqual(WORLD_KINDS.filter(isSlow).map(k => k.id).sort());
});

const place = onSite(0, [0, 0, 0], 0).place;
it('a deer gets finer without moving its outline, and says how much it holds', () => {
    const item = someDeer(1, place, 'hind').data, at = redDeer.levels.map((l, i) => i ? Object.entries(redDeer.jobs!).filter(([n]) => n === l.needs!.job || n === l.more![0]!.needs?.job).map(([, j]) => j.run(item.form) as Made) : []);
    at.forEach((m, i) => { const bytes = m.reduce((a, x) => a + x.index.byteLength + x.words.byteLength, 0); if (i) expect(bytes, `level ${i}`).toBeLessThan(redDeer.levels[i]!.bytes(item)); });
    const { who } = item.form, a = form(who, { fine: 3, splits: 0, tufts: 0 }), b = form(who, { fine: 3, splits: 1, tufts: 0 }), skin = (x: typeof a) => { const n: number[] = []; for (let i = 0; i < x.words.length; i += 8) if (x.words[i + 5]! >>> 24 === 0) n.push(i); return n; }, fa = new Float32Array(a.words.buffer), fb = new Float32Array(b.words.buffer);
    const off = skin(a).map(i => Math.hypot(...[0, 1, 2].map(k => fa[i + k]! - fb[i + k]!))).sort((x, y) => x - y); expect(off[Math.floor(off.length * 0.99)]).toBeLessThan(0.004);
}, 300_000);
