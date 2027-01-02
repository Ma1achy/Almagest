import { expect, it } from 'vitest';
import { ALL_WORDS, strokes } from '../../../../../src/kinds/life/herb/strokes';
import { heldStrokes } from '../../../../../src/kinds/life/herb/pack';
import { PLANT, type PlantId } from '../../../../../src/makers/life/flora/herbs/records';

it.each((process.env.PLANTS?.split(',') ?? ['meadow', 'daisy', 'moss', 'reed', 'litter-oak', 'kelp']) as PlantId[])('lays the strokes of %s within the plant, the same each time', id => {
  const started = performance.now(), { words } = strokes(id), ms = performance.now() - started, floats = new Float32Array(words.buffer);
  console.log(JSON.stringify({ id, ms: Math.round(ms), bytes: words.byteLength }));
  expect(words.length).toBe(ALL_WORDS);
  const areas = floats.slice(3, 15);
  expect(areas.every(a => Number.isFinite(a) && a >= 0)).toBe(true);
  expect(Math.max(...areas), 'the largest stroke').toBeLessThan(4 * PLANT[id].reach ** 2);
  expect(heldStrokes(id).words, 'the shipped strokes are the ones that are laid today: npx vite-node tools/build/tables/herb-strokes.ts').toEqual(words);
}, 60_000);
