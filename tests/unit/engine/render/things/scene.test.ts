import { expect, it } from 'vitest';
import { RowLayout } from '../../../../../src/engine/render/things/rows';
import { MESH_BYTES, SolidScene, SolidSender, type SolidItem } from '../../../../../src/engine/render/things/scene';
import { NONE, materialRow } from '../../../../../src/core/physics/matter/types';

const item = (key: string): SolidItem => ({ key, frame: 'ground', at: [0, 0, 1], radiusM: 1, words: new Uint32Array(4), placed: new Float32Array(32) });
const view = { errorPx: 1, leastPx: 1.5 };

it('carries each mesh, row and material once, and lets go of what has left', () => {
  const sender = new SolidSender(), scene = new SolidScene(), a = item('a'), b = item('b');
  expect(sender.take()).toBeUndefined();
  sender.mesh('oak/1', { index: new Uint32Array(3), words: new Uint32Array(5) });
  sender.mesh('oak/1', { index: new Uint32Array(3), words: new Uint32Array(5) });
  expect(sender.material('moss', () => materialRow({ sub: [1, NONE, NONE, NONE], rough: 1 }))).toBe(0);
  expect(sender.material('moss', () => materialRow({ sub: [1, NONE, NONE, NONE], rough: 1 }))).toBe(0);
  sender.show(new Map([['a', a], ['b', b]]), view);
  const first = sender.take()!;
  expect(first.meshes).toHaveLength(1);
  expect(first.materials).toHaveLength(1);
  scene.apply(first);
  expect([...scene.items.keys()]).toEqual(['a', 'b']);
  sender.show(new Map([['a', a], ['b', b]]), view);
  expect(sender.take()).toBeUndefined();
  sender.show(new Map([['b', b]]), view);
  const second = sender.take()!;
  expect(second.items).toHaveLength(0);
  scene.apply(second);
  expect([...scene.items.keys()]).toEqual(['b']);
  expect(scene.meshes.has('oak/1')).toBe(true);
});

it('lets the least recently drawn meshes go when the room is spent, and never one in use', () => {
  const sender = new SolidSender(), scene = new SolidScene(), big = () => ({ index: new Uint32Array(3), words: new Uint32Array(0.6 * MESH_BYTES / 4) });
  sender.mesh('old', big());
  sender.show(new Map(), view);
  sender.mesh('used', big());
  sender.use('used');
  sender.show(new Map(), view);
  scene.apply(sender.take()!);
  expect([...scene.meshes.keys()]).toEqual(['used']);
  expect(sender.hasMesh('old')).toBe(false);
});

it('writes and reads every type of a row at the places that its shader reads', () => {
  const layout = new RowLayout({ fixed: { crown: 'vec3f', thick: 'f32', number: 'u32', leaf: 'material', tint: 'unorm4', span: 'half2', turn: 'quat' } }, 1);
  const words = new Uint32Array(20), values = { crown: [1, 2, 3], thick: 0.5, number: 7, leaf: materialRow({ sub: [1, NONE, NONE, NONE], rough: 1 }), tint: [0, 1, 0.2, 0.4], span: [0.5, 2], turn: [0, 0, 0, 1] };
  layout.write(values, words, 3, () => 9);
  const back = layout.read(words, 3);
  expect(back).toMatchObject({ crown: [1, 2, 3], thick: 0.5, number: 7, leaf: 9, span: [0.5, 2], turn: [0, 0, 0, 1] });
  expect(layout.words).toBe(13);
  expect(layout.wgsl('oak')).toContain('material_row(pool[o + 6u])');
  expect(() => { layout.write({ ...values, thick: undefined }, words, 3, () => 0); }).toThrow("Supply a value for 'thick'");
});
