import { expect, it } from 'vitest';
import { able, drawNative } from '../../../helpers/native';
import { validateWgsl } from '../../../helpers/native/validate';
import { mistCode } from '../../../../../src/engine/render/things/mist/pass.gpu';
import { MIST_FLOATS, mistRows, standing } from '../../../../../src/engine/render/things/mist/rows';
import { crownsOver, mistOfPlace, standingMist, MIST_M } from '../../../../../src/kinds/land/standing-mist/world';
import type { Vector3 } from '../../../../../src/core/math/vec';

const axes: readonly [Vector3, Vector3, Vector3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const EARTH_M = 6.371e6, SUN_M = 1.496e11;

it('takes the mist of a rainforest from its place, about the eye it was seen from', () => {
  const place = mistOfPlace('l-rainforest')!, bodies = standing(standingMist.mist!(place));
  expect(bodies).toHaveLength(1);
  const rows = mistRows([{ at: [0, 0, 10], mist: { axes, size: 1, bodies } }], [0, 0, 7], 2);
  expect(rows).toHaveLength(MIST_FLOATS);
  expect([...rows.slice(0, 3)]).toEqual([0, 0, 6]);
  expect(rows[3]).toBeCloseTo(0.0025, 6);
  expect(rows[7]).toBe(MIST_M);
});

it('is a sound shader', () => { validateWgsl('mist', mistCode); });

function seen(loss: number, struckM: number, shadeFromM = Infinity, under?: { open: number; highM: number }) {
  const cut = mistCode.replace(/@group\(0\) @binding\((8|10|11)\)[^;]+;/g, '').replace(/fn shadeShare\([\s\S]*?\n}/, `fn shadeShare(frame: u32, atM: vec3f, n: vec3f, light: u32) -> f32 { return select(1.0, 0.0, length(atM) > ${Number.isFinite(shadeFromM) ? shadeFromM.toFixed(1) : '1e9'}); }`)
    .replace(/fn onLight[^\n]*\n/, '').replace(/fn shadeClip\([^\n]*\n/, '').replace(/struct ShadeSquare[\s\S]*?struct ShadeView[^\n]*\n/, '').replace(/shadeView\.lights\[0\]\.at\.xyz/g, 'vec3f(0.0, 0.0, 1.0)').replace(/shadeView\.leaf/g, 'vec3f(0.12, 0.2, 0.04)')
    .replace('var<uniform> mistView: MistView', 'var<storage, read> mistViews: array<MistView>').replace(/\bmistView\./g, 'mistViews[0].')
    .replace(/@binding\(9\)/, '@binding(3)')
    .replace(/@compute[\s\S]*$/, '@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { hits[id.x] = throughMist(hits[id.x], vec3f(1.0, 0.0, 0.0), 0.5); }');
  const hits = new Float32Array(20), view = new Float32Array(24), words = new Uint32Array(view.buffer);
  if (struckM) { hits[0] = struckM; hits.set([1, 2, 3], 12); }
  view.set([1, 1, 1], 0); view.set([0, 0, EARTH_M], 16); words[19] = 1;
  const rows = mistRows([{ at: [0, 0, 0], mist: { axes, size: 1, bodies: [{ is: 'even', at: [0, 0, 0], half: [160, 160, 160], loss, g: 0.72, ...under && { under } }] } }], [0, 0, 0], 1);
  const sun = new Float32Array(20 + 8), sunWords = new Uint32Array(sun.buffer);
  sun.set([EARTH_M, 8000, 0, 1]); sunWords.set([5, 0, 1, 0], 4);
  sun.set([0, 0, SUN_M, 6.96e8, 100, 100, 100], 20); sunWords[27] = 0xffffffff;
  return drawNative(cut, [hits, view, rows, sun], [1, 1], 1, 0);
}

it.runIf(able)('dims what stands in mist, adds the light the sun throws in it, and leaves the sky behind its far end', () => {
  const [near, open, shaded] = [seen(0.0025, 100), seen(0.0025, 0), seen(0.0025, 0, 40)];
  const phase = 0.0795775 * (0.75 * (1 - 0.72 ** 2) / (1 + 0.72 ** 2) ** 1.5 + 0.25), left = Math.exp(-0.25), far = Math.exp(-0.4);
  expect(near[12]).toBeCloseTo(left, 3);
  expect(near[8]).toBeCloseTo(100 * phase * (1 - left), 2);
  expect(near[0]).toBe(100);
  expect(open[0]).toBeCloseTo(160, 2);
  expect(open[16]).toBeCloseTo(far, 3);
  expect(open[8]).toBeCloseTo(100 * phase * (1 - far), 2);
  expect(shaded[8]! / open[8]!).toBeCloseTo((1 - Math.exp(-0.1)) / (1 - far), 1);
});

it.runIf(able)('fills the air under crowns with the green light of their leaves', () => {
  const plain = seen(0.0025, 0, 0), wood = seen(0.0025, 0, 0, { open: 0.25, highM: 30 }), left = 1 - Math.exp(-0.4);
  expect(plain[8]).toBeCloseTo(0, 5);
  const [red, green, blue] = [8, 9, 10].map(i => wood[i]!);
  expect(green).toBeCloseTo(100 * (0.25 ** Math.sqrt(0.8) - 0.25) * left * 0.5 / Math.PI, 3);
  expect(green).toBeGreaterThan(1.5 * red!);
  expect(red).toBeGreaterThan(2 * blue!);
});

it('knows how much sky the crowns leave open over a wood, and that a meadow has none over it', () => {
  const wood = crownsOver('l-rainforest', 0, 0)!;
  expect(wood.open).toBeGreaterThan(0.02);
  expect(wood.open).toBeLessThan(0.6);
  expect(wood.highM).toBeGreaterThan(12);
  expect(crownsOver('l-meadow', 0, 0)).toBeUndefined();
});
