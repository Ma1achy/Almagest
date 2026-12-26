import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { systemMap } from '../../../src/session/system-map';
import { mapColours, systemColours } from '../../../src/ui/map-colours';
import { keepPortrait, portraitPixels } from '../../../src/ui/map-icons';
import { makePortrait, portraitSizes, type Portrait, type PortraitJob } from '../../../src/ui/map-portrait';
import { BLACK, Dots, GREY, WHITE } from '../../../src/ui/screen';
import { add } from '../../../src/ui/travel';
import { remnant } from '../../../src/universe/systems/remnant';
import { makeSystem } from '../../../src/universe/systems/make';
import { png, rig } from './rig';

const faces = new Map<string, Portrait>();
function face(job: PortraitJob) {
  const key = [job.system.spec.seed, job.id, job.colour].join('/');
  let f = faces.get(key);
  if (!f) faces.set(key, f = makePortrait(job));
  return f;
}

function page(name: string, d: Dots) {
  if (!process.env.SHEETS) return;
  mkdirSync(process.env.SHEETS, {recursive: true});
  writeFileSync(process.env.SHEETS + '/map-' + name + '.png', png(d, [12, 15, 23], 2));
}

function opened(seed: number, phone = false) {
  const w = phone ? 260 : 720, h = phone ? 563 : 450;
  const r = rig(w, h), e = r.engine;
  Object.assign(r.session.camera, {width: w * 2, height: h * 2});
  r.m.attach(e);
  e.loadScene('system:' + seed);
  r.run(3);
  r.m.settings.first = false;
  r.m.wake();
  if (phone) r.m.hands.use('touch');
  r.m.map();
  e.toStep(1);
  const system = e.record!;
  for (const [id, colour] of mapColours(e)) {
    const ship = e.systemMap()!.ships.find(s => s.id === id);
    if (!ship && !system.bodies.some(b => b.id === id)) continue;
    keepPortrait(e, id, face({system, id, colour, ship}));
  }
  return r;
}

it('renders a sea, rings, a star and a comet with their own facts and usable actions in both orientations', () => {
  for (const phone of [false, true]) {
    for (const [name, seed, id] of [['sea', 104, 'A3'], ['giant', 150, 'D1'], ['star', 10, 'A'], ['comet', 10, 'Ac1']] as const) {
      const r = opened(seed, phone), e = r.engine;
      const b = e.record!.bodies.find(b => b.id === id)!;
      expect(b.make === name || b.kind === name).toBe(true);
      if (name === 'giant') expect(b.ring).toBeDefined();
      r.m.mapPick = {id, name: e.sphereName(id), distance: e.fromYou(id), ...e.describeBody(id)};
      const zones = r.draw().zones.filter(z => z.id.startsWith('map-') && !z.id.endsWith('-tool') && z.id !== 'map-legend');
      expect(zones.map(z => z.label)).toEqual(expect.arrayContaining(['Go there', 'Turn map here', 'Edit', 'Save place']));
      expect(zones.some(z => z.label === 'Land')).toBe(name === 'sea');
      if (phone) for (const z of zones) {
        expect(z.h).toBeGreaterThanOrEqual(30);
        expect(z.y + z.h).toBeLessThan(r.dots.h);
      }
      page(name + (phone ? '-upright' : '-wide'), r.dots);
    }
  }
}, 180000);

it('shows the moons of a giant, a binary system and a crowded system', () => {
  for (const [seed, name] of [[26, 'moons'], [13, 'binary'], [3, 'crowded']] as const) {
    const r = opened(seed), e = r.engine, bodies = e.record!.bodies;
    if (name === 'moons') {
      const host = bodies.find(b => bodies.filter(q => q.about === b.id && q.kind === 'moon').length >= 7)!;
      e.turnMap({id: host.id, name: host.name, distance: 0});
      e.toStep(.5);
    }
    if (name === 'binary') {
      const suns = bodies.filter(b => b.kind === 'star');
      expect(suns).toHaveLength(2);
      const [a, b] = suns.map(b => e.sphere(b.id)!.position);
      const middle = add(a!, add(b!, a!, -1), .5);
      e.toStep(2);
      e.turnMap({at: middle, name: '', distance: 0});
      const spacing = () => {
        const [p, q] = suns.map(b => e.project(e.sphere(b.id)!.position)!);
        return Math.hypot(p![0] - q![0], p![1] - q![1]);
      };
      const radii = () => suns.map(b => e.size(b.id) * r.dots.h);
      e.approach(Math.log(Math.min(155 / spacing(), 8 / Math.max(...radii()))));
      r.run(2);
      expect(Math.max(...radii())).toBeLessThan(10);
      expect(spacing()).toBeGreaterThan(80);
    }
    if (name === 'crowded') expect(bodies.length).toBeGreaterThanOrEqual(30);
    r.draw();
    page(name, r.dots);
  }
}, 180000);

