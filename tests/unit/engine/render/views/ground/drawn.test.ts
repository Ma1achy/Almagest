import { expect, it } from 'vitest';
import { direction } from '../../../../../../src/core/math/geometry/cube';
import { BOUNDS_WORDS, RELIEF_WORDS } from '../../../../../../src/engine/render/ground/relief';
import { RELIEF_AT, SHELL_AT, SOIL_WORDS, TILE_AT } from '../../../../../../src/engine/render/matter/surface/soil';
import { DrawnGround } from '../../../../../../src/engine/render/views/ground/drawn.dev';

it('tells pages side by side apart at every level, down to a texel of millimetres', () => {
  const level = 24, first = 10295108, j = 12201615, count = 6, words = new Uint32Array(count * SOIL_WORDS), floats = new Float32Array(words.buffer), relief = new Float32Array(count * RELIEF_WORDS);
  for (let slot = 0; slot < count; slot++) {
    words.set([0, level, first + slot, j], slot * SOIL_WORDS + TILE_AT);
    words[slot * SOIL_WORDS + RELIEF_AT] = slot + 1;
    floats.set([slot, 6371000], slot * SOIL_WORDS + SHELL_AT + 2);
    relief.fill(0, slot * RELIEF_WORDS + BOUNDS_WORDS, (slot + 1) * RELIEF_WORDS);
  }
  const ground = new DrawnGround({ words, floats, count }, { floats: relief }), wide = 2 ** level;
  for (let slot = 0; slot < count; slot++) expect(ground.at(direction(0, 2 * (first + slot + .5) / wide - 1, 2 * (j + .5) / wide - 1))).toMatchObject({ slot, altitudeM: slot });
});
