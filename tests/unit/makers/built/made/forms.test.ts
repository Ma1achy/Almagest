import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { firstForm, runsOf, burns, standsKept } from '../../../../../src/makers/built/made/core';
import { KEPT_LINES, formOf, writtenForms } from '../../../../../src/makers/built/made/kept/forms';
import { readHead } from '../../../../../src/makers/built/made/kept/file';
import { TRIANGLE, packed, unpacked } from '../../../../../src/makers/built/made/kept/pack';

const FILE = new URL('../../../../../src/makers/built/made/kept/forms.bin', import.meta.url);

it('keeps the first forms as the maker gives them', () => {
  const kept = readFileSync(FILE), made = Buffer.from(writtenForms());
  expect(kept.length).toBe(made.length);
  expect(kept.equals(made)).toBe(true);
}, 300_000);

it('has a form for each run of a kept line, so that nothing is grown before it stands', () => {
  const file = readFileSync(FILE), { head } = readHead(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
  expect(Object.keys(head.lines)).toEqual([...KEPT_LINES]);
  for (const line of KEPT_LINES) {
    expect(standsKept(line)).toBe(true);
    for (const run of runsOf(line, 12000)) expect(firstForm(line, run)!.length, `${line} ${run.shape}`).toBeGreaterThan(0);
  }
  expect(burns('craft look id=winged-carrier only=booster-left')).toBe(false);
});

it('packs a form to within a millimetre and keeps its stuffs and its backs', () => {
  const line = 'craft look id=winged-carrier only=booster-left', run = runsOf(line, 12000)[0]!, words = formOf(line, run), again = unpacked(packed(words), 0, words.length / TRIANGLE);
  const [a, b] = [words, again].map(w => new Float32Array(w.buffer));
  for (let i = 0; i < words.length; i++) {
    const k = i % TRIANGLE;
    if (k === 18) expect(again[i]).toBe(words[i]);
    else if (k < 9 || k > 11) expect(Math.abs(a![i]! - b![i]!)).toBeLessThan(2e-3);
  }
});