it('paints forty records at all four sizes, including actual ships and stations, with directional light and a rotating preview', () => {
  const d = new Dots(4 * 204, 10 * 73 + 22), jobs: PortraitJob[] = [];
  for (const seed of [1, 150, 104, 10, 22]) {
    const system = makeSystem({seed, mass: 1, age: 4.6, metals: 0});
    if (seed === 1) for (const b of system.bodies) b.carries = {peoples: seed};
    const map = systemMap(system, 0n), palette = systemColours(system, map);
    for (const ship of map.ships) jobs.push({system, id: ship.id, colour: palette.get(ship.id)!, ship});
    for (const b of system.bodies) jobs.push({system, id: b.id, colour: palette.get(b.id)!});
  }
  const first = new Map<string, PortraitJob>();
  for (const job of jobs) {
    const b = job.system.bodies.find(b => b.id === job.id);
    const feature = job.ship?.craft ?? (b!.kind === 'comet' ? 'comet' : b!.make + (b!.ring ? ' with rings' : ''));
    if (!first.has(feature)) first.set(feature, job);
  }
  expect([...first.keys()]).toEqual(expect.arrayContaining(['sea', 'giant with rings', 'comet', 'star']));
  const sample = [...new Set([...first.values(), ...jobs])].slice(0, 40);
  expect(sample).toHaveLength(40);
  expect(sample.some(j => j.ship?.craft === 'space-station')).toBe(true);
  expect(sample.some(j => j.ship?.craft === 'space-ship')).toBe(true);
  for (const [i, job] of sample.entries()) {
    const f = face(job), x = i % 4 * 204, y = Math.floor(i / 4) * 73 + 22;
    const label = job.ship ? job.ship.label : job.id;
    d.text(String(job.system.spec.seed), x + 5, y + 16, GREY);
    d.text(label, x + 5, y + 31, job.colour);
    for (const [j, size] of portraitSizes.entries()) {
      const left = x + [72, 88, 109, 137][j]!, top = y + Math.floor((70 - size) / 2);
      if (i < 4) d.text(String(size), left + Math.floor(size / 2) - 5, 6, WHITE);
      const a = portraitPixels(f, size, 0, 0);
      expect(a.length).toBe(size * size);
      expect(a.some(Boolean), label).toBe(true);
      if (size < 64 && f.skin) expect(new Set(a.filter(Boolean)).size).toBeLessThanOrEqual(size === 9 ? 6 : 12);
      if (f.skin) expect(portraitPixels(f, size, 8, 0)).not.toEqual(a);
      a.forEach((c, k) => { if (c) d.dot(left + k % size, top + Math.floor(k / size), c); });
    }
    if (f.body?.make === 'sea') expect(portraitPixels(f, 64, 0, 0)).not.toEqual(portraitPixels(f, 64, 0, .25));
    if (f.body?.ring) expect(f.rings!.some(Boolean)).toBe(true);
    if (f.body?.kind === 'comet') {
      const pixels = portraitPixels(f, 15, 0, 0);
      expect(pixels[7 * 15]).toBeTruthy();
      expect(pixels[7 * 15 + 14]).toBeFalsy();
    }
  }
  expect(makePortrait(sample[0]!)).toEqual(face(sample[0]!));
  d.finish();
  page('portraits', d);
}, 180000);

it('uses the temperatures and sizes of scene stars, including compact remnants', () => {
  const r = rig();
  r.m.attach(r.engine);
  r.engine.loadScene('two-suns');
  r.run(1);
  const stars = r.engine.system!.spheres.filter(b => b.albedo === undefined);
  const images = stars.map(sphere => portraitPixels(makePortrait({sphere, id: sphere.id, colour: WHITE}), 23, 0, 0));
  expect(images[0]![264]).not.toBe(images[1]![264]);
  const system = makeSystem({seed: 1, mass: 1, age: 4.6, metals: 0});
  const star = system.bodies.find(b => b.kind === 'star')!;
  const dark = [12, 40].map(mass => {
    Object.assign(star, remnant(mass, 4.6, 0, .5));
    const face = makePortrait({system, id: star.id, colour: WHITE});
    const pixels = portraitPixels(face, 23, 0, 0);
    expect(pixels[264]).toBe(BLACK);
    expect(pixels.some(p => p !== 0 && p !== BLACK)).toBe(true);
    return pixels.filter(p => p === BLACK).length;
  });
  expect(dark[0]!).toBeLessThan(dark[1]!);
});
