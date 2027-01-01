import { afterEach, describe, expect, it, vi } from 'vitest';
import { workerCrew } from '../../../../../../src/engine/run/jobs/crew';
import { GROUND_MAP, fieldsWith, groundOfCell } from '../../../../../../src/engine/run/fields/near';
import { cellMiddle } from '../../../../../../src/engine/run/things/place';
import type { Cell } from '../../../../../../src/engine/run/things/kind';
import { livingScene } from '../../../../../../src/kinds/land/planet/living/example';
import { giveUp, globeOf, held, hold, mapNote, takeMap, waitsForMap } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { keyOf } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { systemFrames } from '../../../../../../src/engine/simulate/worlds/scene';

afterEach(() => { vi.unstubAllGlobals(); });
const empty = {} as never, forget = () => { hold('a', empty); hold('b', empty); };
const world = () => livingScene('wet').spheres[1]!;

describe('the one map of a living planet', () => {
  it('is waited for on the page and nowhere else, and not when it cannot be made', () => {
    const w = world(), land = w.land!; forget();
    expect(waitsForMap(land, w.radiusM)).toBe(false);
    vi.stubGlobal('Worker', class {}); expect(waitsForMap(land, w.radiusM)).toBe(true); expect(mapNote(land, w.radiusM)).toBeNull();
    const solid = () => systemFrames(livingScene('wet')).solid.find(s => s.frame.id.endsWith('/world'))!;
    expect(solid()).toMatchObject({ waits: true }); expect(solid().height).toBeUndefined();
    vi.unstubAllGlobals(); globeOf(land.planet!, w.radiusM); vi.stubGlobal('Worker', class {});
    expect(waitsForMap(land, w.radiusM)).toBe(false); expect(solid().waits).toBeUndefined(); expect(solid().height!([1, 0, 0])).not.toBe(0);
    const other = { ...land, planet: { ...land.planet!, seed: 99 } }; expect(waitsForMap(other, w.radiusM)).toBe(true); giveUp(keyOf(other.planet, w.radiusM)); expect(waitsForMap(other, w.radiusM)).toBe(false);
  });
  it('goes to each worker once, before its next job, and to one that starts later', async () => {
    const w = world(), sent: unknown[][] = [], crew = workerCrew(() => { const got: unknown[] = []; sent.push(got); return { postMessage: (m: unknown) => { got.push(m); }, terminate() {} } as unknown as Worker; }, 2), globe = globeOf(w.land!.planet!, w.radiusM), note = mapNote(w.land!, w.radiusM)!;
    expect(note.globe).toBe(globe);
    const jobs = [crew.run('place', 'cell', 1, 1)]; crew.know!(GROUND_MAP, note.map, note); crew.know!(GROUND_MAP, note.map, note); jobs.push(crew.run('place', 'cell', 2, 1)); const ended = Promise.allSettled(jobs);
    const kinds = sent.map(g => g.map(m => 'topic' in (m as object) ? 'map' : 'job')); expect(kinds).toEqual([['job', 'map'], ['map', 'job']]);
    crew.stop(); expect((await ended).map(e => e.status)).toEqual(['rejected', 'rejected']); forget(); takeMap(note); expect(held(w.land!.planet!, w.radiusM)).toBe(globe);
  });
  it('says where water stands: nothing is placed on the sea floor', () => {
    const w = world(); let sea = 0, dry = 0;
    for (let i = 0; i < 64; i++) {
      const cell = { frame: 'x', at: [i % 6, 8 + i % 16, 8 + (i * 7) % 16], level: 5 } as unknown as Cell, ground = groundOfCell(w.land, w.radiusM, cell), fields = fieldsWith([], ground), dir = cellMiddle(cell, w.radiusM).dir, at = { body: 'world', dir, radiusM: w.radiusM }, h = fields.at('land.relief', at), level = fields.at('water.level', at);
      if (h < 0) { sea++; expect(level).toBe(0); } else if (level === null) dry++; else expect(level).toBe(h);
    }
    expect(sea).toBeGreaterThan(5); expect(dry).toBeGreaterThan(5);
    const plain = livingScene('dry').spheres[1]!, cell = { frame: 'x', at: [0, 8, 8], level: 5 } as unknown as Cell; expect(fieldsWith([], groundOfCell(plain.land, plain.radiusM, cell)).at('water.level', { body: 'world', dir: cellMiddle(cell, plain.radiusM).dir, radiusM: plain.radiusM })).toBeNull();
  });
});
