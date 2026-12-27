// Codes that can be seen in a picture (src/names/print): dots and a QR code hold the one record of a place, are read back, and give nothing wrong when they are damaged.
import { describe, expect, it } from 'vitest';
import { dress, read, readFile, readPrint } from '../../../../src/names/picture/index';
import { encodePng, decodePng, type Picture } from '../../../../src/names/picture/png';
import { fromLayers, layersOf, placeHash, WORLD, type PlaceRecord } from '../../../../src/names/place/index';
import { drawable } from '../../../../src/names/print/font';
import { OFFERED, print, type Design } from '../../../../src/names/print/index';
import { qr, type Matrix } from '../../../../src/names/print/qr';
import { readQr } from '../../../../src/names/print/qr-read';
import { grey, type Grey } from '../../../../src/names/print/see';
import { crc32c, readStrip, strip } from '../../../../src/names/print/strip';

const BASE = 'https://example.org/almagest/';
function dice(seed: number) { let a = seed >>> 0 || 1; const next = () => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return (a >>> 0) / 2 ** 32; }; return { next, below: (n: number) => Math.floor(next() * n) }; }
const turn = (d: ReturnType<typeof dice>) => { const q = Array.from({ length: 4 }, () => d.next() - 0.5), l = Math.hypot(...q); return q.map(x => x / l) as [number, number, number, number]; };
const places: PlaceRecord[] = Array.from({ length: 12 }, (_, i) => { const d = dice(i + 1), cam = { turn: turn(d), fov: 40, mode: 'fly' as const };
  return i % 3 ? { world: WORLD, scene: { id: i % 2 ? 'spiral' : 'milky_way', seed: 1 + d.below(1e6) }, moment: BigInt(d.below(1e9)) << 32n, camera: { offset: [d.next() * 9, -d.next(), d.next()], ...cam } }
    : { world: WORLD, scene: { id: 'milky_way', seed: 1719 }, system: 'two-suns', moment: 5n << 32n, camera: { frame: 'two-suns/world/ground', offset: [3123456.789 * d.next(), -5212345.678, 1987654.321], ...cam } }; });
const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => Buffer.from(a.buffer, a.byteOffset, a.length).equals(Buffer.from(b.buffer, b.byteOffset, b.length));
const core = (r: PlaceRecord) => layersOf(r).core;
/** Draws a matrix turned and scaled, with noise, on a noisy ground. */
function scene(m: Matrix & { width?: number; height?: number }, o: { scale: number; turn?: number; noise?: number; ink?: number; paper?: number }, seed = 1): Grey {
  const d = dice(seed), mw = m.width ?? m.size, mh = m.height ?? m.size, long = Math.hypot(mw, mh), w = Math.ceil(long * o.scale + 80), h = Math.ceil((o.turn ? long : mh) * o.scale + 80), v = new Uint8Array(w * h), c = Math.cos(o.turn ?? 0), s = Math.sin(o.turn ?? 0), ink = o.ink ?? 20, paper = o.paper ?? 235;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) { const px = x + (k & 1) / 2 + 0.25 - w / 2, py = y + (k >> 1) / 2 + 0.25 - h / 2, i = Math.floor((px * c + py * s) / o.scale + mw / 2), j = Math.floor((-px * s + py * c) / o.scale + mh / 2); sum += i >= 0 && j >= 0 && i < mw && j < mh && m.dark[j * mw + i] ? ink : paper; }
    v[y * w + x] = Math.max(0, Math.min(255, sum / 4 + (d.next() - 0.5) * 2 * (o.noise ?? 0)));
  }
  return { w, h, v };
}
const ground = (w: number, h: number): Picture => { const d = dice(2); return { width: w, height: h, data: Uint8ClampedArray.from({ length: 4 * w * h }, (_, i) => i % 4 === 3 ? 255 : 90 + d.below(60)) }; };
const printed = (p: Picture, design: Design, r: PlaceRecord, name = 'Lantern Reach'): Picture => { const q = print({ w: p.width, h: p.height, data: p.data }, { design, name, core: core(r), link: BASE + placeHash(r) }); return { width: q.w, height: q.h, data: q.data }; };

