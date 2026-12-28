// source: cloud/wild-worlds a1f5b459d wild-worlds/grow.ts
import { type Affine, type Scene, type Vector3, along, cross, hash4, mix, noise, sat, scale, smooth, sub, unit } from '../living-ground/kit';
import type { Site } from '../living-ground/place';
import type { Genome } from '../genomes/genome';
import { light as lampsOf } from '../island-ecology/sow';
import type { Glow } from '../island-ecology/world';
import { alive, type Wild } from './record';
import { planted } from './grow';
import type { PlantFrame } from './subject';

export interface Bunch { g: Genome; n: number; fit?: (x: number, y: number, s: ReturnType<Site['at']>) => number; patch?: number; gather?: number; yaw?: number; loose?: number; lean?: [number, number]; size?: [number, number]; glow?: Glow | null; variants?: number; reach?: number; sun?: Vector3 }
export interface Out { eye: Vector3; az: number; fov: number; pix: number; R: number; star: number; clear?: number; seed?: number; told?: (g: Genome, m: Affine, px: number) => void }

export function strew(sc: Scene, site: Site, world: Wild, list: Bunch[], o: Out, frame?: PlantFrame): number {
  if (!alive(world)) return 0;
  const search = frame?.search, focus = frame?.focus;
  const a = o.az * Math.PI / 180, cx = Math.cos(a), cy = Math.sin(a);
  const half = Math.cos(Math.min(3.1, o.fov * Math.PI / 360 * 1.2 + 0.1));
  let count = 0;
  for (const [q, b] of list.entries()) {
    const kind = b.g.id.split('|')[0];
    if (search?.positionsOnly && kind !== search.kind) continue;
    const d = 1 / Math.sqrt(b.n), size = b.g.size, rim = Math.min(o.R, b.reach ?? 1e9, size / (3.4 * o.pix));
    const pt = b.patch ?? 12 * size, variants = b.variants ?? 5;
    const near = focus?.distanceM;
    const clear = near
      ? kind === focus.kind ? 0.9 * near : (size < 0.25 * near ? 0.35 : 0.9) * near + 0.4 * size
      : (o.clear ?? 0.4) + 0.4 * size;
    for (let j = Math.floor((o.eye[1] - rim) / d); j <= (o.eye[1] + rim) / d; j++) {
      for (let i = Math.floor((o.eye[0] - rim) / d); i <= (o.eye[0] + rim) / d; i++) {
        const h = hash4(i, j, 900 + q * 3, site.seed), u = hash4(j, i, 901 + q * 3, site.seed);
        const x = (i + (h & 1023) / 1023) * d, y = (j + (h >>> 10 & 1023) / 1023) * d;
        const ex = x - o.eye[0], ey = y - o.eye[1], r = Math.hypot(ex, ey);
        if (r > rim || r < clear) continue;
        if (r > 5 + 2.5 * size && (ex * cx + ey * cy) / r < half) continue;
        const n = noise(x / pt + q * 5.1, y / pt, q * 2.3, site.seed) + 0.5 * noise(x / pt * 2.7, y / pt * 2.7, q, site.seed);
        const clump = mix(1, smooth(-0.25, 0.45, n), b.gather ?? 0.9);
        const chance = (u & 65535) / 65535, edge = smooth(rim, 0.8 * rim, r);
        if (chance > clump * 1.2 * edge) continue;
        const at = site.at(x, y);
        if (site.water !== undefined && at.z < site.water && !b.fit) continue;
        const k = clump * (b.fit ? Math.min(1.2, b.fit(x, y, at)) : at.soil);
        if (!(chance <= k * edge)) continue;
        const [s0, s1] = b.size ?? [0.4, 1.2];
        const s = mix(s0, s1, ((u >>> 16 & 255) / 255) ** 1.2) * mix(0.75, 1.1, sat(k));
        const yaw = b.yaw !== undefined ? b.yaw + (b.loose ?? 0.2) * (((u >>> 8 & 255) / 255) - 0.5) * 2 : (u % 6283) / 1000;
        const lean = 0.6 + 0.8 * (h >>> 24) / 255;
        const up = unit([-at.gx * 0.3 + (b.lean?.[0] ?? 0) * lean, -at.gy * 0.3 + (b.lean?.[1] ?? 0) * lean, 1]);
        const base: Vector3 = [x, y, at.z - 0.015 * size];
        const m = b.sun ? sheer(base, up, s, yaw) : along(up, [Math.cos(yaw), Math.sin(yaw), 0], base, s);
        if (search && kind === search.kind) search.consider(size, m);
        count++;
        if (search?.positionsOnly) continue;
        const organ = b.g.plant!.organ;
        const px = size * s * Math.max(1, organ.wrap > 0.9 ? 1.8 * organ.L : 1) / (r * o.pix);
        const lv = px > 750 && organ.wrap === 1 ? -1 : px > 240 ? 0 : px > 55 ? 1 : 2;
        const v = (h >>> 20) % (lv === 2 ? 3 : variants);
        const p = planted(sc, b.g, lv, o.star, b.glow ?? null, v, b.sun);
        const t = 0.84 + 0.32 * (h >>> 24) / 255;
        sc.put(p.obj, m, [t * (0.96 + 0.08 * (u & 15) / 15), t, t]);
        o.told?.(b.g, m, px);
        if (b.glow && b.g.plant!.lamp) {
          const few = lv < 1 ? 1 : 4, join = lv < 2 ? 1 : r > 90 ? 6 : 3;
          if (h % join === 0) lampsOf(sc, p.g, m, b.glow, b.g.plant!.lamp * join, few);
        }
      }
    }
  }
  return count;
}

const sheer = (p: Vector3, up: Vector3, s: number, turn: number): Affine => { const c = Math.cos(turn), q = Math.sin(turn), x: Vector3 = unit(sub([c, q, 0], scale(up, up[0] * c + up[1] * q))), y = cross(up, x); return [x[0] * s, y[0] * s, up[0] * s, p[0], x[1] * s, y[1] * s, up[1] * s, p[1], x[2] * s, y[2] * s, up[2] * s, p[2]]; };
