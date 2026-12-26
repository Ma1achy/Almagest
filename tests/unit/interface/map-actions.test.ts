import { expect, it, vi } from 'vitest';
import { degrees, groundPoint, land } from '../../../src/ui/map-actions';
import { mapColours } from '../../../src/ui/map-colours';
import { Dots, GREEN, GREY } from '../../../src/ui/screen';
import { state } from '../../../src/ui/map-state';
import { rig } from './rig';

function begun() {
  const r = rig(), e = r.engine;
  r.m.attach(e);
  e.loadScene('system:10');
  r.run(3);
  r.m.settings.first = false;
  r.m.wake();
  r.m.map();
  e.toStep(1);
  const target = e.targets().find(t => t.id === 'A3')!;
  const labels: string[] = [], text = r.dots.text.bind(r.dots);
  r.dots.text = (t, x, y, c, k) => { labels.push(t); return text(t, x, y, c, k); };
  return { ...r, target, labels, e, at: target.at! };
}

it('points without moving or marking, highlights the orbit, opens on click and dismisses on sky or Esc', () => {
  const { e, m, draw, target, at, session, labels, dots } = begun();
  const camera = structuredClone(session.camera), colour = mapColours(e).get(target.id)!;
  draw();
  const normal = dots.data.filter(c => c === colour).length;
  e.mapInput.hover(m, at);
  expect(state(m).hover?.id).toBe(target.id);
  expect(draw().zones.some(z => z.id === 'map-go')).toBe(false);
  expect(labels.some(t => t.startsWith('Planet   '))).toBe(true);
  expect(dots.data.filter(c => c === colour).length).toBeLessThan(normal);
  expect(m.mapPick).toBeNull();
  m.point(at);
  expect(m.mapPick?.id).toBe(target.id);
  expect(draw().zones.some(z => z.id === 'map-go')).toBe(true);
  expect(e.trip).toBeNull();
  expect(session.camera).toEqual(camera);
  m.esc();
  expect(e.mapped).toBe(true);
  expect(m.mapPick).toBeNull();
  m.point(at);
  m.point([1, 1]);
  expect(m.mapPick).toBeNull();
});

it('uses the first touch for facts and the second for the sheet, and reaches each action by keys', () => {
  const {m, e, draw, at} = begun();
  m.hands.use('touch');
  m.point(at);
  expect(state(m).hover?.name).toBeTruthy();
  expect(draw().zones.some(z => z.id === 'map-go')).toBe(false);
  m.point(at);
  const rows = draw().zones.filter(z => ['map-go', 'map-turn', 'map-measure', 'map-edit', 'map-save', 'map-guide'].includes(z.id));
  expect(rows.length).toBeGreaterThanOrEqual(5);
  for (const z of rows) {
    expect(m.duty().set[0]).toBe(z.label);
    m.press('down');
  }
  m.press('set');
  expect(m.journey!.list).toBeTruthy();
  expect(e.mapped).toBe(true);
  expect(e.trip).toBeNull();
});

it('centres a Find result in the map and waits for an explicit choice before going', () => {
  const {m, e, press, target, draw, session} = begun();
  const home = e.you();
  press('map-find-tool');
  const row = m.rows().find(r => r.goal === target.id)!;
  expect(draw().zones.some(z => z.id === 'row-' + row.id)).toBe(true);
  row.run!();
  expect(m.page).toBeNull();
  expect(m.mapPick?.id).toBe(target.id);
  expect(e.mapWorld).toBe(target.id);
  expect(e.you()).toEqual(home);
  const q = e.pickScreen(m.mapPick!)!;
  expect(q[0]).toBeCloseTo(session.camera.width / 2, 2);
  expect(q[1]).toBeCloseTo(session.camera.height / 2, 2);
  expect(m.journey!.list).toBeNull();
  m.point(q);
  expect(m.journey!.list?.name).toBe(target.name);
  expect(e.trip).toBeNull();
  press('journey-now');
  expect(e.mapped).toBe(false);
  expect(e.nearest()!.id).toBe(target.id);
});

it('reads the ground coordinates in the shown frame and lands only on a repeat press', async () => {
  const {m, e, draw, labels, run} = begun(), id = 'A2';
  e.mapInput.markBody(m, id, e.sphereName(id));
  m.esc();
  const land = vi.spyOn(e, 'landWell');
  const at: [number, number] = [780, 414];
  expect(e.pick(...at, 'A3')).toBeNull();
  m.point(at);
  const p = m.mapPick!;
  expect(p.id).toBe(id);
  expect(p.spot).toBeDefined();
  draw();
  expect(labels).toContain(degrees(p.spot!));
  const q = e.project(groundPoint(e, id, p.spot!)!)!;
  expect(q[0]).toBeCloseTo(at[0], 2);
  expect(q[1]).toBeCloseTo(at[1], 2);
  expect(land).not.toHaveBeenCalled();
  m.point(at);
  expect(land).toHaveBeenCalledWith(p.spot!.latDeg, p.spot!.lonDeg);
  expect(e.mapped).toBe(false);
  expect(e.nearest()?.id).toBe(id);
  await land.mock.results[0]!.value;
  run(60);
  const here = e.over(e.nearest()!);
  expect(here.lat).toBeCloseTo(p.spot!.latDeg, 1);
  expect(here.lon).toBeCloseTo(p.spot!.lonDeg, 1);
  expect(here.height).toBeLessThan(10);
}, 120000);

