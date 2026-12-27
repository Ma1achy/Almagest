import { afterEach, describe, expect, it, vi } from 'vitest';
import { workerCrew } from '../../../src/engine/crew';
import { GROUND_MAP, fieldsWith, groundOfCell } from '../../../src/engine/fields/near';
import { cellMiddle } from '../../../src/engine/place';
import type { Cell } from '../../../src/engine/kind';
import { livingScene } from '../../../src/kinds/planet/living/example';
import { giveUp, globeOf, held, hold, keyOf, mapNote, takeMap, waitsForMap } from '../../../src/kinds/planet/living/relief';
import { systemFrames } from '../../../src/engine/body/scene';
import { rig } from '../interface/rig';

afterEach(() => { vi.unstubAllGlobals(); });
const empty = {} as never, forget = () => { hold('a', empty); hold('b', empty); };
const world = () => livingScene('wet').spheres[1]!;

describe('the one map of a living planet', () => {
  it('is waited for on the page and nowhere else, and not when it cannot be made', () => {
    const w = world(), land = w.land!; forget();
    expect(waitsForMap(land, w.radiusM)).toBe(false);   // without workers it is made on the spot
    vi.stubGlobal('Worker', class {}); expect(waitsForMap(land, w.radiusM)).toBe(true); expect(mapNote(land, w.radiusM)).toBeNull();
    const solid = () => systemFrames(livingScene('wet')).solid.find(s => s.frame.id.endsWith('/world'))!;
    expect(solid()).toMatchObject({ waits: true }); expect(solid().height).toBeUndefined();
    vi.unstubAllGlobals(); globeOf(land.planet!, w.radiusM); vi.stubGlobal('Worker', class {});
    expect(waitsForMap(land, w.radiusM)).toBe(false); expect(solid().waits).toBeUndefined(); expect(solid().height!([1, 0, 0])).not.toBe(0);
    const other = { ...land, planet: { ...land.planet!, seed: 99 } }; expect(waitsForMap(other, w.radiusM)).toBe(true); giveUp(keyOf(other.planet, w.radiusM)); expect(waitsForMap(other, w.radiusM)).toBe(false);
  }, 30000);
  it('goes to each worker once, before its next job, and to one that starts later', async () => {
    const w = world(), sent: unknown[][] = [], crew = workerCrew(() => { const got: unknown[] = []; sent.push(got); return { postMessage: (m: unknown) => { got.push(m); }, terminate() {} } as unknown as Worker; }, 2), globe = globeOf(w.land!.planet!, w.radiusM), note = mapNote(w.land!, w.radiusM)!;
    expect(note.globe).toBe(globe);
    const jobs = [crew.run('place', 'cell', 1, 1)]; crew.know!(GROUND_MAP, note.map, note); crew.know!(GROUND_MAP, note.map, note); jobs.push(crew.run('place', 'cell', 2, 1)); const ended = Promise.allSettled(jobs);
    const kinds = sent.map(g => g.map(m => 'topic' in (m as object) ? 'map' : 'job')); expect(kinds).toEqual([['job', 'map'], ['map', 'job']]);
    crew.stop(); expect((await ended).map(e => e.status)).toEqual(['rejected', 'rejected']); forget(); takeMap(note); expect(held(w.land!.planet!, w.radiusM)).toBe(globe);
  }, 30000);
  it('says where water stands: nothing is placed on the sea floor', () => {
    const w = world(); let sea = 0, dry = 0;
    for (let i = 0; i < 64; i++) {
      const cell = { frame: 'x', at: [i % 6, 8 + i % 16, 8 + (i * 7) % 16], level: 5 } as unknown as Cell, ground = groundOfCell(w.land, w.radiusM, cell), fields = fieldsWith([], ground), dir = cellMiddle(cell, w.radiusM).dir, at = { body: 'world', dir, radiusM: w.radiusM }, h = fields.at('land.height', at), level = fields.at('water.level', at);
      if (h < 0) { sea++; expect(level).toBe(0); } else if (level === null) dry++; else expect(level).toBe(h);
    }
    expect(sea).toBeGreaterThan(5); expect(dry).toBeGreaterThan(5);
    const plain = livingScene('dry').spheres[1]!, cell = { frame: 'x', at: [0, 8, 8], level: 5 } as unknown as Cell; expect(fieldsWith([], groundOfCell(plain.land, plain.radiusM, cell)).at('water.level', { body: 'world', dir: cellMiddle(cell, plain.radiusM).dir, radiusM: plain.radiusM })).toBeNull();
  }, 60000);
});
it('one lands only where the heights are known: down to 30 km first, and to the ground when the map is there', () => {
  const w = world(); forget(); vi.stubGlobal('Worker', class {});
  const r = rig(720, 450, 'spiral'), e = r.engine; r.m.attach(e); e.loadScene('wet-world'); r.run(1);
  e.land(20, 30); r.run(40);
  const over = () => e.view() && (e as unknown as { near(): { height: number; s: { radiusM: number } } }).near().height;
  expect(e.trip).toBeNull(); expect(over()).toBeCloseTo(3e4, -1); expect(e.walking).toBe(false); r.run(5); expect(over()).toBeCloseTo(3e4, -1);
  vi.unstubAllGlobals(); globeOf(w.land!.planet!, w.radiusM); vi.stubGlobal('Worker', class {});
  r.run(40); expect(e.mode).toBe('fly'); expect(e.walking).toBe(true); expect(over()).toBeCloseTo(1.7, 2);
  // Another wish takes the place of a landing that waits.
  forget(); const q = rig(720, 450, 'spiral'), f = q.engine; q.m.attach(f); f.loadScene('wet-world'); q.run(1); f.land(0, 0); q.run(40); f.halt();
  vi.unstubAllGlobals(); globeOf(w.land!.planet!, w.radiusM); q.run(20); expect(f.walking).toBe(false);
}, 90000);
