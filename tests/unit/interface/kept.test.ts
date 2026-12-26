// Where nothing can be drawn, pictures that come with the page stand in, and the visitor's own after them.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Digicam, type Outside } from '../../../src/ui/digicam';
import { keptPictures } from '../../../src/ui/kept';
import { paint } from '../../../src/ui/paint';
import type { Picture } from '../../../src/ui/rows';
import { Dots } from '../../../src/ui/screen';
import { png, rig } from './rig';

const NOTHING = { sound() {}, copy: async () => true, download() {}, openFile() {} } as unknown as Outside;
const wait = () => new Promise(r => setTimeout(r, 5)), get = async (url: string) => existsSync('public' + url) ? new Response(new Uint8Array(readFileSync('public' + url))) : new Response(null, { status: 404 });
it('shows them one after another, says what is missing, and gives way to the engine', async () => {
  const shown: (Blob | null)[] = [], m = new Digicam({ ...NOTHING, show: f => { shown.push(f); }, report: async () => true }); m.fault = { text: 'This browser has no WebGPU. Safari 26, Chrome or Edge can show this.', short: 'WebGPU unavailable', bare: true, retry() {} };
  const own = new Blob([new Uint8Array(3)]); m.pictures = [{ id: 1, name: 'My moon', file: own } as Picture];
  await keptPictures(m, get, '/'); expect(m.stills).toMatchObject({ name: 'Milky Way, from inside', at: 0, of: 4 }); expect(shown[0]!.size).toBeGreaterThan(10_000);
  for (const [w, h] of [[720, 450], [360, 640]] as const) { const d = new Dots(w, h), laid = paint(d, m); expect(laid.zones.map(z => z.id)).toEqual(['line-right', 'copy-link', 'retry', 'next-still']); expect(laid.said).toContain('no WebGPU'); if (process.env.SHEETS) writeFileSync(`${process.env.SHEETS}/kept-${w}.png`, png(d, [30, 34, 44], 2)); }
  m.awake = true; for (const name of ['Milky Way, from its edge', 'Two galaxies meeting', 'My moon', 'Milky Way, from inside']) { m.press('right'); await wait(); expect(m.stills!.name).toBe(name); }
  m.press('left'); await wait(); expect(shown.at(-1)).toBe(own);
  // The engine came while one was on its way.
  const n = shown.length; m.press('left'); m.fault = null; await wait(); expect(shown.length).toBe(n);
});
it('leaves the words alone where a picture does not come', async () => { const m = new Digicam(NOTHING); m.fault = { text: 'x' }; await keptPictures(m, async () => new Response(null, { status: 404 }), '/'); expect(m.stills).toBeNull(); });
it('offers a lower quality, the report and another try when the graphics are lost', () => {
  const r = rig(720, 450); r.m.attach(r.engine); r.run(1); r.m.wake(); let tried = 0; const tier = () => r.engine.control('qualityTier')!.read!(); r.engine.control('qualityTier')!.write!('desktop_96k'); r.m.out.report = async () => true;
  r.m.fault = { text: 'The graphics card stopped. It can be started again.', retry: () => { tried++; }, label: 'Try again' }; r.m.touch(); const laid = paint(r.dots, r.m); if (process.env.SHEETS) writeFileSync(`${process.env.SHEETS}/lost.png`, png(r.dots)); expect(laid.zones.filter(z => /^line-|retry|copy/.test(z.id)).map(z => [z.id, z.label])).toEqual([['line-right', 'Lower quality'], ['copy-report', 'Copy report'], ['retry', 'Retry']]);
  r.m.press('right'); expect([tier(), tried]).toEqual(['laptop_32k', 1]); expect(r.m.duty().right[1]).toBeNull(); r.m.press('set'); expect(tried).toBe(2);
});
