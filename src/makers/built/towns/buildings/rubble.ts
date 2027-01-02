// source: cloud/buildings 18d744f11 buildings/views.ts rubble
import { Rand, smooth } from '../ground/kit';
import type { Kind } from '../architecture/buildings/kinds';
import type { Hands } from '../architecture/buildings/solid';
import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import { plotPoint } from './footprint';
import type { Foundation } from './foundation';
import type { Fate } from '../architecture/buildings/house/age';

export function rubble(H: Pick<Hands, 'block'>, K: Kind, f: Fate, _z: number): void {
  if (f.years < 90) return; const r = new Rand(K.seed + 5);
  for (const W of K.wings) {
    const c = Math.cos(W.turn ?? 0), s = Math.sin(W.turn ?? 0), top = W.storeys.reduce((a, b) => a + b, 0);
    const P = (u: number, v: number): [number, number] => [W.at[0] + c * u - s * v, W.at[1] + s * u + c * v];
    for (let side = 0; side < 4; side++) {
      if (W.skip?.includes(side)) continue; const L = side % 2 ? W.d : W.w;
      for (let i = 0; i < L * 5; i++) {
        const t = r.u(), u = side === 0 ? t * L : side === 1 ? W.w : side === 2 ? t * L : 0, v = side === 0 ? 0 : side === 2 ? W.d : t * L;
        const q = P(u, v), lost = top - Math.min(top, f.head(q[0], q[1], top, W.wall.t, 0));
        if (r.u() > lost / 9 * (1 - 0.5 * f.robbed)) continue;
        const out = (r.u() - 0.35) * 2.8 + (r.u() < 0.2 ? 2 * r.u() : 0);
        const sx = side === 0 ? 0 : side === 1 ? 1 : side === 2 ? 0 : -1, sy = side === 0 ? -1 : side === 2 ? 1 : 0;
        const p = P(u + sx * out, v + sy * out), b = 0.10 + 0.22 * r.u() ** 2;
        const z = b * (0.35 - 0.7 * smooth(150, 900, f.years) * r.u()) + 0.12 * Math.max(0, 1 - Math.abs(out) / 1.5) * Math.min(1, lost / 4);
        H.block([p[0], p[1], z], [b * (0.8 + 0.7 * r.u()), b * (0.7 + 0.5 * r.u()), b * 0.7], r.u() < 0.35 ? 'ashlar' : 'rubble',
          { x: [Math.cos(i), Math.sin(i), 0.3 * (r.u() - 0.5)], rough: 0.22, bevel: b * 0.25 });
      }
    }
  }
}

export type Stone = Parameters<Hands['block']>;

export function fallenStones(kind: Kind, decay: Fate, ground?: Foundation): Answer<Stone[]> {
  const stones: Stone[] = [];
  rubble({ block: (...stone) => stones.push(stone) }, kind, decay, 0);
  if (ground) {
    for (const [point] of stones) {
      const sample = ground.heightAt(...plotPoint(ground.frame, point[0], point[1]));
      if (!sample.ok) return sample;
      point[2] += sample.value - ground.frame.originM[2];
    }
  }
  return succeeded(stones);
}
