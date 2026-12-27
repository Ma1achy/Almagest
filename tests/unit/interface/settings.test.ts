import { selectView } from '../../../src/engine/view-choice';
import { mkdirSync, writeFileSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import * as say from '../../../src/ui/say';
import { png, rig } from './rig';

afterEach(() => say.use([0, 0, 0]));
const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/set-${name}.png`, png(r.dots)); } };
const begun = () => { const r = rig(720, 450); r.m.attach(r.engine); r.m.wake(); r.m.ring = false; return r; };
it('has the tabs and nothing of the engine room', () => {
  const r = begun(); r.m.open('settings'); expect(r.m.tabs()).toEqual(['Controls', 'Video', 'Audio', 'About']); expect(r.m.subs()).toEqual(['Keyboard', 'Gamepad', 'Touch']); shot(r, 'controls');
  for (let i = 0; i < 4; i++) { r.m.tab(0, i); expect(r.m.rows().map(x => x.name).join('|')).not.toMatch(/enchmark|rofiler|Graph|splat|octree/i); }
});
it('offers Bare among the views of the engine menu, and filling the cells as a choice of its own', () => {
  const r = begun();
  let bare = false;
  r.session.setBare = on => { bare = on; };
  Object.defineProperty(r.session.renderer, 'bare', { get: () => bare });
  r.m.open('engine');
  const find = (id: string) => r.m.rows().find(x => x.id === id);
  expect(find('uncapped')).toBeUndefined();
  selectView(r.session, 'bare');
  r.m.touch();
  expect(bare).toBe(true);
  expect(find('shaderDebugMode')?.text).toBe('Bare');
  expect(find('uncapped')).toBeDefined();
  expect(r.session.debug.showOctree).toBe(false);
  find('showOctree')!.run!();
  r.m.touch();
  expect(r.session.debug.showOctree).toBe(true);
  expect(r.session.debug.fillCells).toBeFalsy();
  find('fillCells')!.run!();
  expect(r.session.debug.fillCells).toBe(true);
});

it('writes lengths, heat and numbers as chosen, and keeps the choice', () => {
  const r = begun(); r.m.open('settings', { tab: 1 }); const set = (id: string) => r.m.rows().find(x => x.id === id)!; expect(set('unit-length').text).toBe('km');
  expect([say.length(12742e3), say.heat(288.15), say.value(1234.5)]).toEqual(['12,700 km', '15 °C', '1,235']);
  set('unit-length').step!(1); r.m.touch(); set('unit-heat').step!(1); r.m.touch(); expect([say.length(12742e3), say.length(100), say.heat(288.15), say.speed(5000)]).toEqual(['7,920 miles', '328 ft', '59 °F', '3.11 miles/s']);
  set('unit-numbers').step!(1); r.m.touch(); expect([say.length(12742e3), say.value(1.5)]).toEqual(['7.920 miles', '1,5']); r.m.page!.row = r.m.rows().findIndex(x => x.id === 'unit-heat'); shot(r, 'units');
  expect(JSON.parse(r.kept.get('almagest.settings')!).units).toEqual([1, 1, 1]);
});
it('shows the first five keys until something is pressed, and never again', () => {
  const r = begun(); shot(r, 'first'); const lit = () => { r.draw(); let n = 0; for (let y = 330; y < 430; y++) for (let x = 0; x < 150; x++) if (r.dots.data[y * 720 + x]) n++; return n; }; expect(lit()).toBeGreaterThan(200);
  expect(r.draw().zones.filter(z => /^(line|mode)-/.test(z.id))).toHaveLength(1); r.m.act('look'); r.m.act('look'); expect(r.m.settings.first).toBe(false); expect(lit()).toBeLessThan(20); expect(JSON.parse(r.kept.get('almagest.settings')!).first).toBe(false);
});
it('lists the films by name, each with a strip of the present view', () => {
  // Films have a sheet of their own, for the film camera in use.
  const r = begun(); r.engine.film.useDevice(r.session, r.engine.film.devices(r.session).find(x => x.name === 'Kodak Portra 400')!.device); r.m.act('camera'); r.m.open('films'); const rows = r.m.rows().filter(x => !x.head); expect(rows.length).toBeGreaterThan(5); expect(rows.map(x => x.name)).toContain('Kodak Portra 400'); expect(rows.map(x => x.name).join()).not.toMatch(/estimated|AE-1/); expect(new Set(rows.map(x => x.name)).size).toBe(rows.length); expect(rows[0]!.name).toBe('Automatic'); expect(rows.slice(1).every(x => x.image)).toBe(true); shot(r, 'films');
  const image = { width: 42, height: 15 } as unknown as HTMLCanvasElement; r.m.camera!.list.samples.get = () => image; r.draw(); expect(r.dots.insets.length).toBeGreaterThan(4); expect(r.dots.insets.every(i => i.image === image)).toBe(true);
  r.m.choose(r.m.rows().findIndex(x => x.id.startsWith('film-') && x.id !== 'film-automatic')); r.m.press('set'); expect(r.engine.film.onFilm(r.session)).toBe(true);
});
it('names the camera a film brings along, where its own name does not', () => {
  const r = rig(720, 450, 'barred'); r.m.attach(r.engine); r.m.wake(); const films = r.engine.film.devices(r.session).filter(d => d.group === 'Film').map(d => d.name);
  expect(films).toContain('Kodak Portra 400'); expect(films).toContain('Vision3 500T Remjet with IMAX MSM 15/70'); expect(films).toContain('Polaroid SX-70 colour'); expect(films.filter(n => /with (\S+).*/.test(n) && n.split(' ')[0] === n.split(' with ')[1]!.split(' ')[0])).toEqual([]);
  // Find is for things and places.
  r.m.open('find'); r.m.typed('IMAX'); expect(r.m.rows().some(x => /IMAX MSM/.test(x.name))).toBe(false);
});
