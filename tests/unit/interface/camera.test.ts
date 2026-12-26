import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/camera-${name}.png`, png(r.dots)); } };
function begun(film: boolean, w = 720, h = 450) { const r = rig(w, h); r.m.attach(r.engine); r.m.settings.first = false; if (film) r.engine.film.useFilm(r.session, 'portra'); r.m.wake(); r.m.act('camera'); return r; }
const ids = (r: ReturnType<typeof rig>) => r.m.camera!.rows().map(x => x.id);
it('has the parts of a film camera in its column, and those of a telescope', () => {
  const r = begun(true); expect(ids(r).slice(0, 3)).toEqual(['device', 'slot-lens', 'slot-stock']); expect(ids(r).at(-1)).toBe('all'); expect(ids(r)).toHaveLength(5); expect(r.draw().zones.some(z => z.id === 'quick-all')).toBe(false); r.m.press('up'); expect(r.draw().zones.some(z => z.id === 'quick-all')).toBe(true); expect(r.m.duty().set[0]).toBe('Open'); r.m.press('down'); expect(r.m.duty().set[0]).toBe('Take'); expect(r.m.duty().right[0]).toBe('Change'); shot(r, 'film');
  const hubble = r.engine.film.devices(r.session).find(d => d.name === 'Hubble ACS')!; r.engine.film.useDevice(r.session, hubble.device); r.m.camRow = 0;
  expect(ids(r).slice(0, 2)).toEqual(['device', 'filters']); expect(r.m.camera!.rows()[1]!.text).toMatch(/F\d{3}W/i); shot(r, 'telescope');
});
it('opens a choice beside the column, takes it with the middle and is back at the camera', () => {
  const r = begun(true); r.m.press('down'); r.m.press('down'); expect(r.m.camera!.now!.id).toBe('slot-stock'); r.m.press('right'); expect(r.m.page).toMatchObject({ id: 'parts', slot: 'stock', beside: true }); shot(r, 'films');
  const z = r.draw().zones, column = z.filter(x => x.id.startsWith('quick-')), list = z.filter(x => x.id.startsWith('row-')); expect(column).toHaveLength(4); expect(list.length).toBeGreaterThan(3);
  expect(Math.min(...list.map(x => x.x))).toBeGreaterThan(Math.max(...column.map(x => x.x + x.w)) - 1);
  expect(r.m.duty().set[0]).toBe('Done'); expect(r.m.duty().down[0]).toBe('Choose'); r.m.press('down'); const name = r.m.rows()[r.m.page!.row]!.name; r.m.press('set'); expect(r.m.page).toBeNull(); expect(r.m.mode).toBe('camera'); expect(r.m.camera!.rows()[2]!.text).toBe(name);
});
it('walks the kinds of camera with left and right, leaves with Back, and another line of the column shuts it', () => {
  const r = begun(false); r.m.camRow = 0; r.m.press('right'); expect(r.m.page!.id).toBe('devices'); r.draw(); r.m.tab(0, 0); r.m.press('right'); expect(r.m.tabs()[r.m.page!.tab]).toBe('Telescopes'); shot(r, 'telescopes');
  const bands = (name: string) => r.m.rows().find(x => x.name === name)!.bands; expect(bands('Hubble ACS')).toBe(3); expect(r.m.rows().every(x => x.bands! >= 1 && x.bands! <= 3)).toBe(true); expect(r.draw().zones.some(z => z.id === 'gauge')).toBe(true);
  r.m.esc(); expect(r.m.page).toBeNull(); expect(r.m.mode).toBe('camera'); r.m.press('right'); r.draw().zones.find(z => z.id === 'quick-program')!.act(); expect(r.m.page).toBeNull(); expect(r.m.camera!.now!.id).toBe('program');
});
it('leads back to each scene\'s own film, first in the list of films', () => {
  const r = begun(true), S = r.session, film = r.engine.film; film.useDevice(S, film.devices(S).find(d => d.group === 'Film' && !d.inUse)!.device); expect(S.obs.lookChosen).toBe(true); r.m.open('devices', { tab: 2 }); const first = () => r.m.rows()[0]!; expect(first()).toMatchObject({ name: 'Automatic', lit: false });
  first().run!(); expect(S.obs.lookChosen).toBeUndefined(); expect(film.onFilm(S)).toBe(false); expect(S.obs.look).toBe('gallery'); expect(first().lit).toBe(true); shot(r, 'automatic'); r.history.undo(); expect(S.obs.lookChosen).toBe(true); expect(film.onFilm(S)).toBe(true);
  r.m.closePage(); r.m.turn('camera'); r.m.camRow = 2; r.m.press('right'); expect(r.m.rows()[0]!.name).toBe('Automatic'); expect(r.m.rows()[r.m.page!.row]!.lit).toBe(true);
});
it('has all a film camera is set to on one page, with wear as one value', () => {
  const r = begun(true); r.m.open('gear'); const ids = () => r.m.rows().map(x => x.id), wear = () => r.m.rows().find(x => x.id === 'wear')!; expect(ids()).toEqual(expect.arrayContaining(['device', 'slot-lens', 'slot-stock', 'filmLeak', 'wear'])); expect(ids().indexOf('wear')).toBe(ids().indexOf('filmLeak') + 1);
  const steps = r.history.steps; wear().step!(1); expect(wear().text).toBe('5 %'); expect([r.session.obs.filmDust, r.session.obs.filmHair, r.session.obs.filmScratches]).toEqual([.05, .05, .05]); expect(r.history.steps).toBe(steps + 1); wear().set!(.2); expect(wear().text).toBe('20 %'); shot(r, 'page');
  r.engine.film.useDevice(r.session, r.engine.film.devices(r.session).find(d => d.name === 'Hubble ACS')!.device); r.m.touch(); expect(ids()).not.toContain('wear');
});
it('gives the choice a page of its own on a phone', () => {
  const r = begun(true, 234, 506); r.m.camRow = 2; r.m.press('right'); const z = r.draw().zones; expect(z.some(x => x.id.startsWith('quick-'))).toBe(false); expect(z.some(x => x.id.startsWith('row-'))).toBe(true); shot(r, 'phone'); r.m.press('set'); expect(r.m.page).toBeNull();
});
