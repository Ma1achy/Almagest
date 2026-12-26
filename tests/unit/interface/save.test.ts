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
import { readHash } from '../../../src/names/place';
import type { Ask } from '../../../src/names/picture/worker';
import type { Reader } from '../../../src/ui/pictures-page';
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
  const { m, press, draw, out } = gallery(); expect(draw().zones.some(z => z.id === 'line-several')).toBe(false); m.hands.use('touch'); m.touch();
  press('line-several'); press('row-picture-4'); expect([...m.page!.chosen!]).toEqual([1, 4]);
  if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); const r = gallery(); r.m.hands.use('touch'); r.m.touch(); r.press('line-several'); r.press('row-picture-4'); r.draw(); writeFileSync(join(process.env.SHEETS, 'choose.png'), png(r.dots)); }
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
  vi.stubGlobal('navigator', { gpu: {} }); expect(faultWords('Graphics unavailable. No graphics adapter available')).toBe('The browser gives this page no graphics card. Reload the page. If it comes back, restart the browser.');
  vi.stubGlobal('navigator', { gpu: {}, userAgent: 'X AppleWebKit/537.36 Chrome/148.0.0.0 Safari/537.36 Edg/148.0' }); expect(faultWords('Graphics unavailable. No graphics adapter available')).toBe("Edge is resting the graphics card. Reload with Edge's own reload button, or wait two minutes. If it comes back, restart Edge.");
});
it('opens a picture from the album over the scene, leafs, and goes there only when asked', () => {
  const { m, press, engine } = gallery(), shown: (Blob | null)[] = [], was = engine.saved().hash; m.out.show = f => { shown.push(f); };
  m.press('set'); m.syncView(); expect(m.page).toMatchObject({ id: 'picture', slot: '1' }); expect(engine.saved().hash).toBe(was);
  m.press('right'); m.syncView(); expect(m.page!.slot).toBe('2'); m.press('left'); m.press('left'); expect(m.page!.slot).toBe('1');
  m.press('down'); m.syncView(); expect(m.page?.id).toBe('places'); expect(m.page!.row).toBe(0); expect(shown.at(-1)).toBeNull();
  press('row-picture-3'); press('row-picture-3'); expect(m.page).toMatchObject({ id: 'picture', slot: '3' });
  m.press('set'); m.syncView(); expect(m.page).toBeNull(); expect(shown.at(-1)).toBeNull(); expect(m.told?.text).toMatch(/^Back at/);
});
it('keeps a removed picture for Undo when the album cannot take it back', async () => {
  const { m } = gallery(), p = m.pictures[0]!; m.out.keepPicture = () => Promise.reject(new Error('closed')); const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  m.removePicture(p); m.act('undo'); await settled(); expect(m.pictures).toHaveLength(4); expect(m.told).toMatchObject({ text: 'Not brought back', colour: 'amber' });
  m.out.keepPicture = () => Promise.resolve(9); m.act('undo'); await settled(); expect(m.pictures).toHaveLength(5); expect(m.told?.text).toBe('Undone'); quiet.mockRestore();
});
it('goes from the album to the strip and back, and by its lines while choosing', () => {
  const { m } = gallery(); m.pictures = m.pictures.map((p, i) => ({ ...p, name: i === 1 ? 'Ring' : 'Spiral' }));
  expect(m.albumLines()).toEqual([{ label: 'Spiral', at: [0, 2, 3, 4] }, { label: 'Ring', at: [1] }]);
  m.page!.row = 0; m.press('right'); expect(m.page!.row).toBe(2); expect(m.duty().down[0]).toBe('Strip'); m.press('down'); expect(m.page).toMatchObject({ id: 'strip', row: 2 }); m.press('up'); expect(m.page).toMatchObject({ id: 'places', row: 2 });
  // While several are chosen the arrows only walk.
  m.several(); m.page!.row = 3; m.press('down'); expect(m.page!.row).toBe(1); m.press('up'); expect(m.page!.row).toBe(0);
});
it('leaves the place out of a file when asked, also one it cannot read', async () => {
  const { m, out, engine } = gallery(), broken = await embedViewportMetadata(file(1), '{"place":{"when":'), whole = await old(engine.saved()), copied: Blob[] = [];
  m.out.copyPicture = async f => { copied.push(await f); return true; };
  m.press('set'); m.press('up'); expect(m.page?.id).toBe('share'); m.runRow(m.rows()[0]!); expect(m.placeInside).toBe(false);
  for (const f of [whole, broken]) { m.pictures[0] = { ...m.pictures[0]!, file: f }; m.runRow(m.rows()[1]!); await settled(); m.runRow(m.rows()[2]!); await settled(); }
  const plain = await bytes(file(1)); expect([...out.map(x => x.blob), ...copied]).toHaveLength(4);
  for (const b of [...out.map(x => x.blob), ...copied]) expect(await bytes(b)).toEqual(plain);
});
it('puts the place where it was asked for: in the colours of a copy, and as a code under a picture that is saved', async () => {
  const { m, out, engine } = gallery(), asked: Extract<Ask, { do: 'dress' }>[] = [], copied: Blob[] = [], links: string[] = []; let fail = false;
  const reader = (): Reader => { const r: Reader = { onmessage: null, postMessage: q => { asked.push(q as never); setTimeout(() => r.onmessage!({ data: fail ? { id: 1, error: 'No' } : { id: 1, file: new Uint8Array([7]).buffer } }), 1); } }; return r; };
  Object.assign(m.photos!, { make: reader }); m.out.copyPicture = async f => { copied.push(await f); return true; }; m.out.copyView = async h => { links.push(h); return true; };
  m.press('set'); m.press('up'); const row = (id: string) => m.rows().find(r => r.id === id)!, quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  m.runRow(row('save-file')); await settled(); expect(asked).toHaveLength(0); expect(await bytes(out[0]!.blob)).toEqual(await bytes(file(1)));   // the album's own picture, untouched
  m.runRow(row('copy-picture')); await settled(); expect(asked[0]!.how).toMatchObject({ hidden: true }); expect(asked[0]!.how.print).toBeUndefined(); expect(await bytes(copied[0]!)).toEqual([7]);
  expect(row('code').text).toBe('Off'); m.runRow(row('code')); expect(row('code').text).toBe('Hidden'); m.runRow(row('code')); expect(row('code').text).toBe('Dots'); m.runRow(row('save-file')); await settled(); expect(asked[1]!.how).toMatchObject({ hidden: false, print: { design: 'edge', name: 'Spiral' } }); expect(await bytes(out[1]!.blob)).toEqual([7]);
  fail = true; m.runRow(row('save-file')); await settled(); expect(out).toHaveLength(2); expect(m.told?.text).toBe('Not saved'); quiet.mockRestore();
  m.runRow(row('short-link')); await settled(); expect(links[0]!.length).toBeLessThan(200); expect(engine.fromPlace(readHash(links[0]!)!.record).moment).toBe(m.pictures[0]!.moment);
  m.runRow(row('inside')); expect(row('code')).toBeUndefined();
});
it('makes the arrows about the picture just taken, then gives them back', () => {
  const { m, press, draw } = gallery(), p = m.pictures[1]!; m.page = null; m.act('camera'); const plain = m.duty().right[0];
  m.fresh = p; expect([m.duty().right[0], m.duty().up[0], m.duty().down[0], m.duty().set[0]]).toEqual(['Share', 'Open', 'Album', 'Next picture']);
  m.press('right'); expect(m.page).toMatchObject({ id: 'share', slot: '2' }); m.act('back'); expect(m.page).toMatchObject({ id: 'picture', slot: '2' });
  expect(draw().zones.filter(z => z.id.startsWith('mode-'))).toHaveLength(1);
  m.act('back'); expect(m.page).toBeNull(); expect(m.duty().right[0]).toBe(plain);
  m.fresh = p; press('fresh'); expect(m.page).toMatchObject({ id: 'picture', slot: '2' });
});
it('lets the opened picture go however its page is left', () => {
  const ways: [string, (g: ReturnType<typeof gallery>) => void][] = [['Esc', g => { g.m.act('back'); g.m.act('back'); }], ['Go', g => g.m.press('set')], ['another place', g => { g.engine.loadScene('two-suns'); g.m.act('fly'); }], ['rest', g => g.m.rest()],
    ['removed', g => g.m.removePicture(g.m.pictures[0]!)], ['the map', g => g.m.act('map')], ['another page', g => g.m.act('settings')]];
  for (const [name, leave] of ways) {
    const g = gallery(), shown: (Blob | null)[] = []; g.m.out.show = f => { shown.push(f); };
    g.m.press('set'); g.m.syncView(); g.m.syncView(); expect(shown, name).toHaveLength(1); expect(shown[0], name).toBeInstanceOf(Blob);
    leave(g); g.m.syncView(); expect(shown.at(-1), name).toBeNull();
  }
});
