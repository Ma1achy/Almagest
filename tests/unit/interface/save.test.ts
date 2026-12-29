import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { faultWords } from '../../../src/app/interface';
import { travels } from '../../../src/ui/capture';
import type { SavedView } from '../../../src/ui/engine';
import { zip } from '../../../src/ui/zip';
import { png, rig } from './rig';

const file = (n: number) => new Blob([Uint8Array.from({ length: 300 + n }, (_, i) => (i * 7 + n) & 255)], { type: 'image/png' });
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
