import type { AnyKind, Cell } from '../../../src/engine/run/things/kind';
import { placing, settingsOf, type NearGround, type Placed } from '../../../src/engine/run/things/place';
import type { KindScene } from '../../../src/engine/run/things/scene';
import { onSite } from '../../../src/engine/run/things/scene';
import { twoSuns } from '../../../src/engine/simulate/worlds/scene';

export function benchWorld() {
  const scene = twoSuns(), world = scene.spheres.find(s => s.id === 'world')!;
  scene.frame = { ...scene.frame, id: 'bench' };
  delete world.land;
  delete world.air;
  scene.spheres = [scene.spheres[0]!, world];
  scene.detailed = 1;
  return scene;
}

export function sample(k: AnyKind, scenes: readonly KindScene[], seed: number, at?: string) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Use an unsigned 32-bit seed');
  const site = scenes.find(s => s.name === at);
  if (at && !site) {
    const parts = at.split('|'), [frame, level, coords, layer, id, n] = parts;
    if (parts.length !== 6 || !frame || id !== k.id || ![level, layer, n].every(v => /^\d+$/.test(v!)) || !/^\d+,\d+,\d+$/.test(coords!))
      throw Error('Give the scene name or an item address, frame|level|face,x,y|layer|kind|number');
    const cell: Cell = { frame, level: Number(level), at: coords!.split(',').map(Number) as [number, number, number], layer: Number(layer) };
    if (!k.place?.layers[cell.layer!] || cell.level > 24 || cell.at[0] > 5 || cell.at.slice(1).some(i => i >= 2 ** cell.level))
      throw Error('This cell or layer is outside the kind’s ground');
    const world = benchWorld().spheres[1]!;
    const ground: NearGround = { seed, body: world.id, frame, radiusM: world.radiusM, gravity: world.gravity!, eyeM: [0, 0, 0] };
    const result = placing([k]).jobs!.cell!.run({ kind: k.id, ground, cell, settings: settingsOf(k), on: [k.id] }) as Placed;
    const item = result.items.find(i => i.n === Number(n));
    if (!item) throw Error('No such item on the flat test ground at this seed');
    const heightM = Math.hypot(...item.place.offset) - world.radiusM;
    return { item: { ...item, place: onSite(item.n, [0, 0, heightM], item.data).place }, source: at + ' on flat test ground' };
  }
  const examples = (site ? [site] : scenes).filter(s => s.items.length > 0);
  if (!examples.length) throw Error('Example not in yet');
  const scene = examples[seed % examples.length]!;
  const item = scene.items[Math.floor(seed / examples.length) % scene.items.length]!;
  return { item, source: `Example · ${scene.name} · item ${item.n}` };
}
