import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { asPreset, type ValueId } from '../../../src/ui/camera-values';
import { readLink } from '../../../src/ui/history';
import { OF_CAMERA, OwnCameras } from '../../../src/ui/own-cameras';
import { compile, graph } from '../../../src/engine/camera/graph/observe';
import { ALL_SCENARIOS } from '../../../src/makers/galaxy/presets';
import { fakeSession, png, rig } from './rig';

type R = ReturnType<typeof rig>;
/** SHEETS=<folder>: the dots as a picture, and beside it where which sample stands (the browser puts those in). */
const shot = (r: R, name: string) => { if (process.env.SHEETS) r.m.camera!.list.samples.get = (id, size) => ({ id, size }) as unknown as CanvasImageSource; const z = r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/camera-${name}.png`, png(r.dots)); if (r.dots.insets.length) writeFileSync(`${process.env.SHEETS}/camera-${name}.json`, JSON.stringify(r.dots.insets)); } return z; };
function use(r: R, name: string) { const d = r.engine.film.devices(r.session).find(x => x.name === name); if (!d) throw Error('No ' + name); r.engine.film.useDevice(r.session, d.device); r.m.touch(); }
function begun(device = '', w = 720, h = 450, id = 'spiral') { const r = rig(w, h, id); r.m.attach(r.engine); r.m.settings.first = false; if (device) use(r, device); r.m.wake(); r.m.act('camera'); r.m.ring = false; return r; }
const FILM = 'Kodak Portra 400', ids = (r: R) => r.m.camera!.lines().map(x => x.id), light = (r: R, id: string) => { r.m.camRow = ids(r).indexOf(id); if (r.m.camRow < 0) throw Error('No ' + id); r.m.touch(); }, value = (r: R, id: ValueId) => r.m.camera!.values.get(id)!;
const zone = (r: R, id: string) => { const z = r.draw().zones.find(x => x.id === id); if (!z) throw Error(`No ${id} among ${r.draw().zones.map(x => x.id).join(' ')}`); return z; };
/** The share of the zone at which the band has this share. */
const over = (r: R, id: string, share: number) => { const w = zone(r, id).w; return (share * (w - 13) + 6) / w; };

it('shows what a photographer turns, one value in the hand', () => {
  const r = begun(FILM); expect(ids(r)).toEqual(['device', 'focal', 'aperture', 'time', 'slot-stock', 'exposure', 'all']); expect(r.m.camera!.now!.id).toBe('focal'); shot(r, 'rest');
  light(r, 'aperture'); expect(zone(r, 'strip-aperture').slide).toBeTruthy(); expect(r.m.duty().set[0]).toBe('Take'); shot(r, 'aperture');
  use(r, 'Hubble ACS'); expect(ids(r)).toEqual(expect.arrayContaining(['device', 'filters', 'time', 'zoom'])); expect(r.m.camera!.lines().find(x => x.id === 'filters')!.text).toMatch(/F\d{3}W/); light(r, 'time'); shot(r, 'telescope');
  use(r, 'Ideal space camera'); expect(ids(r)).toEqual(expect.arrayContaining(['focal', 'aperture', 'time', 'iso'])); light(r, 'focal'); shot(r, 'ideal'); use(r, 'IMAX digital (Alexa 65)'); light(r, 'iso'); shot(r, 'alexa');
});
it('turns from stop to stop, and what is turned is the visitor\'s own', () => {
  const r = begun(FILM), o = r.session.obs; light(r, 'aperture'); expect(value(r, 'aperture').auto).toBe(true);
  r.m.camera!.metered({ f: 5.6, seconds: 1 / 125 }); r.m.press('right'); expect(value(r, 'aperture').auto).toBe(false); expect(r.engine.film.programs(r.session).now).toBe('Av'); expect(o.filmAperture).toBeCloseTo(5.6, 1);
  r.m.press('right'); expect(o.filmAperture).toBeCloseTo(8, 1); r.m.press('left'); r.m.press('left'); expect(o.filmAperture).toBeCloseTo(4, 1); expect(value(r, 'time').auto).toBe(true);
  light(r, 'time'); r.m.press('right'); expect(r.engine.film.programs(r.session).now).toBe('M'); expect(o.filmSeconds).toBeCloseTo(1 / 125, 4); r.m.press('right'); expect(o.filmSeconds).toBeCloseTo(1 / 60, 4); expect(value(r, 'time').text).toBe('1/60');
  // Past the first stop the camera takes over again.
  for (let i = 0; i < 6; i++) r.m.press('left'); expect(value(r, 'time').auto).toBe(true); expect(r.engine.film.programs(r.session).now).toBe('Av');
});
it('keeps to what the camera can do', () => {
  const r = begun(FILM), a = value(r, 'aperture'); a.set(0); expect(r.session.obs.filmAperture).toBe(1.8); value(r, 'aperture').set(1); expect(r.session.obs.filmAperture).toBe(16); value(r, 'time').set(0); expect(r.session.obs.filmSeconds).toBe(.001);
  use(r, 'Polaroid SX-70 colour'); expect(value(r, 'aperture').auto).toBeUndefined(); value(r, 'aperture').step(1); expect(value(r, 'aperture').text).toBe('F8');
  // A lens of fixed length offers the others that fit.
  // Over a galaxy a film camera is first given the length that frames it; turning to the shortest lens takes the lens itself.
  use(r, FILM); expect(r.session.camera.filmFocalMm).toBeGreaterThan(1000); value(r, 'focal').set(0); expect(value(r, 'focal').text).toBe('50 mm'); value(r, 'focal').step(1); expect(value(r, 'focal').text).toBe('1000 mm'); value(r, 'focal').step(-1); expect(value(r, 'focal').text).toBe('50 mm');
});
it('claims only its own dials: a field of another page is left to that page', () => {
  const r = begun(FILM); expect(r.m.camera!.values.get('A1.day' as ValueId)).toBeNull(); r.m.typing = { id: 'value-A1.day', text: '3' }; expect(r.m.camera!.enter()).toBe(false); expect(r.m.typing).not.toBeNull();
});
it('leaves the picture free while a slider is held, and comes back', () => {
  const r = begun(FILM); light(r, 'aperture'); r.m.camera!.metered({ f: 5.6, seconds: 1 / 125 }); const z = zone(r, 'strip-aperture'); z.slide!(over(r, 'strip-aperture', .5), .5, false); r.m.camera!.metered({ f: 5.6, seconds: 1 / 500 });
  const held = shot(r, 'held').zones.map(x => x.id); expect(held).toContain('strip-aperture'); expect(held.some(x => /^(quick|mode|pad|line)-/.test(x))).toBe(false);
  zone(r, 'strip-aperture').done!(); r.run(2); expect(r.draw().zones.some(x => x.id === 'quick-aperture')).toBe(true); expect(r.draw().zones.some(x => x.id === 'pad-set')).toBe(true);
});
it('follows the hand, settles on a stop, and is one step of undo', () => {
  const r = begun(FILM), S = r.session, steps = r.history.steps; light(r, 'time'); value(r, 'time'); const at = (s: number, again: boolean) => zone(r, 'strip-time').slide!(over(r, 'strip-time', s), .5, again), stop = value(r, 'time').stops.find(x => x.name === '1/30')!;
  at(.6, false); r.run(.5); for (let s = .6; s > stop.at + .012; s -= .02) at(s, true); at(stop.at + .012, true); zone(r, 'strip-time').done!(); r.run(1); expect(S.obs.filmSeconds).toBeCloseTo(1 / 30, 4); expect(r.history.steps).toBe(steps + 1);
  expect(r.sounds).toContain('gauge'); r.history.undo(); expect(S.obs.filmAutomatic).toBe(true);
});
it('goes back to the preset with two presses, and says where the preset has it', () => {
  const r = begun(FILM); light(r, 'exposure'); value(r, 'exposure').set(5 / 6); expect(value(r, 'exposure').text).toBe('+2.0'); expect(r.session.obs.filmIndex).toBe(100); expect(value(r, 'exposure').was).toBeCloseTo(.5); expect(r.m.camera!.lines()[0]!.tail).toBe('Changed'); shot(r, 'changed');
  const x = over(r, 'strip-exposure', .3), go = () => zone(r, 'strip-exposure').slide!(x, .5, false); go(); zone(r, 'strip-exposure').done!(); r.clock.now += 100; go(); r.run(1); expect(value(r, 'exposure').text).toBe('0.0'); expect(r.session.obs.filmIndex).toBeUndefined(); expect(r.m.camera!.lines()[0]!.tail).toBeUndefined();
});
it('takes a typed value', () => {
  const r = begun(FILM); light(r, 'time'); for (const [text, s] of [['1/60', 1 / 60], ['4 s', 4], ['2 min', 120], ['1 h', 3600]] as const) { zone(r, 'value-time').act(); expect(zone(r, 'type-value-time').field).toBeTruthy(); r.m.typed(text); r.m.act('accept'); expect(r.m.typing).toBeNull(); expect(r.session.obs.filmSeconds).toBeCloseTo(s, 4); }
  zone(r, 'value-time').act(); r.m.typed('abc'); r.m.act('accept'); expect(r.m.typing).not.toBeNull(); shot(r, 'typed'); r.m.esc(); expect(r.m.typing).toBeNull(); expect(r.m.mode).toBe('camera');
});
it('has a menu of cells, walked by the arrows, and a value in it turned', () => {
  const r = begun(FILM); light(r, 'all'); r.m.press('set'); expect(r.m.page!.id).toBe('quick'); shot(r, 'menu'); const cells = r.m.camera!.cells().map(x => x.id); expect(cells).toEqual(expect.arrayContaining(['device', 'slot-lens', 'slot-stock', 'program', 'focal', 'aperture', 'time', 'exposure', 'meteringMode']));
  for (let i = 0; i < cells.indexOf('exposure'); i++) r.m.press('right'); expect(r.m.duty().set[0]).toBe('Turn'); r.m.press('set'); r.m.press('right'); expect(value(r, 'exposure').text).toBe('+1.0'); r.m.press('set'); expect(r.m.duty().set[0]).toBe('Turn');
  const n = () => r.m.camera!.cells().length; for (let i = 0; i < 5 && r.m.page!.row < n(); i++) r.m.press('down'); expect(r.m.page!.row).toBeGreaterThanOrEqual(n()); r.m.press('set'); expect(r.m.page!.id).toBe('gear'); shot(r, 'group'); r.m.esc(); expect(r.m.page!.id).toBe('quick'); r.m.esc(); expect(r.m.page).toBeNull(); expect(r.m.mode).toBe('camera');
});
it('has every control of the camera on its pages, and none on two of them but the shown ones', () => {
  const lost = new Set<string>(), seen = new Set<string>();
  for (const [scene, name] of [['spiral', FILM], ['spiral', 'Polaroid SX-70 colour'], ['spiral', 'Hubble ACS'], ['spiral', 'Ideal space camera'], ['spiral', 'IMAX digital (Alexa 65)'], ['spiral', 'Hubble press'], ['spiral', 'Custom channels'], ['spiral', 'Custom wavelength'], ['spiral', 'GALEX'], ['spiral', 'Human eye'], ['spiral', 'Rubin LSST'], ['system:3', FILM]] as const) {
    const r = begun('', 720, 450, 'spiral'); if (scene !== 'spiral') r.engine.loadScene(scene); use(r, name);
    for (const program of r.engine.film.programs(r.session).all) for (const drawn of [undefined, { mode: 'ink' as const }]) for (const age of [undefined, 3]) {
      r.engine.film.useProgram(r.session, program); r.session.obs.drawn = drawn; r.session.obs.filmAgeYears = age; r.m.touch(); r.m.open('gear'); const there = new Set<string>();
      r.m.tabs().forEach((_, i) => { r.m.tab(0, i); r.m.page!.more = true; r.m.touch(); for (const x of r.m.rows()) there.add(x.id); });
      for (const c of r.engine.controls) if ((c.tab === 'observation' || ['focalLength_mm', 'digitalZoom', 'motionBlurStrength'].includes(c.id) || c.section === 'Other senses') && (c.visibleWhen?.() ?? true)) { seen.add(c.id); if (!there.has(c.id)) lost.add(`${name} ${program}: ${c.id}`); }
      expect([...there].some(x => x === 'program')).toBe(true); r.m.closePage();
    }
  }
  expect([...lost]).toEqual([]); expect(seen.size).toBeGreaterThan(80);
}, 120000);
it('gives the settings of a preset exactly as compiling it does, and knows them as unchanged', () => {
  const r = begun(), S = r.session, wrong: string[] = [];
  // What a visitor filters by himself is his own, also under a camera without filters of its own.
  for (const { device, name } of r.engine.film.devices(S)) {
    if (/^(Custom|Ideal$)/.test(name)) continue;
    r.engine.film.useDevice(S, device); const bare = fakeSession(); Object.assign(bare.obs, structuredClone(S.obs)); compile(graph(device)).install(bare);
    for (const k of OF_CAMERA) if (JSON.stringify(bare.obs[k]) !== JSON.stringify(S.obs[k])) wrong.push(`${name}: ${k}`);
    r.m.touch(); const off = r.m.camera!.values.changed(); if (off.length) wrong.push(`${name} changed: ${off.join(' ')}`);
  }
  expect(wrong).toEqual([]);
}, 120000);
it('does not touch the camera in use when it asks for the preset', () => {
  const r = begun(FILM), S = r.session; S.obs.filmAperture = 4; const was = JSON.stringify([S.obs, S.camera, S.customBands]); S.dirty = false; const p = asPreset(S); expect(JSON.stringify([S.obs, S.camera, S.customBands])).toBe(was); expect(S.dirty).toBe(false); expect(p.obs.filmAperture).toBe(1.8);
});
it('calls no scene changed that somebody only opened', () => {
  const off: string[] = []; for (const s of ALL_SCENARIOS) { const r = begun('', 720, 450, s.id), n = r.m.camera!.values.changed(); if (n.length) off.push(`${s.id}: ${n.join(' ')}`); } expect(off).toEqual([]);
}, 120000);
it('by touch has a row of settings, a slider and a button, and no wheel', () => {
  for (const [w, h, name] of [[234, 507, 'upright'], [507, 234, 'low']] as const) {
    const r = begun(FILM, w, h); r.m.hands.use('touch'); const z = shot(r, name).zones, all = z.map(x => x.id); expect(all).toEqual(expect.arrayContaining(['shutter', 'strip-focal', 'quick-aperture'])); expect(all.filter(x => /^(mode|pad|line)-/.test(x))).toEqual(['mode-camera']);
    for (const x of z) { expect(x.x, x.id).toBeGreaterThanOrEqual(0); expect(x.x + x.w, x.id).toBeLessThanOrEqual(w); expect(x.y + x.h, x.id).toBeLessThanOrEqual(h); }
    zone(r, 'quick-aperture').act(); expect(r.m.camera!.now!.id).toBe('aperture'); r.m.open('quick'); shot(r, name + '-menu');
  }
});
it('leads back to each scene\'s own film, first in the list of films', () => {
  const r = begun(FILM), S = r.session, film = r.engine.film; film.useDevice(S, film.devices(S).find(d => d.group === 'Film' && !d.inUse)!.device); expect(S.obs.lookChosen).toBe(true); r.m.open('devices', { tab: 2 }); const first = () => r.m.rows().find(x => !x.head)!; expect(first()).toMatchObject({ name: 'Automatic', lit: false });
  first().run!(); expect(S.obs.lookChosen).toBeUndefined(); expect(film.onFilm(S)).toBe(false); expect(S.obs.look).toBe('gallery'); expect(first().lit).toBe(true); r.history.undo(); expect(S.obs.lookChosen).toBe(true); expect(film.onFilm(S)).toBe(true);
});
it('has wear as one value', () => {
  const r = begun(FILM); r.m.open('gear', { tab: r.m.camera!.groups().indexOf('Film') }); const wear = () => r.m.rows().find(x => x.id === 'wear')!, steps = r.history.steps; wear().step!(1); expect(wear().text).toBe('5 %'); expect([r.session.obs.filmDust, r.session.obs.filmHair, r.session.obs.filmScratches]).toEqual([.05, .05, .05]); expect(r.history.steps).toBe(steps + 1); wear().set!(.2); expect(wear().text).toBe('20 %');
  use(r, 'Hubble ACS'); r.m.touch(); expect(r.m.rows().map(x => x.id)).not.toContain('wear');
});
it('keeps an own camera: its settings, its name, and no place', () => {
  const r = begun(FILM), S = r.session, o = S.obs; value(r, 'exposure').set(4 / 6); value(r, 'aperture').self!(); value(r, 'aperture').set(.6); r.engine.control('filmLeak')!.write!(1.5); r.m.touch(); light(r, 'device'); r.m.press('left'); expect(r.m.page!.id).toBe('camera'); shot(r, 'own');
  expect(r.m.rows().map(x => x.id)).toEqual(expect.arrayContaining(['own-save', 'own-back', 'filmAperture', 'filmLeak'])); r.m.press('set'); r.m.typed('Night walk'); r.m.act('accept'); expect(r.m.page).toBeNull(); expect(r.m.camera!.lines()[0]).toMatchObject({ text: 'Night walk', tail: undefined });
  const was = JSON.stringify(OF_CAMERA.map(k => o[k] ?? null)), link = r.history.hash(); expect(readLink(link)!.obs.ownCamera).toBe('Night walk');
  use(r, 'Hubble ACS'); expect(o.ownCamera).toBeUndefined(); const again = new OwnCameras({ getItem: k => r.kept.get(k) ?? null, setItem: () => {} }); expect(again.list.map(c => c.name)).toEqual(['Night walk']); S.camera.inclDeg = 12; again.use(S, again.list[0]!); expect(JSON.stringify(OF_CAMERA.map(k => o[k] ?? null))).toBe(was); expect(S.camera.inclDeg).toBe(12);
  value(r, 'exposure').set(.1); expect(r.m.camera!.lines()[0]!.tail).toBe('Changed'); light(r, 'device'); r.m.press('left'); r.m.rows().find(x => x.id === 'own-back')!.run!(); expect(JSON.stringify(OF_CAMERA.map(k => o[k] ?? null))).toBe(was);
});
it('leaves out of a kept camera whatever is none of its settings', () => {
  const shelf = JSON.stringify([{ name: 'Good', obs: { surveyPreset: 'sdss_opt', bandIds: ['a', 'b', 'c'], enableDeepField: true, evil: { x: 1 } }, camera: { inclDeg: 3 } }, { name: '', obs: {} }, null, { name: 'Bad' }]), own = new OwnCameras({ getItem: () => shelf, setItem: () => {} });
  expect(own.list).toHaveLength(1); expect(own.list[0]!.obs).toEqual({ surveyPreset: 'sdss_opt', bandIds: ['a', 'b', 'c'] });
});
it('is a sheet of pictures, walked in both ways, with the lit one large', () => {
  for (const [w, h, name] of [[756, 473, 'wide'], [234, 507, 'upright'], [507, 234, 'low']] as const) {
    const r = begun(FILM, w, h); if (name !== 'wide') r.m.hands.use('touch'); r.m.open('films'); r.m.syncView(); const list = r.m.camera!.list, z = shot(r, 'sheet-' + name).zones, frames = z.filter(x => x.id.startsWith('row-')); expect(frames.length, name).toBeGreaterThan(name === 'low' ? 2 : 5); expect(r.m.rows()[r.m.page!.row]!.lit).toBe(true);
    for (const x of z) { expect(x.x, x.id).toBeGreaterThanOrEqual(-3); expect(x.x + x.w, x.id).toBeLessThanOrEqual(w + 3); expect(x.y + x.h, x.id).toBeLessThanOrEqual(h); }
    const from = r.m.page!.row; r.m.press('down'); const under = r.m.page!.row; expect(under).toBeGreaterThan(from); r.m.press('up'); expect(r.m.page!.row).toBe(from); r.m.press('right'); expect(r.m.page!.row).toBe(from + 1);
    list.compare(); expect(r.draw().zones.some(x => x.id === 'cut')).toBe(true); shot(r, 'sheet-' + name + '-two'); list.compare();
  }
});
it('narrows the sheet by words, and says what empties it', () => {
  const r = begun(FILM); r.m.open('devices'); r.m.syncView(); const list = r.m.camera!.list, n = r.m.rows().length; list.sift.press('instant'); expect(r.m.rows().length).toBeLessThan(n); expect(r.m.rows().filter(x => !x.head).every(x => /Polaroid|Instax|Lomo|4×5|8×10|20×24|40×80/.test(x.name))).toBe(true); shot(r, 'sheet-instant');
  r.m.typed('zzz'); expect(r.m.rows()).toEqual([]); r.draw(); r.m.typed(''); r.m.erase(); expect(r.m.rows().length).toBe(n);
});
it('looks through a camera without taking it, and takes it as one step', () => {
  const r = begun(FILM), S = r.session, was = JSON.stringify([S.obs, S.camera]), steps = r.history.steps; r.m.open('films'); r.m.syncView(); r.draw(); r.m.camera!.list.window(); r.draw(); r.m.press('right'); r.draw(); r.run(1); expect(S.obs.filmDevice).not.toBe('portra'); expect(r.history.steps).toBe(steps);
  r.m.esc(); r.m.syncView(); expect(JSON.stringify([S.obs, S.camera])).toBe(was); r.m.open('films'); r.m.syncView(); r.draw(); r.m.press('right'); const name = r.m.rows()[r.m.page!.row]!.name; r.m.press('set'); r.m.syncView(); expect(r.m.page).toBeNull(); expect(r.engine.film.partName(S, 'stock')).toBe(name); expect(r.history.steps).toBe(steps + 1);
});
