import { expect, it } from 'vitest';
import { finestLevel } from '../../../../../src/core/math/geometry/cube';
import { geologyOf, inWorker, oldWorld } from '../../../../../src/makers/land/planet-sites/made/index';
import { groundHeight, world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { LAND_VIEWS, landScene } from '../../../../../src/kinds/land/planet/land/views';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';

function stands(scene: ReturnType<typeof landScene>, bare = false): number {
  const w = scene.spheres[1]!, p = scene.look!.eye.map((x, i) => x - w.position[i]!) as Vector3, far = Math.hypot(...p), land = w.land!, g = geologyOf(land.made!);
  const over = far - w.radiusM - groundHeight(world(bare && g ? { ...land, made: { geology: g.geology, cells: g.cells } } : land, w.radiusM), finestLevel(w.radiusM))(p.map(x => x / far) as Vector3);
  return over;
}

const HIGHEST = 1e5, CLEAR = 2000, places = LAND_VIEWS.filter(v => geologyOf(v.made) && Math.hypot(...v.eye) - oldWorld(v.made).R < HIGHEST), planets = [...new Set(places.map(v => { const g = geologyOf(v.made)!; return `${g.geology} ${g.cells}`; }))];

const ranges = Object.keys(import.meta.glob('./parts/views/terra/*.test.ts')).map(path => path.slice('./parts/views/terra/'.length, -'.test.ts'.length));

export function checkViews(planet: string, first?: string): void {
  if (planet === 'terra' && !first) {
    it('stands each old view over its ground, where the page itself asks for it', () => {
      for (const v of LAND_VIEWS) if (!inWorker(v)) expect(stands(landScene(v)), v.id).toBeGreaterThan(1);
    });
    it('has a file for every geology with old views', () => {
      const files = Object.keys(import.meta.glob('./parts/views/*.test.ts')).map(path => path.slice('./parts/views/'.length, -'.test.ts'.length));
      expect(files.sort()).toEqual([...new Set(places.map(v => geologyOf(v.made)!.geology))].sort());
      const terra = places.filter(v => geologyOf(v.made)!.geology === 'terra');
      for (const id of ranges) expect(terra.findIndex(v => v.id === id), id).toBeGreaterThan(0);
    });
  }
  const part = first ? ` from ${first}` : '';
  it.each(planets.filter(name => name.startsWith(planet + ' ')))(`stands the old views of the planet %s over its ground${part}`, name => {
    const views = places.filter(v => {
      const g = geologyOf(v.made)!;
      return `${g.geology} ${g.cells}` === name;
    });
    const start = first ? views.findIndex(v => v.id === first) : 0;
    const next = views.findIndex((v, i) => planet === 'terra' && i > start && ranges.includes(v.id));
    expect(start).toBeGreaterThanOrEqual(0);
    const nearby = views.slice(start, next < 0 ? views.length : next)
      .map(v => ({ id: v.id, scene: landScene(v) }))
      .filter(({ scene }) => !(stands(scene, true) > CLEAR));
    for (const { id, scene } of nearby) expect(stands(scene), id).toBeGreaterThan(1);
  }, 900000);
}
