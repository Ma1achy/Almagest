// source: cloud/buildings 18d744f11 living-ground/place.ts
import { type Kit, type Tree, ready, tree } from '../../../life/flora/growth/tree';
import { type Draw, type Stem, grown, sharedForm, treeDistanceM } from '../../../life/flora/places/place';
import { grownFor } from '../../../life/flora/sites/wood';
import type { Scene } from '../../../life/flora/growth/kit';
import { UNIT, type Vector3, mul, noise, spin } from './kit';
import { crown } from './crown';
import { pose } from './plants/pose';
import { shear } from './plants/sway';

type Share = [level: number, from: number, to: number];

function shares(distanceM: number, o: Draw): Share[] {
  const [a, b, c, d = 480] = o.near ?? [18, 66, 145];
  let level = 0;
  for (const edge of [a, b, c, d]) {
    if (o.blend) {
      const t = (distanceM / edge - 1 + 0.16) / (2 * 0.16);
      if (t > 0 && t < 1) return [[level, 0, 1 - t], [level + 1, 1 - t, 1]];
    }
    if (distanceM < edge) break;
    level++;
  }
  return [[level, 0, 1]];
}

export function draw(scene: Scene, stems: Stem[], o: Draw) {
  const kits = new Map<string, Kit>(), trees = new Map<string, Tree>(), crowns = new Map<string, number>();
  const n = [0, 0, 0, 0, 0], tris = [0, 0, 0, 0];
  for (const s of stems) {
    const x = s.x - o.eye[0], y = s.y - o.eye[1], z = s.z + s.S.H * 0.3 - o.eye[2];
    const distanceM = treeDistanceM(s, Math.hypot(x, y, z), Math.hypot(x, y), o.blend);
    const look = o.looks?.(s) ?? o.look ?? {}, species = s.S.name + JSON.stringify(look);
    let kit = kits.get(species);
    if (!kit) {
      kit = ready(scene, s.S, look);
      kits.set(species, kit);
    }
    for (const [level, from, to] of shares(distanceM, o)) {
      n[level]!++;
      const wind = o.wind;
      if (level === 0 && !o.blend) {
        const { E } = grownFor(s, o.browse, true, o.place), skeleton = grown(s.S, E);
        const bent = wind && pose(s.S, skeleton, E, wind.at, s.x, s.y, wind.t);
        const fineM = distanceM < 14 && !s.bush ? o.fine ?? 0.012 : 0;
        const individual = tree(kit, E, 0, fineM, 3.5, skeleton, bent);
        scene.put(individual.obj, [1, 0, 0, s.x, 0, 1, 0, s.y, 0, 0, 1, s.z - 0.05]);
        tris[0]! += individual.tris;
        continue;
      }
      const { ag, cr, dead, v, E, f } = sharedForm(s, level, o);
      const key = [s.S.name, ag, cr, v, dead, JSON.stringify(kit.look)].join('/');
      const transform = mul([f, 0, 0, s.x, 0, f, 0, s.y, 0, 0, f, s.z - 0.05], spin(s.yaw));
      if (wind) {
        const [dx, dy] = shear(s.S, s.S.D * s.age, s.S.H * Math.min(1, s.age ** 0.5), wind.at, s.x, s.y, wind.t);
        transform[2]! += dx;
        transform[6]! += dy;
      }
      const light = 0.80 + 0.40 * ((s.id >>> 7) & 255) / 255 + 0.12 * noise(s.x / 60, s.y / 60, 4, 19);
      const yellow = ((s.id >>> 15) & 255) / 255;
      const tint: Vector3 = [light * (0.88 + 0.30 * yellow), light, light * (1.08 - 0.22 * yellow)];
      if (level >= 3 && s.S.form !== 'column') {
        const fine = level === 3 && !s.bush, name = key + (fine ? '/64' : '');
        let id = crowns.get(name);
        if (id === undefined) {
          const cells = s.bush ? 12 : fine ? 64 : s.S.H > 26 ? 48 : s.S.H > 15 ? 32 : 20;
          scene.vol.push(crown(kit, s.S, E, cells));
          id = scene.object([{ vol: scene.vol.length - 1, m: UNIT }]);
          crowns.set(name, id);
        }
        scene.put(id, transform, tint, [from, to]);
      } else {
        const detail = Math.min(level, 2), name = detail + '/' + key;
        let shared = trees.get(name);
        if (!shared) {
          shared = tree(kit, E, detail, 0, 4, grown(s.S, E));
          trees.set(name, shared);
        }
        scene.put(shared.obj, transform, tint, [from, to]);
        tris[detail]! += shared.tris;
      }
    }
  }
  return { n, tris, kinds: trees.size + crowns.size };
}
