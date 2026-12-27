import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { groundOf } from '../../../src/kinds/planet/maps/ground';
import { mapSoon } from '../../../src/kinds/planet/giants/look';
import { toward } from '../../../src/kinds/planet/maps/flat';
import { addMaps } from '../../../src/kinds/planet/maps/record';
import { worldPictures } from '../../../src/engine/gpu/world-map';
import { MapsNear, type GroundPort } from '../../../src/ui/maps-near';
import { png, rig } from './rig';

type Rig = ReturnType<typeof rig>;
const shot = (r: Rig, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/maps-${name}.png`, png(r.dots)); } };
/** The worker's work, done here and handed over when `give` is called. */
function begun(scene: string, w = 720, h = 450) {
  const r = rig(w, h), waits: (() => void)[] = []; r.m.attach(r.engine); r.m.settings.first = false; r.engine.loadScene(scene); r.run(1); r.m.wake();
  Object.assign(r.engine, { mapping: new MapsNear(() => r.engine.onChange(), () => { const p: GroundPort = { onmessage: null, postMessage: j => { waits.push(() => p.onmessage!({ data: { id: j.id, ...groundOf(j.ground.land, j.ground.radiusM) } })); } }; return p; }) });
  return { ...r, give: () => { for (const g of waits.splice(0)) g(); } };
}
const row = (r: Rig, name: string) => { const i = r.m.rows().findIndex(x => x.name === name); r.m.page!.row = i; r.m.touch(); };
it('stands as one line in the info view, closed, and opens and closes by key', () => {
  const r = begun('wet-world'); r.m.look(); expect(r.m.looking).toBe(true); const z = r.draw().zones; expect(z.filter(x => x.id === 'maps')).toHaveLength(1); expect(z.some(x => x.id === 'world-map')).toBe(false); shot(r, 'line');
  r.m.act('maps'); expect(r.m.page!.id).toBe('maps'); expect(r.m.rows()).toEqual([]); r.draw(); r.give(); expect(r.m.rows().map(x => x.name).slice(0, 4)).toEqual(['Height', 'Slope', 'Soil', 'Temperature']); expect(r.draw().zones.some(x => x.id === 'world-map')).toBe(true); shot(r, 'wet-height');
  for (const n of ['Slope', 'Temperature', 'Rain', 'Wind', 'Currents', 'Rivers and lakes', 'River basins', 'Depth', 'Sea temperature', 'Dryness', 'Climate zones', 'Sunlight', 'Day and night now', 'Length of day', 'Soil', 'Snow']) { row(r, n); shot(r, 'wet-' + n.toLowerCase().replaceAll(' ', '-')); }
  r.m.press('up'); expect(r.m.rows()[r.m.page!.row]!.name).toBe('Climate zones'); r.m.esc(); expect(r.m.page).toBeNull(); expect(r.m.looking).toBe(true); r.m.act('maps'); r.m.act('maps'); expect(r.m.page).toBeNull();
}, 120000);
it('tells the number under the pointer, and marks the place clicked without coming down', () => {
  const r = begun('wet-world'); r.m.look(); r.m.act('maps'); r.draw(); r.give(); row(r, 'Temperature'); const z = () => r.draw().zones.find(x => x.id === 'world-map')!; z().over!(.25, .5); expect(r.m.worlds!.over).toEqual([0, -90]); shot(r, 'pointer'); z().over!(null); expect(r.m.worlds!.over).toBeNull();
  const gone: number[][] = []; r.engine.land = ((lat: number, lon: number) => { gone.push([lat, lon]); }) as never; z().at!(.75, .25, false); expect(r.engine.mapped).toBe(true); expect(r.m.mapPick!.spot).toMatchObject({ latDeg: 45, lonDeg: 90 }); expect(gone).toEqual([]); expect(r.m.page).toBeNull();
}, 120000);
it('works with the arrows, and with a finger in two taps', () => {
  const r = begun('wet-world'); r.m.look(); r.m.act('maps'); r.draw(); r.give(); r.draw(); const gone: number[][] = []; r.engine.land = ((lat: number, lon: number) => { gone.push([lat, lon]); }) as never; const w = r.m.worlds!; expect(r.m.duty().set[0]).toBe('Place'); r.m.press('set'); expect(w.picking).toBe(true); const at = [...w.mark!];
  r.m.press('right'); r.m.press('up'); r.m.press('up', true); expect(w.mark![0]).toBeCloseTo(at[0]! + 8, 6); expect(((w.mark![1] - at[1]! + 540) % 360) - 180).toBeCloseTo(2, 6); shot(r, 'mark'); r.m.esc(); expect(w.picking).toBe(false); expect(r.m.page!.id).toBe('maps'); r.m.press('set'); r.m.press('left'); const to = w.mark!; r.m.press('set'); expect(r.engine.mapped).toBe(true); expect(r.m.mapPick!.spot!.latDeg).toBeCloseTo(to[0], 1); expect(r.m.mapPick!.spot!.lonDeg).toBeCloseTo(to[1], 1); expect(gone).toEqual([]);
  r.m.act('map'); r.run(60); r.m.look(); r.m.act('maps'); r.m.hands.use('touch'); const z = () => r.draw().zones.find(x => x.id === 'world-map')!; r.m.mapPick = null; z().at!(.5, .5, true); expect(r.m.mapPick).toBeNull(); expect(w.mark).toEqual([0, 0]); z().at!(.505, .5, true); expect(r.m.mapPick!.spot).toMatchObject({ latDeg: 0, lonDeg: 0 }); expect(gone).toEqual([]);
}, 120000);
it('fits a phone, a low window and a wide one, for a dry and an icy world too', () => {
  for (const [w, h] of [[234, 506], [506, 234], [960, 600]] as const) { const r = begun('wet-world', w, h); r.m.look(); r.m.act('maps'); r.draw(); r.give(); row(r, 'Wind'); const l = r.draw(), z = l.zones.find(x => x.id === 'world-map')!; expect(z.x).toBeGreaterThanOrEqual(0); expect(z.w / z.h).toBe(2); for (const x of l.zones.filter(x => /^(row-map|pad|mode|line)-/.test(x.id))) expect(x.x < z.x + z.w - 2 && z.x < x.x + x.w - 2 && x.y + 3 < z.y + z.h && z.y + 3 < x.y + x.h, `${w}: ${x.id}`).toBe(false); expect(l.said).toContain('World'); shot(r, `${w}`); }
  for (const s of ['dry-world', 'ice-orbit', 'ice-globe'] as const) { const r = begun(s); r.m.look(); r.m.act('maps'); r.draw(); r.give(); const names = r.m.rows().map(x => x.name); expect(names).toContain('Height'); expect(names).not.toContain('Rain'); expect(names).not.toContain('Currents'); shot(r, s + '-height'); if (names.includes('Soil')) { row(r, 'Soil'); shot(r, s + '-soil'); } }
}, 240000);
it('opens one group at a time: by its name, by the sides, and by walking on past its end', () => {
  const r = begun('wet-world'); r.m.look(); r.m.act('maps'); r.draw(); r.give(); const w = r.m.worlds!, seen = () => r.draw().zones.filter(z => z.id.startsWith('row-map-')).map(z => z.label), open = () => r.draw().zones.filter(z => /^maps-/.test(z.id) && z.on).map(z => z.label);
  expect(w.groups).toEqual(['Ground', 'Climate', 'Air', 'Water', 'Life', 'Body', 'Show']); expect(seen()).toEqual(['Height', 'Slope', 'Soil']); expect(open()).toEqual(['Ground']);
  r.draw().zones.find(z => z.id === 'maps-water')!.act(); expect(w.now!.name).toBe('Currents'); expect(open()).toEqual(['Water']); expect(seen()).not.toContain('Height'); r.m.press('left'); expect(open()).toEqual(['Air']); r.m.press('right'); r.m.press('up'); expect(w.now!.group).toBe('Air'); expect(w.now!.name).toBe('High cloud'); r.m.press('down'); expect(w.now!.name).toBe('Currents');
}, 120000);
it('lays the lines of one map over another', () => {
  const r = begun('wet-world'); r.m.look(); r.m.act('maps'); r.draw(); r.give(); const w = r.m.worlds!, seen = () => r.draw().zones.filter(z => z.id.startsWith('row-show-')), dots = () => { r.draw(); return Uint32Array.from(r.dots.data); }, plain = dots();
  r.m.press('left'); expect(w.now!.name).toBe('Height'); r.draw().zones.find(z => z.id === 'maps-show')!.act(); expect(w.now!.name).toBe('Height'); expect(seen().map(z => z.label)).toEqual(['On the globe', 'Both poles', 'Wind', 'Rivers and lakes', 'Sea currents', 'Waves']); for (let i = 0; i < 3; i++) r.m.press('down'); expect(r.m.duty().set[0]).toBe('On'); r.m.press('set'); expect([...w.pinned]).toEqual(['waters']); expect(r.m.duty().set[0]).toBe('Off'); expect(w.picking).toBe(false); shot(r, 'rivers-over-height');
  r.draw().zones.find(z => z.id === 'maps-ground')!.act(); const over = dots(); expect(over.reduce((n, v, i) => n + Number(v !== plain[i]), 0)).toBeGreaterThan(200); row(r, 'Rain'); expect([...w.pinned]).toEqual(['waters']); r.draw().zones.find(z => z.id === 'maps-show')!.act(); seen()[3]!.act(); expect(w.pinned.size).toBe(0); seen()[2]!.act(); shot(r, 'wind-over-rain'); expect(w.now!.name).toBe('Rain'); r.draw().zones.find(z => z.id === 'maps-ground')!.act(); seen(); expect(dots().some((v, i) => v !== plain[i])).toBe(true);
}, 120000);
it('lays the lit map on the globe and keeps it there, and shows both poles', async () => {
  const r = begun('wet-world'); r.m.look(); r.m.act('maps'); r.draw(); r.give(); r.draw(); const w = r.m.worlds!, e = r.engine, show = (id: string) => { r.draw().zones.find(z => z.id === 'maps-show')?.act(); r.draw().zones.find(z => z.id === 'row-show-' + id)!.act(); };
  expect(e.laidMap).toBeNull(); show('globe'); expect(e.laidMap).toEqual({ id: 'height' }); show('waters'); r.draw(); expect(e.laidMap).toEqual({ id: 'height', over: ['waters'] }); row(r, 'Rain'); r.draw(); expect(e.laidMap).toEqual({ id: 'rain', over: ['waters'] });
  show('poles'); expect(w.how).toBe('poles'); row(r, 'Height'); shot(r, 'poles'); const z = r.draw().zones.find(x => x.id === 'world-map')!; z.over!(.25, .5); expect(w.over![0]).toBeCloseTo(90, 6); z.over!(.5, .02); expect(w.over).toBeNull(); row(r, 'Wind'); shot(r, 'poles-wind');
  // Nothing of the discs stays behind when the page is shut.
  e.layMap(null); r.m.esc(); r.m.esc(); r.m.looking = false; r.draw(); const left = Uint32Array.from(r.dots.data); r.dots.data.fill(0); r.draw(); expect(left.every((v, i) => v === r.dots.data[i])).toBe(true); r.m.look(); r.m.act('maps'); show('poles'); row(r, 'Wind'); show('globe'); r.draw();
  const gpu = {}; Object.assign(e.session.renderer, { gpu }); e.pass(1 / 60); for (let i = 0; i < 400 && !worldPictures.get(gpu); i++) await new Promise(f => setTimeout(f, 25)); const p = worldPictures.get(gpu)!; expect([p.width, p.height, p.dots.length]).toEqual([1024, 512, 1024 * 512]); expect(p.dots.every(v => v >>> 24 === 255)).toBe(true);
  // The page shut, the map stays, with its key; and it goes by the same row.
  r.m.esc(); r.m.esc(); expect(e.laidMap).not.toBeNull(); r.m.wake(); shot(r, 'globe-key'); r.m.look(); r.m.act('maps'); show('globe'); expect(e.laidMap).toBeNull(); e.pass(1 / 60); expect(worldPictures.get(gpu)).toBeUndefined();
}, 180000);
it('draws lines, places and steps of maps from other parts', () => {
  const r = begun('wet-world'); let on = true; addMaps(k => on && k.land ? [{ id: 'try', name: 'Tried', group: 'Below', unit: '', scale: { of: 'regions', count: 7 }, read: (d, at) => Math.floor((Math.atan2(d[1], d[0]) / Math.PI / 2 + .5) * 6.99) - 0 * at!, along: { of: 'age', names: ['Now', '40 million years ago'], first: 0 }, says: (_, at) => 'Step ' + at,
    edges: { names: ['Parting', 'Meeting'], all: () => [{ from: toward(-60, 150), to: toward(60, -150), kind: 0 }, { from: toward(0, -60), to: toward(20, 40), kind: 1 }] }, spots: { names: ['Hot spot', 'Storm'], all: () => [{ at: toward(10, 10), kind: 0 }, { at: toward(-30, -80), kind: 1, wide: .3 }] } }] : []);
  r.m.look(); r.m.act('maps'); r.draw(); r.give(); on = false; row(r, 'Tried'); shot(r, 'tried'); const w = r.m.worlds!; expect(w.now!.name).toBe('Tried'); expect(w.at(w.now!)).toBe(0); r.m.press('right'); expect(w.at(w.now!)).toBe(1); r.m.press('right'); expect(w.at(w.now!)).toBe(1); r.draw().zones.find(z => z.id === 'map-less')!.act(); expect(w.at(w.now!)).toBe(0);
}, 120000);
it('maps balls of gas and stars too, and nothing where nothing is computed', async () => {
  const g = begun('giant-world'); g.m.look(); expect(g.draw().zones.some(x => x.id === 'maps')).toBe(true); g.m.act('maps'); g.draw(); await mapSoon('saturn', g.engine.nearest()!.radiusM); const names = g.m.rows().map(x => x.name); expect(names).toContain('Wind to the east'); expect(names).toContain('Sunlight'); expect(names).not.toContain('Height'); row(g, 'Wind to the east'); shot(g, 'giant-wind'); row(g, 'Cloud'); shot(g, 'giant-cloud');
  const r = begun('spiral'); r.m.look(); expect(r.draw().zones.some(x => x.id === 'maps')).toBe(false); r.m.act('maps'); expect(r.m.page).toBeNull(); expect(r.m.told?.text).toBe('No maps here');
}, 120000);
