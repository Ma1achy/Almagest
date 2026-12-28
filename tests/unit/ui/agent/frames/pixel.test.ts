import { expect, it, vi } from 'vitest';
import { WebMarks } from '../../../../../src/engine/render/web/marks.gpu';
import { WgslExec, WgslParser, WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { fragmentSum } from '../../../../../src/ui/inspect/fragment-sum.dev';
import { fragmentShader } from '../../../../../src/ui/inspect/fragment-shader.dev';
import { inspectPixel } from '../../../../../src/ui/inspect/pixel.dev';
import type { BareSession } from '../../../../../src/session/index';
import { parse } from '../../../../../src/ui/verbs.mjs';

it('sorts by distance after depth testing, and reports a planted one-code error on the screen', () => {
  const layer = (draw: number, depth: number, rgba: number) => ({ draw, row: 0, depth, distanceM: 1 / depth, level: 'stars', rgba });
  const answer = fragmentSum([layer(2, .1, 0xffffffff), layer(1, .5, 0x800000ff), layer(0, .2, 0xffff0000)], [129, 0, 127]);
  expect(answer.parts.map(p => p.distanceM)).toEqual([2, 5, 10]);
  expect(answer.parts[1]!.heldBack).toEqual([0, 0, 128]);
  expect(answer.parts[2]!.passed).toBe(false);
  expect(answer.sumRgb8).toEqual([128, 0, 127]);
  expect(answer.differenceRgb8).toEqual([1, 0, 0]);
  expect(fragmentSum([], [2, 3, 4]).differenceRgb8).toEqual([2, 3, 4]);
});

it('records the fragment of the real flat pass only at the pixel requested', () => {
  const code = fragmentShader().replace('override nearM: f32;', 'const nearM: f32 = 0.001;');
  expect(new WgslReflect(code).entry.fragment.map(f => f.name)).toEqual(['solidPixel', 'markPixel', 'letterPixel']);
  const probe = code + `
@compute @workgroup_size(1) fn check() {
  remember(vec4f(3.5, 2.5, 0.5, 1.0), vec4u(7, 8, 9, 10), 255u);
  remember(vec4f(4.5, 2.5, 0.5, 1.0), vec4u(8, 9, 10, 11), 127u);
}`;
  const trace = new Uint32Array(20);
  new WgslExec(new WgslParser().parse(probe)).dispatchWorkgroups('check', 1, { 1: [trace, { uniform: new Uint32Array([3, 2, 5, 0]) }] });
  expect(trace[0]).toBe(1);
  expect(trace.slice(4, 6)).toEqual(new Uint32Array([5, 255]));
  expect(trace.slice(8, 12)).toEqual(new Uint32Array([7, 8, 9, 10]));
});

it('takes integer coordinates within the actual picture only', async () => {
  const session = { camera: { width: 16, height: 12 } } as BareSession;
  for (const words of [['16', '0'], ['2', '12'], ['-1', '2'], ['3.1', '2'], ['2']]) {
    const ask = parse(['pixel', ...words, '--why']);
    const result = await inspectPixel({ session, request: ask, waits: {} } as unknown as Parameters<typeof inspectPixel>[0]);
    expect(result).toMatchObject({ ok: false, error: { kind: 'usage', say: expect.stringContaining('15 11') } });
  }
});

it('locates identical catalogue marks by slot across split and coalesced draws', () => {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2 });
  try {
    const device = { limits: { maxStorageBufferBindingSize: 2 * 12 * 4 }, queue: { writeBuffer() {} },
      createBuffer: ({ size }: { size: number }) => ({ size, destroy() {} }) };
    const marks = new WebMarks(device as unknown as GPUDevice);
    marks.update({ spans: new Uint32Array([9, 1, 11, 3]), drawn: new Uint32Array([11, 9]), words: new Uint32Array(4 * 12) }, 12);
    const [first, next] = marks.drawn();
    expect(marks.sourceOf(first!.buffer, 0)).toEqual({ slot: 9, row: 0 });
    expect(marks.sourceOf(first!.buffer, 1)).toEqual({ slot: 11, row: 0 });
    expect(marks.sourceOf(next!.buffer, 1)).toEqual({ slot: 11, row: 2 });
    marks.destroy();
    expect(marks.sourceOf(next!.buffer, 1)).toBeUndefined();
  } finally { vi.unstubAllGlobals(); }
});
