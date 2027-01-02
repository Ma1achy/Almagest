import { bedrock, strata } from './strata.ts';
// source: cloud/crags
import { type Vector3, dot, len } from '../../surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../landforms/scene.ts';
import type { HangingRock } from '../hanging.ts';
import type { SiteMaker } from '../site.ts';
import { askAt, cragScene, CRAGS, type CragPlace, type CragScene, told } from './index.ts';

export const isCrag = (id: string): boolean => id.startsWith('crag-') && (CRAGS as readonly string[]).includes(id.slice(5));
const LIFT_M = 60, R = 6.371e6;
const TOPS_M = 4;
export interface CragGround extends SiteMaker {
  scene: CragScene;
  R: number;
  lift: number;
  rock: string;
  topM(xM: number, yM: number, cellM: number): number;
  strata(xM: number, yM: number, zM: number, normal: () => readonly number[], cellM: number): ReturnType<typeof strata>;
}
const places = new Map<string, CragGround>();
export function cragPlace(site: string): CragGround {
  const held = places.get(site);
  if (held) return held;
  const id = site.slice(5) as CragPlace, lift = id === 'lake' ? LIFT_M : 0, ask = <T>(x: number, y: number, f: Parameters<typeof askAt<T>>[3]) => askAt(id, x, y, f), scene = cragScene(id);
  const hangs: HangingRock = { gap: (x, y, z, fp) => ask(x, y, c => c.gap(x, y, z - lift, fp)), scale: 1, R, from: [0, 0], side: 64, range: (x, y) => ask(x, y, c => { const h = c.high(x, y); return h < -1e8 ? [0, 0] as const : [c.ground(x, y, 2) - 8 + lift, h + lift] as const; }) };
  const height = (x: number, y: number, fp: number) => ask(x, y, c => { const h = fp >= TOPS_M ? c.top(x, y, fp) : c.ground(x, y, fp); return (lift ? Math.max(h, 0) : h) + lift; });
  const place: CragGround = { scene, R, lift, hangs, height, rock: bedrock(id),
    topM: (x, y, fp) => ask(x, y, c => c.top(x, y, fp) + lift),
    strata: (x, y, z, normal, cellM) => ask(x, y, c => strata(c, id, x, y, z - lift, normal, cellM)),
    flat(d: Vector3) { const l = len(d); return [dot(d, EAST) * R / l, dot(d, NORTH) * R / l, dot(d, PLACE) > 0]; },
    paint(x, y, z, _steep, fp, o, n) {
      o.rough = 0; o.soil = false; o.closed = 0; o.water = 0; o.warm = 0;
      if (n || (fp >= TOPS_M && z - lift > ask(x, y, c => c.ground(x, y, fp)) + 1)) {
        let N = n; if (!N) { const e = 0.6 * fp, X = -(height(x + e, y, fp) - height(x - e, y, fp)) / (2 * e), Y = -(height(x, y + e, fp) - height(x, y - e, fp)) / (2 * e), l = Math.hypot(X, Y, 1); N = [X / l, Y / l, 1 / l]; }
        const [a, b, k] = N; o.sent.set(ask(x, y, c => { c.paint(x, y, z - lift, a, b, k, fp); return told(c); })); return;
      }
      const q = ask(x, y, c => { c.tint(x, y, fp); return told(c); }); o.sent.set(q.subarray(0, 3)); o.water = q[3]!;
    } };
  places.set(site, place);
  return place;
}
