import { expect, it } from 'vitest';
import { cross, len, sub } from '../../../../../src/core/math/vec';
import { TRIANGLE, runsOf, trianglesOf, type Run } from '../../../../../src/makers/built/made/core';

// source: a mark under two pixels is mixed into the paint round it, which is a stuff of its own; 0.9 % of the Shuttle's skin
const PALER = 0.015;
interface Seen { stuff: number; skinM2: number }

function seenAt(line: string, run: Run, cellM: number): Map<string, Seen> {
  const words = trianglesOf(line, run, cellM), all = new Float32Array(words.buffer), out = new Map<string, Seen>();
  for (let i = 0; i < words.length; i += TRIANGLE) {
    const at = (k: number): [number, number, number] => [all[i + k]!, all[i + k + 1]!, all[i + k + 2]!], a = at(0);
    out.set(words.subarray(i, i + 9).join(), { stuff: words[i + TRIANGLE - 1]! & 0x7fffffff, skinM2: len(cross(sub(at(3), a), sub(at(6), a))) / 2 });
  }
  return out;
}

it.each(['winged-carrier', 'comes-back', 'tall-fins'])('gives the skin of %s the same stuff when the small parts on it are folded away', id => {
  const line = `craft look id=${id}`;
  let skinM2 = 0, otherM2 = 0;
  for (const run of runsOf(line, 12000)) if (run.foldM) {
    const near = seenAt(line, run, 0);
    for (const [at, far] of seenAt(line, run, -run.foldM)) {
      const was = near.get(at);
      expect(far.stuff).toBeLessThan(run.stuffs.length);
      if (!was) continue;
      skinM2 += far.skinM2;
      if (was.stuff !== far.stuff) otherM2 += far.skinM2;
    }
  }
  expect(skinM2).toBeGreaterThan(0);
  expect(otherM2 / skinM2).toBeLessThan(PALER);
});
