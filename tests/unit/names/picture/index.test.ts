import { valueOf } from '../value';
import { describe, expect, it } from 'vitest';
import { attach, mark, markFile, read, readFile, readText, type Picture } from '../../../../src/names/picture';
import { chance, crc } from '../../../../src/names/picture/bits';
import { decodePng, encodePng } from '../../../../src/names/picture/png';
import { polarDecode, polarEncode } from '../../../../src/names/picture/read/polar';
import { layout } from '../../../../src/names/picture/tile';
import { answer, type Reply } from '../../../../src/names/picture/worker';
import { fromLayers, layersOf, type PlaceRecord } from '../../../../src/names/place/index';

const record: PlaceRecord = { world: 1, scene: { id: 'milky_way', seed: 1719 }, moment: (987654321n << 32n) + 77n, camera: { offset: [1.7346, .002, .0044], turn: [.1, -.7, .3, Math.sqrt(1 - .59)], fov: 40, mode: 'fly' } }, want = fromLayers(valueOf(layersOf(record)))!;
const plain = (width: number, height: number, f: (x: number, y: number) => number): Picture => { const data = new Uint8ClampedArray(width * height * 4); for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) { const v = f(x, y); data[i] = v; data[i + 1] = v * .95; data[i + 2] = v * .85; data[i + 3] = 255; } return { width, height, data }; };
const rough = (() => { const c = chance(7); return plain(900, 620, (x, y) => 90 + 40 * Math.sin(x / 37) * Math.cos(y / 53) + (c() >>> 28)); })();
const cut = (p: Picture, x0: number, y0: number, width: number, height: number, turned = false): Picture => { const data = new Uint8ClampedArray(width * height * 4); for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const s = turned ? ((y0 + x) * p.width + x0 + height - 1 - y) * 4 : ((y0 + y) * p.width + x0 + x) * 4; data.set(p.data.subarray(s, s + 4), (y * width + x) * 4); } return { width, height, data }; };
const opaque = (p: Picture): Picture => ({ ...p, data: p.data.map((v, i) => i % 4 === 3 ? 255 : v) });

describe('the parts', () => {
  it('checks: the 32-bit one gives the published value', () => { expect(crc(new TextEncoder().encode('123456789'), 32, 0xffffffffn)).toBe(0xfc891918n); });
  it('polar code mends noise near the limit of its rate', () => {
    const c = chance(5), g = () => Math.sqrt(-2 * Math.log((c() + 1) / 2 ** 32)) * Math.cos(2 * Math.PI * c() / 2 ** 32), bits = Uint8Array.from({ length: 520 }, () => c() >>> 31), word = polarEncode(bits, 2048); let good = 0;
    for (let t = 0; t < 10; t++) { const s = Math.sqrt(10 ** .25); if (polarDecode(Float32Array.from(word, v => 2 * ((v ? -1 : 1) + s * g()) / s / s), 520, 32, b => b.every((v, i) => v === bits[i]))) good++; } expect(good).toBeGreaterThanOrEqual(8);
  });
  it('the layout is frozen', () => { const L = layout(); expect(crc(new Uint8Array(L.core.buffer), 32, 0n) ^ crc(new Uint8Array(L.pilotK.buffer), 32, 0n)).toBe(1819807957n); });
  it('PNG: colours and transparency come back bit for bit', async () => { const p = cut(rough, 0, 0, 65, 40); for (let i = 3; i < p.data.length; i += 4) p.data[i] = 250 + i % 5; const back = await decodePng(valueOf(await encodePng(p))); expect(back!.data).toEqual(p.data); });
});
describe('a picture', () => {
  const m = valueOf(mark(rough, record));
  it('stays the same to the eye: at most a few levels', () => { let most = 0, sum = 0; m.data.forEach((v, i) => { if (i % 4 === 3) return; const d = Math.abs(v - rough.data[i]!); most = Math.max(most, d); sum += d * d; }); expect(most).toBeLessThan(30); expect(Math.sqrt(sum / (.75 * m.data.length))).toBeLessThan(4); });
  it('tells its place from the transparency: whole, cropped, turned by a quarter', () => { for (const p of [m, cut(m, 101, 57, 400, 300), cut(m, 33, 20, 300, 420, true)]) expect(read(p)).toEqual({ record, missing: ['world'], from: 'transparency' }); });
  it('and from the colours alone', () => { for (const p of [m, cut(m, 101, 57, 500, 400), cut(m, 33, 20, 420, 500, true)]) expect(read(opaque(p))).toMatchObject({ from: 'colours', record: { scene: want.record.scene, camera: { offset: want.record.camera.offset } } }); });
  it('nothing in an unmarked one, and nothing written when the place is left out', () => { expect(read(rough)).toBeNull(); expect(valueOf(mark(rough, null)).data).toEqual(rough.data); });
  it('a really transparent picture keeps its transparency', () => { const p = cut(rough, 0, 0, 300, 300); p.data[3] = 7; const x = valueOf(mark(p, record)); for (let i = 3; i < x.data.length; i += 4) if (x.data[i] !== p.data[i]) throw Error('changed'); });
});
describe('a file', () => {
  it('text first; a second place takes the place of the first; the picture is not touched', async () => {
    const f = valueOf(await markFile(cut(rough, 0, 0, 200, 150), record)), other = { ...record, moment: 5n }, g = valueOf(attach(f, other))!; expect(await readFile(f, async () => null)).toMatchObject({ from: 'text', record: { moment: record.moment } });
    expect(readText(g)!.record.moment).toBe(5n); expect(g.length).toBeLessThan(f.length + 8); expect((await decodePng(g))!.data).toEqual((await decodePng(f))!.data); expect(valueOf(attach(new Uint8Array(100), record))).toBeNull();
  });
  it('odd sizes, empty pictures and broken files give nothing', async () => {
    for (const [w, h] of [[0, 0], [1, 1], [48, 48], [2000, 3]]) expect(read(plain(w!, h!, () => 9))).toBeNull(); expect(read({ width: 1e6, height: 1e6, data: new Uint8ClampedArray(4) })).toBeNull();
    const f = valueOf(await markFile(cut(rough, 0, 0, 200, 200), record)), c = chance(3); for (let i = 0; i < 60; i++) { const x = f.slice(0, 1 + c() % f.length); x[c() % x.length]! ^= 1 + (c() & 127); await decodePng(x); expect(() => readText(x)).not.toThrow(); }
  });
  it('through the worker\'s messages', async () => {
    const got: Reply[] = [], post = (m: Reply) => got.push(m); await answer({ id: 1, do: 'mark', picture: cut(rough, 0, 0, 400, 300), record }, post); const file = (got[0] as { file: ArrayBuffer }).file; await answer({ id: 2, do: 'read', file }, post);
    expect(got.at(-1)).toMatchObject({ id: 2, answer: { from: 'text' } }); await answer({ id: 3, do: 'mark', picture: rough, record: { ...record, scene: { id: 'nowhere', seed: 1 } } }, post); expect(got.at(-1)).toMatchObject({ id: 3, error: 'Not a scene of the engine' });
  });
});
