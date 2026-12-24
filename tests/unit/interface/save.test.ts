import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { faultWords } from '../../../src/app/interface';
import { travels } from '../../../src/ui/capture';
import type { SavedView } from '../../../src/ui/engine';
import { zip } from '../../../src/ui/zip';
import { Dots } from '../../../src/ui/screen';
import { readPlace } from '../../../src/ui/album';
import { clean } from '../../../src/ui/clean';
import { embedViewportMetadata } from '../../../src/photometric/export';
import { png, rig } from './rig';

const dots = (n: number) => { const d = new Dots(20 + n, 12); d.text('A', 2, 2); return png(d); };
/** A picture without a place in it. */
const file = (n: number) => new Blob([new Uint8Array(dots(n))], { type: 'image/png' });
/** The data of every chunk, by its kind, and whether each checksum is right. */
function chunks(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.length), out: { kind: string; data: string; right: boolean }[] = [];
  for (let i = 8; i < b.length;) { const n = v.getUint32(i); out.push({ kind: String.fromCharCode(...b.subarray(i + 4, i + 8)), data: Buffer.from(b.subarray(i + 8, i + 8 + n)).toString('latin1'), right: crc32(b.subarray(i + 4, i + 8 + n)) === v.getUint32(i + 8 + n) }); i += 12 + n; }
  return out;
}
function gallery(w = 720, h = 450) {
  const r = rig(w, h), out: { blob: Blob; name: string }[] = [];
  r.m.attach(r.engine);
  r.m.out.download = (blob, name) => { out.push({ blob, name }); };
  const view = r.engine.saved();
  r.m.pictures = [1, 2, 3, 4, 5].map(id => ({ ...view, id, name: 'Spiral', when: 1.7e12 + id * 1e7, file: file(id) }));
  r.m.wake(); r.m.act('places');
  return { ...r, out };
}
const bytes = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())];
const settled = () => new Promise(done => setTimeout(done, 20));
afterEach(() => vi.unstubAllGlobals());

