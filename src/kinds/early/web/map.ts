/**
 * The web of matter under the engine's own galaxies: blocks of displaced matter and the haloes that gather it, from the universe's one field and its one list of haloes (src/universe). The old
 * program's own peaks are not used: where its list and the engine's differ, the engine's stands. In a worker; ported by line from cloud/early-universe web_view.py (Region, matter).
 */
import { openCatalogue, placeOf, type Sky } from '../../../universe/catalogue/index';
import { RHO, growth, growth2, radiusOf } from '../../../universe/time/cosmology';
import { clear } from '../../../universe/kernels';
import { pack, region, sample } from '../../../universe/address/field';
import { D2_NOW, pathFor, type HostTile } from '../../../universe/catalogue/hosts';
import { TILE, type Vec3 } from '../../../universe/interface';
import { BLOCK, LEVEL, MARGIN, POINTS, SIDE } from '../view-blocks';
import { between, readEntries, spectrumAt } from '../../../universe/sky/index';
import { ETA_NOW, etaOf } from '../../../universe/time/cosmology';
import { filmRgb } from '../film';

/** Smallest halo that gathers matter: the ladder of the old picture ended there. */
export const LEAST_HALO = 3e11;

/** Radius that holds 200 times the mean matter, in comoving Mpc; and the temperature of its gas, millions of K (cosmology.py r200, t_virial). */
export const edgeOf = (M: number): number => Math.cbrt(3 * M / (800 * Math.PI * RHO));
export function heatOf(M: number, z: number): number { const r = edgeOf(M) / (1 + z), v2 = 4.30091e-9 * M / r * 1e6; return .59 * 1.6726e-27 * v2 / (2 * 1.380649e-23) / 1e6; }

export interface BlockAsk { seed: number; /** Redshift at which it is seen. */ z: number; cell: Vec3 }
export interface BlockMade {
  /** Displacement x, y, z and nothing, 16 bits of `most`, 39 points a side, from three before the block's corner. */ moved: Int16Array<ArrayBuffer>;
  /** Mean and largest displacement, 3 and 3. */ span: Float32Array<ArrayBuffer>;
  /** 12 a halo, from the block's corner: first place and radius; place now and edge; temperature, 0, 0, 0. */ halos: Float32Array<ArrayBuffer>;
}
let open: { seed: number; sky: Sky } | undefined;
/** One universe a worker. Its fields need room for two lines of four parents (30 MB each), or a block's neighbour makes them all again. */
export const held = (seed: number) => open?.seed === seed ? open : open = { seed, sky: openCatalogue({ seed, fieldRoom: 70e6, hostRoom: 12e6 }) };

/** Haloes whose early matter reaches into a box: `corner` and width, Mpc; what each weighs at z, and where it is then. */
export function halosIn(sky: Pick<Sky, 'hosts'>, corner: Vec3, wide: number, z: number): number[][] {
  const D = growth(z), D2 = growth2(z), out: number[][] = [];
  for (let level = 6; level <= LEVEL; level++) {
    const size = TILE * 512 / 2 ** level, reach = 4 * 1.6 * 512 / 2 ** level, lo = corner.map(c => Math.floor((c - reach) / size)), hi = corner.map(c => Math.floor((c + wide + reach) / size));
    for (let a = lo[0]!; a <= hi[0]!; a++) for (let b = lo[1]!; b <= hi[1]!; b++) for (let c = lo[2]!; c <= hi[2]!; c++) {
      const t: HostTile = sky.hosts(level, [a, b, c]);
      for (let i = 0; i < t.count; i++) {
        if (10 ** t.logM[i]! < LEAST_HALO) break; // heaviest first
        const M = z > 0 ? pathFor(t.logM[i]!, t.speed[i]!).mass(z) : 10 ** t.logM[i]!, R = radiusOf(M), first = [0, 0, 0], now = [0, 0, 0];
        if (M < 1e10) continue;
        let d2 = 0;
        for (let q = 0; q < 3; q++) {
          const today = t.corner[q]! + t.at[3 * i + q]! - corner[q]!, p = t.pull[3 * i + q]!, p2 = t.pull2[3 * i + q]!;
          first[q] = today - p - p2 * D2_NOW; now[q] = first[q]! + p * D + p2 * D2;
          const e = Math.max(0, -first[q]!, first[q]! - wide); d2 += e * e;
        }
        if (d2 < R * R) out.push([...first, R, ...now, edgeOf(M), heatOf(M, z), 0, 0, 0]);
      }
    }
  }
  return out.sort((a, b) => b[3]! - a[3]!);
}

