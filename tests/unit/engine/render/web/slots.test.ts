import { expect, it } from 'vitest';
import type { PackedWebLight } from '../../../../../src/engine/render/picture/contract';
import { FRAME_POINT_WORDS } from '../../../../../src/engine/render/picture/contract';
import { PointPlaces } from '../../../../../src/engine/render/picture/point-places';
import { editsInVec4s } from '../../../../../src/engine/render/picture/row-edits';
import { webLightAfter } from '../../../../../src/engine/render/web/arrived';
import { WebSlots, type PointBlock } from '../../../../../src/engine/render/web/slots';

const LIMIT_WORD = 11, TABLE_WORD = 6, BAND_ROWS = 5;
const bands = { rows: Float32Array.from({ length: 4 * BAND_ROWS }, (_, i) => i), limitM: 1 };
const blockOf = (mark: number, points: number): PointBlock => ({ general: 0, rows: Float32Array.from({ length: points * FRAME_POINT_WORDS }, (_, i) => i % FRAME_POINT_WORDS === LIMIT_WORD ? 1 : mark + Math.floor(i / FRAME_POINT_WORDS) / 1000) });
const lightsIn = (data: Float32Array, count: number, bandRow: number) => {
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length), seen: number[] = [];
  for (let at = 0; at < count * FRAME_POINT_WORDS; at += FRAME_POINT_WORDS) if (data[at + LIMIT_WORD]) {
    expect(words[at + TABLE_WORD]).toBe(bandRow + at / 4);
    seen.push(data[at]!);
  }
  return seen.sort((a, b) => a - b);
};

it('changes only the rows of tiles that come and go, and the page and the chip hold the same points as a list made anew', () => {
  const slots = new WebSlots(), places = new PointPlaces(16), chip = new Float32Array(1 << 21);
  const every = Array.from({ length: 60 }, (_, i) => blockOf(i + 1, 40 + (i * 37) % 200));
  let page: PackedWebLight | undefined, shown = new Set(every.slice(0, 30)), sent = 0, whole = 0;
  for (let turn = 0; turn < 120; turn++) {
    const news = slots.take([...shown], BAND_ROWS, turn === 0);
    if (news) page = webLightAfter(page, { ...news, revision: turn, generalCandidates: 0, count: slots.count, ...!page && { bands } });
    const want = [...shown].flatMap(({ rows }) => Array.from({ length: rows.length / FRAME_POINT_WORDS }, (_, k) => rows[k * FRAME_POINT_WORDS]!)).sort((a, b) => a - b);
    expect(lightsIn(page!.data, page!.count, BAND_ROWS)).toEqual(want);
    whole += page!.count * FRAME_POINT_WORDS;
    if (turn % 3 === 0) {
      const before = BAND_ROWS * 4;
      const [first] = places.arrange([{ key: 'web', id: page!.id!, parts: [bands.rows, page!.data.subarray(0, page!.count * FRAME_POINT_WORDS)], edits: editsInVec4s(page!.edits!, BAND_ROWS) }], 10) as [number];
      const moved = places.takeMoved(), old = chip.slice(), aside = new Float32Array(4 * places.asideNeeds);
      for (const { from, to, vec4s } of moved ?? []) chip.set(old.subarray(4 * from, 4 * (from + vec4s)), 4 * to);
      while (places.waits) for (const { vec4, data, aside: waits } of places.stage(1 << 16)) { (waits ? aside : chip).set(data, 4 * vec4); sent += data.length; }
      for (const { from, to, vec4s } of places.settle()) chip.set(aside.subarray(4 * from, 4 * (from + vec4s)), 4 * to);
      expect(lightsIn(chip.slice(4 * first + before, 4 * first + before + page!.count * FRAME_POINT_WORDS), page!.count, BAND_ROWS)).toEqual(want);
    }
    shown = new Set(shown);
    if (turn % 5) { shown.delete([...shown][(turn * 7) % shown.size]!); shown.add(every[(turn * 11) % every.length]!); }
  }
  expect(sent).toBeLessThan(whole / 3 / 3);
});