it('saves the lit picture as it was kept', async () => {
  const { m, out, hold } = gallery();
  m.press('right'); hold('Shift&KeyS'); await settled();
  expect(out.map(x => x.name)).toEqual(['almagest-spiral-2.png']);
  expect(await bytes(out[0]!.blob)).toEqual(await bytes(file(2)));
  expect(m.told?.text).toBe('Saved'); expect(m.pictures).toHaveLength(5);
});
it('takes no new picture when Save is asked for on the row of tabs', async () => {
  const { m, out } = gallery(); m.press('up'); m.act('save'); await settled();
  expect(out).toEqual([]); expect(m.pictures).toHaveLength(5);
});
for (const [hand, several, accept, save] of [['keys', 'Shift&KeyP', 'Enter', 'Shift&KeyS'], ['a gamepad', 'pad:3', 'pad:0', 'pad:4&pad:5']] as const) it(`chooses several with ${hand} and saves one archive`, async () => {
  const { m, out, hold } = gallery();
  hold(several); expect([...m.page!.chosen!]).toEqual([1]);
  m.press('right'); m.press('right'); hold(accept); expect([...m.page!.chosen!]).toEqual([1, 3]);
  hold(save); await settled();
  expect(out.map(x => x.name)).toEqual(['almagest-pictures-2.zip']); expect(m.page!.chosen).toBeUndefined(); expect(m.page!.id).toBe('places');
});
it('chooses by finger, all, none, and Back leaves the choosing first', async () => {
  const { m, press, draw, out } = gallery();
  press('line-several'); press('row-picture-4'); expect([...m.page!.chosen!]).toEqual([1, 4]);
  if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); const r = gallery(); r.press('line-several'); r.press('row-picture-4'); r.draw(); writeFileSync(join(process.env.SHEETS, 'choose.png'), png(r.dots)); }
  press('row-picture-4'); expect([...m.page!.chosen!]).toEqual([1]);
  press('line-several'); expect(m.page!.chosen!.size).toBe(5); press('line-several'); expect(m.page!.chosen!.size).toBe(0);
  m.act('save'); await settled(); expect(out).toEqual([]); expect(m.told?.text).toBe('None chosen');
  m.act('back'); expect(m.page?.id).toBe('places'); expect(m.page!.chosen).toBeUndefined();
  m.act('back'); expect(m.page).toBeNull(); draw();
});
it('writes an archive that another program unpacks to the same files', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'almagest-zip-')), path = join(dir, 'a.zip');
  writeFileSync(path, Buffer.from(await (await zip([1, 2].map(n => ({ name: `ä-${n}.png`, file: file(n) })))).arrayBuffer()));
  execFileSync('python3', ['-I', '-c', 'import sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\n[open(sys.argv[2]+"/"+str(i),"wb").write(z.read(n)) for i,n in enumerate(z.namelist())]\nassert z.namelist()==["\\u00e4-1.png","\\u00e4-2.png"]', path, dir]);
  for (const n of [1, 2]) expect([...readFileSync(join(dir, String(n - 1)))]).toEqual(await bytes(file(n)));
});
it('lets no name and no date of this device travel in a file', () => {
  const { engine } = gallery(), v = engine.saved(), out = travels(v), { name, when, ...rest } = v;
  expect(name).toBeTruthy(); expect(when).toBeGreaterThan(0); expect(out).toEqual(rest); expect(Object.keys(out)).not.toContain('name'); expect(JSON.stringify(out)).not.toContain(String(when));
});
/** As versions before 24 December wrote it, and with a date in more places than they did. */
const old = async (view: SavedView) => embedViewportMetadata(file(1), JSON.stringify({ version: 1, viewport: { width: 21, height: 12 }, capturedAt: '2026-12-24T19:00:00.000Z', selectedPresetId: 'spiral', source: { mode: 'production' }, place: view, render: { cpuSubmitMs: 3, createdAt: view.when } }));
it('takes name and date out of a picture kept earlier, and nothing else', async () => {
  const { engine, m, out } = gallery(), when = Date.UTC(2026, 11, 24, 19), v = { ...engine.saved(), name: 'My däy at 2026', when }, was = await old(v), before = await bytes(was);
  m.pictures[0] = { ...m.pictures[0]!, ...v, file: was }; m.act('save'); await settled();
  const now = out[0]!.blob, b = new Uint8Array(await now.arrayBuffer()), text = Buffer.from(b).toString('utf8'), a = chunks(new Uint8Array(before)), c = chunks(b);
  expect(m.told?.text).toBe('Saved');
  expect(text).not.toContain('2026'); expect(text).not.toContain(String(when)); expect(text).not.toContain('My d');
  expect(c.every(x => x.right)).toBe(true); expect(c.map(x => x.kind)).toEqual(a.map(x => x.kind));
  expect(c.filter(x => x.kind !== 'iTXt')).toEqual(a.filter(x => x.kind !== 'iTXt'));
  const p = (await readPlace(now))!; expect({ ...p, name: 0, when: 0 }).toEqual({ ...JSON.parse(JSON.stringify(v)), name: 0, when: 0 });
  // What lies in the album is as it was.
  expect(await bytes(m.pictures[0]!.file!)).toEqual(before); expect(m.pictures[0]!.when).toBe(when);
});
it('cleans every picture of a ZIP', async () => {
  const { engine, m, out } = gallery(), when = Date.UTC(2026, 11, 24, 19), was = await old({ ...engine.saved(), name: 'My day', when });
  for (const i of [0, 1]) m.pictures[i] = { ...m.pictures[i]!, file: was }; m.act('several'); m.press('right'); m.press('set'); m.act('save'); await settled();
  const text = Buffer.from(await out[0]!.blob.arrayBuffer()).toString('utf8'); expect(out[0]!.name).toBe('almagest-pictures-2.zip'); expect(text).not.toContain('2026'); expect(text).not.toContain(String(when)); expect(text).not.toContain('My day');
});
it('hands out a file it cannot read as it is, and says so', async () => {
  const good = new Uint8Array(await (await embedViewportMetadata(file(1), '{"place":{"when":')).arrayBuffer());
  for (const x of [good, good.slice(0, -5), new Uint8Array([1, 2, 3])]) {
    const { m, out } = gallery(), f = new Blob([x]); m.pictures[0] = { ...m.pictures[0]!, file: f }; m.act('save'); await settled();
    expect(await bytes(out[0]!.blob)).toEqual([...x]); expect(m.told).toMatchObject({ text: 'Saved. It may hold a date', colour: 'amber' });
  }
  const one = file(2); expect(await clean(one)).toEqual({ file: one, sure: true });
});
it('opens a place that has no name, and one of before that has', () => {
  for (const change of [travels, (v: SavedView) => v]) {
    const { m, engine } = gallery(); engine.surprise(); const made = engine.name(), v = change(engine.saved()) as SavedView, later = gallery();
    later.m.openPicture(v); expect(later.engine.name()).toBe(made); expect(later.m.told?.text).toBe('Back at ' + made); m.touch();
  }
});
it('names the file of a picture that no album could keep without its date', async () => {
  const { m, out } = gallery(); m.pictures[0] = { ...m.pictures[0]!, id: -3 }; m.act('save'); await settled(); expect(out[0]!.name).toBe('almagest-spiral-3.png');
});
it('tells a browser that lost the graphics card from one that never had WebGPU', () => {
  vi.stubGlobal('navigator', {}); expect(faultWords('Graphics unavailable. No graphics adapter available')).toMatch(/has no WebGPU/);
  vi.stubGlobal('navigator', { gpu: {} }); expect(faultWords('Graphics unavailable. No graphics adapter available')).toMatch(/given up the graphics card.*open it again/);
});
