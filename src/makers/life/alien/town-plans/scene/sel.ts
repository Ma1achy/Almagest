// source: cloud/other-peoples f08aa4ddc other-peoples/scene-latch.ts
import { Mesh, Rand, type Scene, TAU, type Vector3, hash4, mix, noise, scale, smooth, unit } from '../../living-ground/kit.ts';
import { leafColour } from '../../living-ground/light.ts';
import type { Site } from '../../living-ground/place.ts';
import { flora } from '../../island-ecology/isle.ts';
import { forest } from '../../island-ecology/forest.ts';
import { world } from '../../island-ecology/world.ts';
import { spar } from '../../island-ecology/worlds.ts';

export const selSite = (f: (x: number, y: number) => number): Site => ({
  seed: 77,
  cover: 0,
  at: (x, y) => {
    const e = 0.3;
    return {
      z: f(x, y),
      gx: (f(x + e, y) - f(x - e, y)) / (2 * e),
      gy: (f(x, y + e) - f(x, y - e)) / (2 * e),
      T: 7,
      wet: 0.36,
      soil: 0.75,
    };
  },
});

export function sel(
  sc: Scene,
  site: Site & { worn?: (x: number, y: number) => number },
  o: { eye: Vector3; az: number; fov: number; reach?: number; spars?: number; keep?: (x: number, y: number) => boolean },
): void {
  const w = world('sel', { imaginedLife: true });
  const F = flora(w);
  const gold = leafColour({ chl: 7, car: 14, ant: 3, brown: 0.32 }, F.star).refl;
  const bare = (x: number, y: number) => site.worn?.(x, y) ?? 0;
  const ok = (x: number, y: number) => bare(x, y) < 0.35 && (o.keep?.(x, y) ?? true);
  const thin: Site = {
    ...site,
    at: (x, y) => {
      const p = site.at(x, y);
      return bare(x, y) > 0.3 ? { ...p, wet: 0.02, soil: 0.3 } : p;
    },
  };
  forest(sc, {
    w, F, site: thin, eye: o.eye, az: o.az, fov: o.fov,
    pix: 2 * Math.tan(o.fov * Math.PI / 360) / 1600, err: 1, reach: o.reach ?? 300,
    glow: null, giants: false, small: [], slings: 0, vines: 0,
    floorKinds: ['fescue', 'feathergrass', 'moss'], herbs: 0.8,
    green: scale(gold, 0.62), soil: [0.20, 0.155, 0.11], litter: 0.2, stones: 0.2,
    plants: [], keep: q => ok(q.x, q.y),
  });
  const clear = sc.material('spar', () => ({ kind: 6, refl: [0.72, 0.74, 0.74], tran: [1.5, 0.75, 0.55], rough: 0.2, bump: 1, spot: 0.05 }));
  const milky = sc.material('spar old', () => ({ kind: 6, refl: [0.56, 0.55, 0.52], tran: [3.2, 2.6, 2.6], rough: 0.45, bump: 2.5, spot: 0.42 }));
  const R = new Rand(8);
  const bunch = (old: boolean, far: boolean) => {
    const M = new Mesh();
    const n = far ? 5 : old ? 9 : 14;
    for (let i = 0; i < n; i++) {
      const a = R.u() * TAU;
      const t = 0.12 + 0.62 * R.u() ** 0.8;
      const fallen = old && R.u() < 0.35;
      const L = (0.30 + 0.75 * R.u() ** 1.7) * (i ? 0.75 : 1.2);
      const d = fallen ? unit([Math.cos(a), Math.sin(a), 0.1]) : unit([Math.cos(a) * t, Math.sin(a) * t, 1]);
      const q = 0.12 * Math.sqrt(R.u());
      const base: Vector3 = fallen ? [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.03] : [q * Math.cos(a), q * Math.sin(a), 0];
      spar(M, base, d, L, L * mix(0.035, 0.07, R.u()), old || R.u() < 0.2 ? milky : clear, R);
    }
    return sc.single(M);
  };
  const near = Array.from({ length: 6 }, (_, i) => bunch(i % 3 === 2, false));
  const far = Array.from({ length: 4 }, (_, i) => bunch(i % 3 === 2, true));
  for (const [d, k0, k1, rim] of [[7.0, 0.9, 2.6, 400], [2.6, 0.4, 1.1, 130]] as const) {
    for (let j = Math.floor((o.eye[1] - rim) / d); j <= (o.eye[1] + rim) / d; j++) {
      for (let i = Math.floor((o.eye[0] - rim) / d); i <= (o.eye[0] + rim) / d; i++) {
        const h = hash4(i, j, d * 10 | 0, 41);
        const x = (i + (h & 1023) / 1023) * d;
        const y = (j + (h >>> 10 & 1023) / 1023) * d;
        const r = Math.hypot(x - o.eye[0], y - o.eye[1]);
        if (r > rim || r < 2.5 + k1 || !ok(x, y) || !ok(x + 1, y) || !ok(x - 1, y) || Math.hypot(x, y * 1.4) < 27) continue;
        if ((h >>> 20 & 255) / 255 > smooth(-0.45, 0.45, noise(x / 38, y / 38, 2, 5)) * 0.9 * (o.spars ?? 1)) continue;
        const s = mix(k0, k1, ((h >>> 12 & 255) / 255) ** 2.2);
        const a = (h & 4095) / 4095 * TAU;
        const l = r > 45 * s ? far : near;
        sc.put(l[h % l.length]!, [
          Math.cos(a) * s, -Math.sin(a) * s, 0, x,
          Math.sin(a) * s, Math.cos(a) * s, 0, y,
          0, 0, s, site.at(x, y).z - 0.03 * s,
        ]);
      }
    }
  }
}

export const looks = (eye: Vector3, az: number, el: number): Vector3 => {
  const a = az * Math.PI / 180;
  const e = el * Math.PI / 180;
  return [eye[0] + Math.cos(a) * Math.cos(e), eye[1] + Math.sin(a) * Math.cos(e), eye[2] + Math.sin(e)];
};