export function blockOf({ seed, z, cell }: BlockAsk): BlockMade {
  const { sky } = held(seed), D = growth(z), D2 = growth2(z), corner = cell.map(c => c * BLOCK) as Vec3;
  // The block's level is one finer than the web's finest tiles: made here on what they hold.
  const lo = cell.map(c => c * POINTS - MARGIN) as Vec3, knot = sky.knot(9, cell.map(c => Math.floor(c * BLOCK / TILE)) as Vec3), r = region(seed, LEVEL, lo, SIDE, knot.total, false);
  const f = pack(r.total, lo, SIDE, lo, SIDE); clear();
  const n = SIDE ** 3, d = [0, 1, 2].map(() => new Float32Array(n)), span = new Float32Array(6);
  for (let a = 0; a < 3; a++) {
    const from = f.data[a + 1]!, k = f.scale[a + 1]!, to = d[a]!; let least = Infinity, most = -Infinity;
    for (let x = 0, i = 0; x < SIDE; x++) for (let y = 0; y < SIDE; y++) for (let w = 0; w < SIDE; w++, i++) {
      const v = to[i] = D * from[i]! * k + D2 * sample(knot.tide, a, (lo[0] + x) / 8, (lo[1] + y) / 8, (lo[2] + w) / 8);
      if (v < least) least = v; if (v > most) most = v;
    }
    span[a] = (least + most) / 2; span[a + 3] = Math.max(1e-6, (most - least) / 2 * 1.0001);
  }
  const moved = new Int16Array(4 * n);
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) moved[4 * i + a] = Math.round((d[a]![i]! - span[a]!) / span[a + 3]! * 32767);
  return { moved, span, halos: Float32Array.from(halosIn(sky, corner, BLOCK, z).slice(0, 512).flat()) };
}
/** One Sun's r light, erg/s/Hz (universe/sky/index.ts). */
const SUN = .71 * 3.828e33 / (2.99792458e14 / .6166);
export interface PeopleAsk { seed: number; z: number; at: Vec3; radius: number; /** Only those between two distances along x, Mpc. */ from?: number; to?: number }
/** The engine's own galaxies about a place, 12 numbers each: place, half-light radius (Mpc, comoving); spin axis, 0; light in the old film's three layers, 0. */
export function peopleOf({ seed, z, at, radius, from: low, to: high }: PeopleAsk): { rows: Float32Array<ArrayBuffer> } {
  const place = placeOf(at), e = held(seed).sky.around(place, radius, { etaNow: z > 0 ? etaOf(z) : ETA_NOW, s: 0, origin: place }, LEAST_HALO), from = between({ cell: [0, 0, 0], offset: [0, 0, 0] }, place), seen = readEntries(e, place, 20000).filter(s => { const x = s.at[0] + from[0]; return x >= (low ?? -Infinity) && x < (high ?? Infinity); }), rows = new Float32Array(12 * seen.length);
  seen.forEach((s, i) => {
    const size = Math.max(s.discKpc * (1 - s.ball[4]!) + s.ballKpc * s.ball[4]!, 1e-3) * 1e-3 * (1 + z), rgb = filmRgb(um => spectrumAt(s, um) * SUN * s.fade);
    rows.set([s.at[0] + from[0], s.at[1] + from[1], s.at[2] + from[2], size, ...s.axis, 0, ...rgb, 0], 12 * i);
  });
  return { rows };
}
