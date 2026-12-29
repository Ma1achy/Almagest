import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { GIF, PENNED, smaller } from '../../../src/ui/drawing-page';
import { readLink } from '../../../src/ui/history';
import { encodeStateToHash } from '../../../src/photometric/export';
import type { Picture } from '../../../src/ui/rows';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/drawing-${name}.png`, png(r.dots)); } };
const begun = () => { const r = rig(); r.m.attach(r.engine); r.run(1); r.m.settings.first = false; r.m.wake(); return r; };
const OWN = ['drawnLines', 'drawnDots', 'drawnSketch', 'drawnPen', 'drawnSlip'], c = (r: ReturnType<typeof rig>, id: string) => r.engine.control(id)!;
it('shows how a drawing is laid only while a drawn look is chosen', () => {
  const r = begun(), ids = () => { r.m.touch(); return r.m.rows().map(x => x.id); }; r.m.open('gear', { tab: r.m.camera!.groups().indexOf('Look') }); expect(ids()).toContain('drawn'); for (const id of OWN) expect(ids()).not.toContain(id);
  c(r, 'drawn').write!('ink'); expect(ids()).toEqual(expect.arrayContaining(OWN)); expect(r.session.obs.drawn).toEqual({ mode: 'ink' });
  expect(OWN.map(id => c(r, id).read!())).toEqual(['scans', 'light', 'none', 1, false]); c(r, 'drawnPen').write!(1.5); expect(r.session.obs.drawn!.pen).toBe(1.5); c(r, 'drawnPen').write!(1);
  c(r, 'drawnSketch').write!('arms'); expect(r.session.obs.drawn!.sketch).toBe('arms'); c(r, 'drawnSketch').write!('none'); expect(r.session.obs.drawn!.sketch).toBeUndefined();
  c(r, 'drawnLines').write!('grown'); expect(ids()).not.toContain('drawnSketch'); c(r, 'drawnDots').write!('first'); c(r, 'drawnSlip').write!(true); expect(r.session.obs.drawn).toMatchObject({ mode: 'ink', lines: 'grown', dots: 'first', slip: true });
  c(r, 'drawn').write!('oil'); for (const id of OWN) expect(ids()).not.toContain(id); c(r, 'drawn').write!('off'); expect(r.session.obs.drawn).toBeUndefined(); r.draw();
});
it('has a line of its own in the camera, with the values beside it', () => {
  const r = begun(); r.m.act('camera'); const ids = () => r.m.camera!.rows().map(x => x.id); expect(ids()).not.toContain('drawn'); c(r, 'drawn').write!('ink'); r.m.touch(); expect(ids().slice(-2)).toEqual(['drawn', 'all']);
  r.m.camRow = ids().indexOf('drawn'); r.m.press('right'); expect(r.m.page).toMatchObject({ id: 'parts', slot: 'drawn', beside: true }); expect(r.m.rows().map(x => x.id)).toEqual(['drawn', ...OWN]); shot(r, 'values');
  r.m.press('down'); r.m.press('right'); expect(r.session.obs.drawn!.lines).toBe('grown'); r.m.press('left'); expect(r.session.obs.drawn!.lines).toBe('scans'); expect(r.m.duty().set[0]).toBe('Done'); r.m.press('set'); expect(r.m.page).toBeNull(); expect(r.m.mode).toBe('camera'); shot(r, 'column');
});
const shared = (r: ReturnType<typeof rig>, more: Partial<Picture> = {}) => { const p: Picture = { ...r.engine.saved(), id: 7, file: new Blob(['x']), ...more }; r.m.pictures = [p]; r.m.open('share', { slot: '7' }); return () => { r.m.touch(); return r.m.rows().filter(x => /^save-(svg|gif)$/.test(x.id)).map(x => x.id); }; };
it('offers the files under Share, by what the picture was taken in', () => {
  const r = begun(); expect(shared(r)()).toEqual([]);
  for (const mode of ['ink', 'chalk', 'observer', 'white-ink', 'oil']) { c(r, 'drawn').write!(mode); expect(shared(r)(), mode).toEqual(PENNED.includes(mode) ? ['save-svg', 'save-gif'] : ['save-gif']); }
  c(r, 'drawn').write!('ink'); const list = shared(r); shot(r, 'share'); c(r, 'drawn').write!('off'); expect(list()).toEqual(['save-svg', 'save-gif']); expect(shared(r, { system: 'two-suns' })()).toEqual([]);
});
it('films one turn at the picture\'s own view, gives the present one back, and stops when asked', async () => {
  const r = begun(), { width: w, height: h } = r.session.camera, seen: number[] = [], modes: unknown[] = [], out: string[] = []; c(r, 'drawn').write!('chalk'); const from = r.session.camera.azDeg; shared(r);
  c(r, 'drawn').write!('off'); r.session.camera.azDeg = from + 50; const there = r.session.camera.azDeg;
  Object.assign(r.session.renderer, { drawing: { inkPixels: async () => new Uint8ClampedArray(4 * w * h) } }); const gif = () => { r.m.touch(); return r.m.rows().find(x => x.id === 'save-gif')!; };
  r.engine.take = async () => { seen.push(r.session.camera.azDeg - from); modes.push(r.session.obs.drawn?.mode); if (seen.length === 3) gif().run!(); return {} as never; }; r.m.out.download = (_, n) => { out.push(n); };
  gif().run!(); for (let i = 0; i < 200 && r.m.told?.text !== 'Stopped'; i++) await new Promise(ok => setTimeout(ok, 5)); await new Promise(ok => setTimeout(ok, 5));
  expect(r.m.told?.text).toBe('Stopped'); expect(out).toEqual([]); expect(seen[1]! - seen[0]!).toBeCloseTo(360 / GIF.frames); expect(modes[0]).toBe('chalk'); expect(r.session.obs.drawn).toBeUndefined(); expect(r.session.camera.azDeg).toBeCloseTo(there, 3); expect(r.m.page?.id).toBe('share'); expect(gif().does).toBe('Save');
});
it('films a merger as it runs, and gives its moment back', async () => {
  const r = rig(720, 450, 'merger'); r.m.attach(r.engine); r.run(1); r.m.wake(); const { width: w, height: h } = r.session.camera, p = r.session.params, seen: number[] = [], az = r.session.camera.azDeg; expect(p.mergerActive).toBe(true); c(r, 'drawn').write!('ink'); const time = p.mTime; shared(r); r.m.touch(); const gif = () => r.m.rows().find(x => x.id === 'save-gif')!; expect(gif().name).toBe('Save merger');
  Object.assign(r.session.renderer, { drawing: { inkPixels: async () => new Uint8ClampedArray(4 * w * h) } }); r.engine.take = async () => { seen.push(p.mTime!); expect(r.session.camera.azDeg).toBe(az); if (seen.length === 3) { r.m.touch(); gif().run!(); } return {} as never; };
  gif().run!(); for (let i = 0; i < 200 && r.m.told?.text !== 'Stopped'; i++) await new Promise(ok => setTimeout(ok, 5)); await new Promise(ok => setTimeout(ok, 5)); expect(seen[0]).toBe(0); expect(seen[2]!).toBeGreaterThan(seen[1]!); expect(p.mTime).toBe(time);
});
it('keeps a drawn look in a link, a kept place and undo, and takes none that does not exist', () => {
  const r = begun(), e = r.engine, look = { mode: 'ink', lines: 'grown', dots: 'first', slip: true } as const; r.session.obs.drawn = { ...look }; const v = e.saved(); expect(readLink(v.hash)!.obs.drawn).toEqual(look);
  c(r, 'drawn').write!('off'); expect(e.restore(v)).toBe(true); expect(r.session.obs.drawn).toEqual(look); r.history.edit(() => c(r, 'drawn').write!('off')); r.history.undo(); expect(r.session.obs.drawn).toEqual(look);
  const s = readLink(v.hash)!, link = (drawn: unknown) => readLink(encodeStateToHash({ ...s, obs: { ...s.obs, drawn } } as never))!.obs.drawn; expect(link({ mode: 'chalk', other: 1 })).toEqual({ mode: 'chalk' }); for (const bad of [{ mode: 'constructor' }, { mode: 'fresco' }, 'ink', null, 4]) expect(link(bad), JSON.stringify(bad)).toBeUndefined();
});
it('makes a page smaller by its mean', () => { const p = Uint8ClampedArray.from({ length: 4 * 4 * 2 }, (_, i) => i % 8 < 4 ? 100 : 200); expect([...smaller(p, 4, 2, 2, 1)]).toEqual(Array(8).fill(150)); });
