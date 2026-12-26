import { it, expect } from 'vitest';
import { KINDS } from '../../../src/kinds/index';
import { livingScene } from '../../../src/photometric/body/living/scenes';
import { systemFrames } from '../../../src/photometric/body/scene';
import { cellsRound, placing, settingsOf, type NearGround, type Placed } from '../../../src/engine/place';
import { Things } from '../../../src/engine/things';
import { convertVector } from '../../../src/core/frames';
import { FramesNow, seen, type Seen, type Entry } from '../../../src/engine/items';
import { flightFrames } from '../../../src/photometric/scene/frames';
import { MILKY_WAY_KPC_PER_UNIT } from '../../../src/photometric/milky-way';
import { cameraFocalPx, defaultCamera } from '../../../src/core/camera';
import { add, dot, turned, unit, type V3 } from '../../../src/ui/travel';
import { place } from '../../body/poses';
import { jobKey } from '../../../src/engine/jobs';
import { scheduler } from 'node:timers/promises';

import { checkCoarse, checkMesh } from './landing-mesh';
import { Residents } from '../../../src/engine/surface/residents';
import { HEAD } from '../../../src/engine/surface/head';
import { layoutsOf, rowValues } from '../../../src/engine/compose';
import { BANDS, device } from './stage';
import type { Made } from '../../../src/engine/kind';

const radiusM = 60;
function landing() {
  const scene = livingScene('wet'), world = scene.spheres.find(s => s.id === 'world')!;
  const system = systemFrames(scene), solid = system.solid.find(s => s.frame.id.endsWith('/world'))!;
  const lon = -170 * Math.PI / 180, up: V3 = [Math.cos(lon), Math.sin(lon), 0];
  const heightM = solid.height!(up), eyeM = up.map(x => x * (world.radiusM + heightM + 1.7)) as V3;
  const ground: NearGround = { body: world.id, frame: solid.ground.id, radiusM: world.radiusM, gravity: world.gravity!, seed: world.land!.seed, land: world.land, eyeM, highM: Math.round(heightM) };
  const toSystem = (v: V3) => convertVector(v, solid.ground, scene.frame) as V3;
  const vertical = toSystem(up), sun = unit(add(scene.spheres[0]!.position, world.position, -1));
  // source: ui/engine.ts land(), heading and dip at touchdown.
  const ahead = turned(unit(add(sun, vertical, -dot(sun, vertical))), vertical, 1.1);
  // source: fit of slab.png gives 354 px focal length at half size.
  const fovYDeg = Math.atan(253 / 708) * 360 / Math.PI;
  const camera = { ...defaultCamera(756, 506), ...place(scene, MILKY_WAY_KPC_PER_UNIT, add(world.position, toSystem(eyeM)), add(ahead, vertical, -.06), vertical, fovYDeg), focalLength_mm: undefined };
  const now = new FramesNow(camera, flightFrames(MILKY_WAY_KPC_PER_UNIT, system), scene.time);
  const things = new Things();
  things.follow(KINDS, scene);
  const active = KINDS.filter(k => things.chosen[k.with ?? k.id]);
  return { scene, ground, things, now, active, focalPx: cameraFocalPx(camera) };
}

it('checks every mesh and resident within 60 m of the wet landing', async () => {
  const { ground, things, now, active, scene, focalPx } = landing();
  const on = active.map(k => k.id), source = placing(KINDS);
  for (const kind of active) {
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
  const nearest = all.find(s => s.entry.kind.id === 'tree' && s.at[2] < 0)!;
  expect(nearest.entry.item.data.form.species).toBe('banana');
  expect(nearest.entry.item.n).toBe(16);
  expect(nearest.entry.cell.at).toEqual([1, 215920, 262143]);
  expect(nearest.originM).toBeCloseTo(2.79, 2);
  const work = new Map<string, { name: string; make: () => Made; entries: Entry[] }>();
  const residents = new Residents(device().dev, all.length, () => 1);
  const pool = residents.pool, before = pool.words;
  const ranges: [number, Uint32Array][] = [];
  const errors: string[] = [];
  const moved = all.find(s => s.entry.kind.id === 'herb' && s.entry.item.pieces!.length > 1)!.entry;
  const put = (entry: Entry) => residents.item(entry, scene.time, BANDS, '')!;
  const original = put({ ...moved, item: { ...moved.item, pieces: moved.item.pieces!.slice(0, 1) } });
  for (const { entry, axes, originM } of all) {
    const { kind, item } = entry;
    expect(Number.isFinite(originM)).toBe(true);
    for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++)
      expect(dot(axes[i]! as V3, axes[j]! as V3), entry.key).toBeCloseTo(Number(i === j), 6);
    expect(item.size ?? 1).toBeGreaterThan(0);
    expect(item.groups!.reduce((n, g) => n + g.count, 0)).toBe(item.pieces!.length);
    try { checkCoarse(entry, pixelM(entry)); } catch (error) { errors.push(String(error)); }
    for (const [name, job] of Object.entries(kind.jobs!)) {
      const input = job.of?.(item.data) ?? item.data, key = jobKey(kind, name, input);
      if (!work.has(key)) work.set(key, { name, make: () => job.run(input), entries: [] });
      work.get(key)!.entries.push(entry);
    }
    if (entry !== moved) put(entry);
  }
  expect(put(moved).piecesAt).not.toBe(original.piecesAt);
  for (const { entry } of all) {
    const r = put(entry), { row, piece } = layoutsOf(entry.kind);
    expect(r.piecesAt % piece.words).toBe(0);
    expect(r.pieces).toBe(entry.item.pieces!.length);
    const values = new Uint32Array(row.words);
    row.write(rowValues(entry.kind, entry.item.data, scene.time, BANDS), values, 0, () => 1);
    const list = new Uint32Array(r.pieces * piece.words);
    entry.item.pieces!.forEach((p, i) => {
      list[i * piece.words] = r.slot * HEAD.words;
      piece.write(entry.kind.piece!.values(p), list, i * piece.words, () => 1);
    });
    ranges.push([r.rowAt, values], [r.piecesAt, list]);
  }
  let worst = 0, where = '';
  expect(new Set(all.map(s => s.entry.kind.id))).toEqual(new Set(['tree', 'herb', 'far-wood']));
  for (const [key, { name, make, entries }] of work) {
    const made = make();
    try {
      const ratio = checkMesh(name, made, entries, pixelM);
      if (ratio > worst) { worst = ratio; where = key; }
    } catch (error) { errors.push(key + ' ' + String(error)); }
    expect(residents.take(key, made), key).toBe(true);
    const r = residents.use(key)!;
    if (r.words) ranges.push([r.wordsAt, made.words]);
    if (r.index) ranges.push([r.indexAt, made.index]);
    await scheduler.yield();
  }
  expect(residents.counts.made).toBe(work.size);
  expect(residents.counts.items).toBe(all.length);
  expect(worst, where).toBeLessThan(2);
  expect(pool.words).not.toBe(before);
  let end = all.length * HEAD.words;
  for (const [at, values] of ranges.sort(([a], [b]) => a - b)) {
    expect(at).toBeGreaterThanOrEqual(end);
    expect(values.every((v, i) => v === pool.words[at + i])).toBe(true);
    end = at + values.length;
  }
  expect(errors).toEqual([]);
}, 300_000);