describe('codes that can be seen', () => {
  it('know the published check value of CRC-32C', () => expect(crc32c(new TextEncoder().encode('123456789'))).toBe(0xe3069283));
  it('QR codes hold the short link at every turn and several sizes', () => {
    places.forEach((r, i) => { const t = BASE + placeHash(r); expect(readQr(scene(qr(t), { scale: 3 + i % 4, turn: i * 0.37, noise: 20 }, i))).toBe(t); });
    const t = BASE + placeHash(places[0]!); expect(readQr(scene(qr(t), { scale: 4, ink: 200, paper: 10 }))).toBe(t);
  });
  it('dots hold the first layer of the record, either way up, from 2.5 pixels a dot', () => {
    places.forEach((r, i) => { for (const turn of [0, Math.PI, 0.03 * i]) expect([...readStrip(scene(strip(core(r)), { scale: 2.5 + i % 5 * 1.3, turn, noise: 25, ink: 180, paper: 12 }, i)) ?? []], `${i} ${turn}`).toEqual([...core(r)]); });
  });
  it('never give a wrong place, however much is covered', () => {
    const d = dice(4); let had = 0, lost = 0;
    for (let k = 0; k < 120; k++) {
      const r = places[k % places.length]!, g = scene(strip(core(r)), { scale: 3, noise: 30, ink: 180, paper: 12 }, k), cover = d.next() * 0.4, x0 = 64 + d.below(100);
      for (let y = 0; y < g.h; y++) for (let x = x0; x < Math.min(g.w - 70, x0 + cover * g.w); x++) g.v[y * g.w + x] = d.below(256);
      const got = readStrip(g); if (got) { had++; expect([...got]).toEqual([...core(r)]); } else lost++;
    }
    expect(had).toBeGreaterThan(15); expect(lost).toBeGreaterThan(15);
  });
  it('are read back from pictures of several sizes, and leave the picture above alone', () => {
    for (const [w, h] of [[1600, 900], [1280, 800], [900, 1600]] as const) for (const design of OFFERED) for (const i of [0, 1]) {
      const p = ground(w, h), q = printed(p, design, places[i]!), got = readPrint(q);
      expect(got?.record, `${design} ${w}x${h}`).toEqual(design === 'qr' ? expect.objectContaining({ scene: places[i]!.scene }) : fromLayers({ core: core(places[i]!) })!.record);
      if (design !== 'qr') expect(same(q.data.subarray(0, p.data.length), p.data)).toBe(true);
    }
    expect(drawable('Ærøé’s')).toBe("AEROE'S");
  });
  it('find nothing in noise and stripes', () => { const d = dice(8), w = 900, h = 600; for (const f of [() => d.below(256), (x: number) => x % 14 < 7 ? 0 : 255, () => 0]) { const g: Grey = { w, h, v: Uint8Array.from({ length: w * h }, (_, i) => f(i % w)) }; expect(readStrip(g)).toBeNull(); expect(readQr(g)).toBeNull(); } expect(() => grey(new Uint8Array(4), 1e6, 1e6)).toThrow(RangeError); });
  it('a picture that goes out keeps its other parts, and is read with its text gone', async () => {
    const p = ground(1280, 800), text = Uint8Array.from('Almagest viewport', c => c.charCodeAt(0)), { chunk } = await import('../../../../src/names/picture/png'), file = await encodePng(p, [chunk('iTXt', text)]), r = places[1]!;
    const plain = (await dress(file, { record: r, hidden: false }))!; expect(same((await decodePng(plain))!.data, p.data)).toBe(true); expect(new TextDecoder('latin1').decode(plain)).toContain('Almagest viewport');
    const out = (await dress(file, { record: r, hidden: true, print: { design: 'edge', name: 'Here', base: BASE } }))!, q = (await decodePng(out))!; expect(q.height).toBeGreaterThan(800); expect(read(q)!.record.scene).toEqual(r.scene); expect(readPrint(q)!.record.scene).toEqual(r.scene);
    const readPng = (bytes: Uint8Array) => readFile(bytes, async () => null);
    expect(await readPng(out)).toEqual({ from: 'text', record: r, missing: [] });
    expect(await readPng(await encodePng(q))).toEqual({ from: 'transparency', record: r, missing: [] });
    expect(await dress(new Uint8Array(100), { record: r, hidden: true })).toBeNull();
  });
});