it('says so when a landing chosen on the map does not begin', async () => {
  const {m, e} = begun(), said = vi.spyOn(m.console, 'error'), log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(e, 'landWell').mockRejectedValue(new Error('no place'));
  e.mapInput.markBody(m, 'A2', e.sphereName('A2'));
  land(m, m.mapPick!);
  await Promise.resolve();
  expect(said).toHaveBeenCalledWith('The landing did not begin');
  log.mockRestore();
});

it('edits the marked body and restores both cameras and the mark on undo', () => {
  const {m, e, press, at, target, draw, session, labels} = begun();
  m.point(at);
  const map = structuredClone(session.camera), home = e.you();
  press('map-edit');
  expect(m.page).toMatchObject({id: 'body', slot: target.id});
  expect(draw().list).toBeTruthy();
  m.rows().find(r => r.id === 'value-' + target.id + '.name')!.type!('New name');
  m.closePage();
  draw();
  expect(labels).toContain('New name');
  expect(m.mapPick?.name).toBe('New name');
  m.undo();
  expect(e.mapped).toBe(true);
  expect(m.mapPick?.name).toBe(target.name);
  expect(e.you()).toEqual(home);
  expect(session.camera).toEqual(map);
  m.turn('make');
  expect(m.page?.slot).toBe(target.id);
});

it('measures between map points, then on the picture', () => {
  const {m, e, press, at, target, draw} = begun();
  m.point(at);
  press('map-measure');
  expect(m.measure?.points[0]).toEqual(e.drawnSphere(target.id)!.position);
  const other = e.targets().find(t => t.id === 'A4')!;
  m.point(other.at!);
  expect(m.measure?.points[1]).toEqual(e.drawnSphere(other.id)!.position);
  draw();
  m.esc();
  m.map();
  e.goAtOnce({id: 'A2', distance: 0, name: ''});
  m.act('measure');
  m.point([720, 450]);
  expect(m.measure!.points).toHaveLength(1);
  draw();
});

it('saves the selected view and marks a saved place before offering to open it', async () => {
  const {m, e, press, at, target, run} = begun();
  m.point(at);
  press('map-save');
  await Promise.resolve();
  await Promise.resolve();
  run(.1);
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  expect(m.pictures[0]).toMatchObject({name: target.name, bookmark: true});
  press('map-places-tool');
  m.rows().find(r => r.picture)!.run!();
  expect(m.mapPick?.key).toContain('picture-');
  expect(m.journey!.list).toBeNull();
  expect(e.mapped).toBe(true);
  press('map-go');
  expect(m.journey!.list?.name).toBe(target.name);
});

it('offers the actual guide page only after it is known and keeps hidden finds out of the sheet', () => {
  const r = rig(), e = r.engine;
  e.guides = true;
  r.m.attach(e);
  e.loadScene('system:3');
  r.run(3);
  const b = e.record!.bodies.filter(b => b.kind === 'planet')[1]!;
  e.go(b.id);
  r.run(30);
  expect(r.m.guide!.forBody(b.id)).toBeUndefined();
  r.m.guide!.keep(r.m.guide!.look()!, 2);
  r.m.map();
  e.mapInput.markBody(r.m, b.id, e.sphereName(b.id));
  const seen: string[] = [], text = r.dots.text.bind(r.dots);
  r.dots.text = (t, x, y, c, k) => { seen.push(t); return text(t, x, y, c, k); };
  r.press('map-guide');
  expect(seen.join(' ')).not.toMatch(/hidden|finds|living rock|secret/i);
  expect(r.m.page?.id).toBe('leaf');
});

it('shows both warmth limits while editing in the map and leaves the selected orbit in its own colour', () => {
  const r = rig(), e = r.engine;
  r.m.attach(e);
  e.loadScene('system:1719');
  r.run(5);
  r.m.wake();
  r.m.map();
  r.run(20);
  e.toStep(1);
  r.run(20);
  // The coolest of them: its limits lie near its own orbit, in the picture of its system.
  const warmth = (id: string) => e.record!.bodies.find(b => b.id === id)!.warmth;
  const t = e.targets().filter(t => e.mild(t.id)).sort((a, b) => warmth(a.id) - warmth(b.id))[0]!;
  r.m.mapPick = {...e.describeBody(t.id), id: t.id, name: t.name, distance: t.distance};
  r.press('map-edit');
  const band = e.mild(t.id)!;
  // Nearer until a part of a limit lies behind the camera: that part has to be cut off, not the whole line.
  for (let i = 0; i < 40 && !band.edges.some(line => line.some(q => !e.project(q))); i++) { e.approach(.2); r.run(.2); }
  const ink = new Dots(720, 450);
  r.m.changes!.draw(ink, e, r.draw());
  expect(band.edges).toHaveLength(2);
  expect(band.edges.some(line => line.some(q => !e.project(q)))).toBe(true);
  expect(ink.data.includes(GREY)).toBe(false);
  expect(ink.data.filter(c => c === GREEN).length).toBeGreaterThan(15);
});
