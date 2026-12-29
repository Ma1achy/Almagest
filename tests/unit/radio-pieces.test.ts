/** The stored radio jets (cloud/jets-2) as the engine reads them: sound files whose light splits over .15, 1.4 and 8 GHz as in the old pictures' saved light (cloud/jets-2-images, linear/). */
import fs from 'node:fs';
import { expect, it } from 'vitest';
import { FLOW_PIECES, readFlow } from '../../src/photometric/volume/flow';
/** Share of each band in the old picture, and how far the piece may be from it: the plume is the same solve, the tail was solved again and its far wisps differ. */
const OLD = { plume: [[.4675, .319, .2135], 5e-4], tail: [[.5288, .3197, .1514], 5e-3] } as const;
it.each(Object.entries(OLD))('holds the %s of a radio galaxy with the light of its old picture', async (name, [share, off]) => {
  const b = fs.readFileSync(new URL(`../../src/photometric/physics/data/flow-radio-${name}.flow`, import.meta.url)), { head } = await readFlow(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  expect(Object.keys(FLOW_PIECES)).toContain(`radio-${name}`); expect(head).toMatchObject({ name: `radio-${name}`, spectrum: 'radio', levels: 6 });
  head.lines.forEach((x, k) => expect(Math.abs(x - share[k]!), `band ${k}`).toBeLessThan(off)); expect(head.lines.reduce((a, x) => a + x, 0)).toBeCloseTo(1, 5);
  for (const k of [0, 1, 2] as const) { expect(head.star[k]).toBeGreaterThan(0); expect(head.star[k]).toBeLessThan(head.dims[k]); expect(Number.isFinite(head.share[k]) && head.share[k]! > 0).toBe(true); }
}, 60000);
it.each([['m87-radio', 'radio', [.3343, .3336, .332]], ['m87-eye', 'synchrotron', [.3555, .3341, .3104]]] as const)('holds %s, the jet inside a galaxy, with the light of its old picture', async (name, spectrum, share) => {
  const b = fs.readFileSync(new URL(`../../src/photometric/physics/data/flow-${name}.flow`, import.meta.url)), { head } = await readFlow(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  expect(Object.keys(FLOW_PIECES)).toContain(name); expect(head).toMatchObject({ spectrum, levels: 6 }); head.lines.forEach((x, k) => expect(Math.abs(x - share[k]!), `band ${k}`).toBeLessThan(5e-4));
  for (const k of [0, 1, 2] as const) expect(Number.isFinite(head.share[k]) && head.share[k] > 0).toBe(true);
}, 60000);
it.each([['radio-double', 'radio-double', 'radio', [576, 128, 128], 43.2], ['young-star-far', 'young-star-far', 'shock', [960, 160, 160], 112.4], ['young-star-near', 'young-star-near', 'shock', [800, 128, 128], 60], ['jet-front', 'jet-front', 'shock', [128, 160, 128], 12]] as const)('holds %s whole, with finite light, and no larger on the card than said', async (name, inside, spectrum, dims, mb) => {
  const b = fs.readFileSync(new URL(`../../src/photometric/physics/data/flow-${name}.flow`, import.meta.url)), { head, levels } = await readFlow(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  expect(Object.keys(FLOW_PIECES)).toContain(name); expect(head).toMatchObject({ name: inside, spectrum, dims, levels: 6 }); expect(head.lines.reduce((a, x) => a + x, 0)).toBeCloseTo(1, 3);
  for (const k of [0, 1, 2] as const) { expect(Number.isFinite(head.share[k]) && head.share[k] > 0).toBe(true); expect(Math.max(...levels[5]!.filter((_, i) => i % 4 === k))).toBeGreaterThan(0); }
  expect(levels.reduce((a, l) => a + l.length, 0) / 1e6).toBeLessThan(mb);
}, 60000);
