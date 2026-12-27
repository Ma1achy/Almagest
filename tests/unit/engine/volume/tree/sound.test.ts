// Numbers that would leave a ray without an end are refused before any upload, by name.
import { describe, expect, it } from 'vitest';
import { rayParts, unsound } from '../../../../../src/engine/volume/sound';
import { VtTree } from '../../../../../src/engine/volume/tree/index';

const galaxy = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0] as [number, number, number], aabbLo: [-5, -5, -2] as [number, number, number],
  aabbHi: [5, 5, 2] as [number, number, number], rootLevel: -1, maxLevel: 10, kpcPerUnit: 4, tableRow: 0, eyeRow: 0 };

describe('what a ray is made of', () => {
  it('refuses a galaxy with a transform or box that is no finite number, and says which', () => {
    const bad: [Partial<typeof galaxy>, RegExp][] = [
      [{ rotation: [1, 0, 0, 0, NaN, 0, 0, 0, 1] }, /rotation is .*NaN/], [{ scale: 0 }, /scale .*Infinity/], [{ scale: Infinity }, /scale .*Infinity/], [{ scale: NaN }, /scale .*NaN/],
      [{ translation: [0, Infinity, 0] }, /translation is 0, Infinity, 0/], [{ aabbLo: [-Infinity, -5, -2] }, /low corner/], [{ aabbHi: [5, 5, NaN] }, /high corner/],
      // Finite here, infinite in the 32 bits of the graphics card.
      [{ aabbHi: [5, 1e39, 2] }, /high corner is 5, 1e\+39, 2/], [{ kpcPerUnit: NaN }, /kpc per unit/],
      // Whole numbers: a NaN's bits in one of these read as 2,143,289,344 on the card.
      [{ rootLevel: NaN }, /root level is NaN/], [{ rootLevel: 2143289344 }, /root level is 2143289344/], [{ rootLevel: .5 }, /root level is 0.5/], [{ rootLevel: -32 }, /root level is -32/], [{ maxLevel: 200 }, /finest level is 200/],
      [{ aabbLo: [5, -5, -2] }, /box is 5, -5, -2 to 5, 5, 2/], [{ aabbHi: [1e30, 5, 2] }, /box is/], [{ aabbHi: [1e6, 1e6, 2] }, /root grid is/]];
    for (const [patch, says] of bad) {
      const tree = new VtTree();
      expect(() => tree.addSystem({ ...galaxy, ...patch })).toThrow(says);
      expect(tree.systems.length + tree.count).toBe(0);
    }
    expect(new VtTree().addSystem(galaxy)).toBe(0);
  });
  it('checks every number of the camera that a ray is made from', () => {
    const sound = Float32Array.from({ length: 80 }, (_, i) => i + 1);
    expect(unsound(rayParts(sound))).toBeNull();
    for (const i of [3, 7, 12, 13, 14, 16, 17, 18, 20, 21, 22, 26, 49, 50]) for (const x of [NaN, Infinity, -Infinity]) {
      const obs = sound.slice(); obs[i] = x;
      expect(unsound(rayParts(obs)), `word ${i}`).not.toBeNull();
    }
    const flat = sound.slice(); flat[49] = 0;
    expect(unsound(rayParts(flat))).toMatch(/focal length/);
  });
});
