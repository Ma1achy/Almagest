import { it, expect } from 'vitest';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { livingScene } from '../../../../../src/kinds/land/planet/living/example';
import { systemFrames } from '../../../../../src/engine/simulate/worlds/scene';
import { cellsRound, placing, settingsOf, type NearGround, type Placed } from '../../../../../src/engine/run/things/place';
import { Things } from '../../../../../src/engine/run/things/index';
import { convertVector } from '../../../../../src/core/physics/frames/coordinates';
import { FramesNow } from '../../../../../src/engine/render/camera/flight/frames-now';
import { seen, type Seen, type Entry } from '../../../../../src/engine/run/things/items';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { MILKY_WAY_KPC_PER_UNIT } from '../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { cameraFocalPx, defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { add, dot, turned, unit, type Vector3 } from '../../../../../src/ui/flight/travel';
import { place } from '../../../../body/poses';
import { jobKey } from '../../../../../src/engine/run/jobs/queue';
import { scheduler } from 'node:timers/promises';
import { checkCoarse, checkMesh } from './mesh';
import type { Made } from '../../../../../src/makers/shared/records/things';

const radiusM = 60;
export function landing() {
  const scene = livingScene('wet'), world = scene.spheres.find(s => s.id === 'world')!;
  const system = systemFrames(scene), solid = system.solid.find(s => s.frame.id.endsWith('/world'))!;
  const lon = -170 * Math.PI / 180, up: Vector3 = [Math.cos(lon), Math.sin(lon), 0];
  const heightM = solid.height!(up), eyeM = up.map(x => x * (world.radiusM + heightM + 1.7)) as Vector3;
  const ground: NearGround = { body: world.id, frame: solid.ground.id, radiusM: world.radiusM, gravity: world.gravity!, seed: world.land!.seed, land: world.land, eyeM, highM: Math.round(heightM) };
  const toSystem = (v: Vector3) => convertVector(v, solid.ground, scene.frame) as Vector3;
  const vertical = toSystem(up), sun = unit(add(scene.spheres[0]!.position, world.position, -1));
  const ahead = turned(unit(add(sun, vertical, -dot(sun, vertical))), vertical, 1.1);
  // source: fit of slab.png gives 354 px focal length at half size.
  const fovYDeg = Math.atan(253 / 708) * 360 / Math.PI;
  const camera = { ...defaultCamera(756, 506), ...place(scene, MILKY_WAY_KPC_PER_UNIT, add(world.position, toSystem(eyeM)), add(ahead, vertical, -.06), vertical, fovYDeg), focalLength_mm: undefined };
  const now = new FramesNow(camera, flightFrames(MILKY_WAY_KPC_PER_UNIT, system), scene.time);
  const things = new Things();
  things.follow(WORLD_KINDS, scene);
  const active = WORLD_KINDS.filter(k => things.chosen[k.with ?? k.id]);
  return { scene, ground, things, now, active, focalPx: cameraFocalPx(camera) };
}

const kinds = ['tree', 'herb', 'far-wood'] as const;

export function scan(subject: typeof kinds[number]): void {
  it(`checks every mesh within 60 m of the wet landing > ${subject}`, async () => {
    const files = Object.keys(import.meta.glob('./parts/scan/*.test.ts'));
    expect(files.sort()).toEqual(kinds.map(id => `./parts/scan/${id}.test.ts`).sort());
    const { ground, things, now, active, focalPx } = landing();
    const on = active.map(k => k.id), source = placing(WORLD_KINDS);
    const otherParts = new Set<string>(kinds.filter(id => id !== subject));
    for (const kind of active) {
      if (otherParts.has(kind.id)) continue;
      const settings = settingsOf(kind, things.chosen[kind.with ?? kind.id]);
      if (!kind.place || settings.amount === 0) continue;
      for (const [layer, l] of kind.place.layers.entries()) {
        const cells = cellsRound(ground, l.cellM, Math.min(l.reachM, radiusM + l.cellM));
        for (const at of cells) {
          const cell = { ...at, layer };
          const result = source.jobs!.cell!.run({ kind: kind.id, cell, ground: { ...ground, eyeM: [0, 0, 0], highM: undefined }, settings, on }) as Placed;
          things.index.put(cell, kind, result.items);
          await scheduler.yield();
        }
      }
    }
    const all: Seen[] = Array.from(things.index.all(), entry => seen(entry, now)!).filter(s => s.distM <= radiusM).sort((a, b) => a.originM - b.originM);
    const pixels = new Map(all.map(s => [s.entry, (s.originM + s.entry.reachM) / focalPx]));
    const pixelM = (entry: Entry) => pixels.get(entry)!;
    expect(new Set(all.map(s => s.entry.kind.id))).toEqual(new Set([subject]));
    if (subject === 'tree') {
      const nearest = all.find(s => s.at[2] < 0)!;
      expect(nearest.originM).toBeLessThan(radiusM);
    }
    const work = new Map<string, { name: string; make: () => Made; entries: Entry[] }>();
    const errors: string[] = [];
    for (const { entry, axes, originM } of all) {
      const { kind, item } = entry;
      expect(Number.isFinite(originM)).toBe(true);
      for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++)
        expect(dot(axes[i]! as Vector3, axes[j]! as Vector3), entry.key).toBeCloseTo(Number(i === j), 6);
      expect(item.size ?? 1).toBeGreaterThan(0);
      expect(item.groups!.reduce((n, g) => n + g.count, 0)).toBe(item.pieces!.length);
      try { checkCoarse(entry, pixelM(entry)); } catch (error) { errors.push(String(error)); }
      for (const [name, job] of Object.entries(kind.jobs!)) {
        const input = job.of?.(item.data) ?? item.data, key = jobKey(kind, name, input);
        if (!work.has(key)) work.set(key, { name, make: () => job.run(input), entries: [] });
        work.get(key)!.entries.push(entry);
      }
    }
    let worst = 0, where = '';
    for (const [key, { name, make, entries }] of work) {
      const made = make();
      try {
        const ratio = checkMesh(name, made, entries, pixelM);
        if (ratio > worst) { worst = ratio; where = key; }
      } catch (error) { errors.push(key + ' ' + String(error)); }
      await scheduler.yield();
    }
    expect(worst, where).toBeLessThan(2);
    expect(errors).toEqual([]);
  });
}
