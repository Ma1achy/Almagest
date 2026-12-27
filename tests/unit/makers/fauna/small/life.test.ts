/** Small animals of the old pictures (src/makers/fauna/small) as laid scenes. */
import { expect, it } from 'vitest';
import { shapesOf } from '../../../../../src/makers/craft/laid/kind';
import { coarser, gather, pack } from '../../../../../src/makers/craft/laid/mesh';
import { SMALL_IDS, SMALL_PICTURES, pictureOf, smallSky } from '../../../../../src/makers/fauna/small/pictures';
import { smallScene } from '../../../../../src/makers/fauna/small/index';
import { isWork } from '../../../../../src/makers/made/works/index';
import { isLiving } from '../../../../../src/makers/ground/makers';
import { keptOf } from '../../../../../src/makers/ground/kept';

it('is taken for nobody else\'s place', () => { for (const id of SMALL_IDS) { expect(isWork(id), id).toBe(false); expect(isLiving(id), id).toBe(false); } });
it('keeps the camera and light of every old picture', () => {
  expect(SMALL_PICTURES).toHaveLength(25);
  for (const id of SMALL_IDS) { const k = keptOf(id); expect(k.sky, id).toEqual(smallSky(id)); expect(Math.hypot(...k.eye.map((x, i) => x - k.look[i]!)), id).toBeGreaterThan(0.03); }
});
it('hands one animal over: six materials a shape, scales of its wings before its corners, one code a triangle', () => {
  const s = smallScene({ alone: 'peacock', words: 'e=0.1 hair=0.1' }), shapes = shapesOf({ alone: 'peacock' }, s); let wings = 0, span = 0;
  for (const { shape } of shapes) { expect(shape.mats.length).toBeLessThanOrEqual(120); span = Math.max(span, 2 * shape.half[0], 2 * shape.half[1]); }
  // A peacock is some 6 cm from tip to tip.
  expect(span).toBeGreaterThan(0.03); expect(span).toBeLessThan(0.075);
  for (const [k, M] of s.meshes.entries()) {
    expect(M.data!.length % 6).toBe(0); if (!M.data!.length) continue; wings++;
    const o = gather(s.meshes, [{ mesh: k }]), whole = pack(o), rough = pack(coarser(o, 0.002)), own = M.data!.length;
    expect(Array.from(whole.words.subarray(0, own))).toEqual(Array.from(M.data!)); expect(Array.from(rough.words.subarray(0, 32))).toEqual(Array.from(M.data!).slice(0, 32));
    expect(whole.index.reduce((a, b) => Math.min(a, b), Infinity)).toBe(own / 6); expect(whole.index.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(whole.words.length / 6);
    // The code of the first corner is as the maker gave it.
    const c = whole.words[own + 5]!, v = M.f[0]!; for (const b of [0, 1, 2]) expect(c >>> 8 * b & 255).toBe(Math.round(255 * M.c[3 * v + b]! / 2));
  }
  expect(wings).toBeGreaterThan(0);
}, 120_000);
it('gives the same picture for the same name', () => { expect(pictureOf('b-bee')).toBe('bee'); const a = smallScene({ alone: 'ant', words: 'seed=7' }), b = smallScene({ alone: 'ant', words: 'seed=8' }); expect(a.meshes.map(m => m.corners)).not.toEqual([]); expect(a.meshes[0]!.p[0]).not.toBe(undefined); expect(b.view).toEqual(a.view); }, 60_000);
