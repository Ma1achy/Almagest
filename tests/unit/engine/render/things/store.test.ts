import { afterEach, expect, it, vi } from 'vitest';
import { mockGpuDevice } from '../../../helpers/gpu';
import { valueOf } from '../../../names/value';
import { SolidScene } from '../../../../../src/engine/render/things/scene';
import { ThingStore } from '../../../../../src/engine/render/things/store.gpu';

afterEach(() => vi.unstubAllGlobals());

it('reclaims retired meshes before staging the 59 MB body and keeps its parent through the upload', () => {
  const store = valueOf(ThingStore.open(mockGpuDevice().device)), scene = new SolidScene();
  const add = (key: string, bytes: number) => {
    scene.meshes.set(key, { key, words: new Uint32Array(bytes / 4), index: new Uint32Array(0) });
    return { level: 1, errorM: 1, needs: [key], mesh: key, corners: 3 };
  };
  // source: things-drawn bench at 45 m and skin.test.ts measured coarse size.
  const parent = { ...add('parent', 20520), level: 0 };
  scene.forms.push({ program: 0, slot: 0, levels: [add('left', 40 << 20), parent] });
  expect(store.update(scene, () => 0, 1)).toBeUndefined();
  scene.meshes.delete('left');
  scene.forms[0] = { program: 0, slot: 0, levels: [add('close', 59 << 20), parent] };
  for (let frame = 2; frame <= 5; frame++) {
    expect(store.update(scene, () => 0, frame)).toBeUndefined();
    const levels = store.forms(scene, 0).archetypes[0]!.lods;
    expect(levels[1]!.resident).toBe(true);
    expect(levels[0]!.resident).toBe(frame === 5);
  }
  store.destroy();
});
