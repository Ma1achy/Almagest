import { expect, it } from 'vitest';
import { FrameResources } from '../../../src/app/measure/frame-resources';
import type { PassRecord } from '../../../src/app/measure/frame-record';

it('counts a bound allocation once, with its dimensions and format, and restores the view maker', () => {
  const book = new FrameResources();
  const make = () => ({} as GPUTextureView);
  const texture = { width: 2, height: 3, depthOrArrayLayers: 1, createView: make } as GPUTexture;
  book.texture(texture, { size: [2,3], format: 'rgba32float', usage: 1, label: 'light' });
  const group = {} as GPUBindGroup, pass = { setBindGroup() {} } as unknown as GPUComputePassEncoder;
  book.group(group, { layout: {} as GPUBindGroupLayout, entries: [0,1].map(binding => ({ binding, resource: texture.createView() })) });
  const record = { name: 'trace' } as PassRecord;
  book.begin();
  book.pass(record, pass);
  pass.setBindGroup(0, group);
  const result = book.report({ passes: [record] } as never);
  expect(result.passes[0]).toMatchObject({ bytes: 96, incomplete: false, resources: [{ name: 'light', size: [2,3,1], format: 'rgba32float' }] });
  book.remove();
  expect(texture.createView).toBe(make);
});

it('compares the actual bytes and ranges of buffer uploads between two frames', () => {
  const book = new FrameResources(), buffer = { label: 'page' } as GPUBuffer;
  const words = new Uint32Array([1,2,3,4]);
  book.begin();
  book.write(buffer, 0, words, 4, 4);
  book.write(buffer, 4, words, 8, 4);
  book.begin();
  words[2] = 0;
  book.write(buffer, 0, words, 4, 4);
  book.write(buffer, 4, words, 8, 4);
  book.write(buffer, 8, words, 4, 4);
  expect(book.report({ passes: [] } as never).repeated).toEqual([{ name: 'page', offset: 0, bytes: 4 }]);
});

import { reuseBetween } from '../../../src/app/measure/reuse';

it('identifies the rejected input and dependencies by comparing retained revisions', () => {
  const a = { fields: true, tiles: true, layer: true, front: true, inputs: { tiles: [1,2,3], layer: [], fields: [], front: [] } };
  const b = { ...a, front: false, tiles: false, inputs: { ...a.inputs, tiles: [1,2,4] } };
  expect(reuseBetween(a as never, b as never).parts).toEqual([
    { part: 'tiles', reused: false, reasons: ['points'] },
    { part: 'fields', reused: true, reasons: [] },
    { part: 'layer', reused: true, reasons: [] },
    { part: 'front', reused: false, reasons: ['Tiles changed'] },
  ]);
});
