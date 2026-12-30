import { failed, succeeded, type Result } from '../../../../core/result';
import { mix, noise } from '../living-ground/kit';
import { Mesh, Scene } from '../living-ground/kit';
import { grow, materials } from '../genomes/plant';
import { hide, build, pose } from '../genomes/beast';
import { butte, skin, tower } from '../habitats/solids';
import { pools, type Stairs } from '../habitats/stairs';
import { fauna } from '../island-ecology/herd';
import { body, isles } from '../island-ecology/islands';
import { net } from '../island-ecology/net';
import { homeOf, kinds } from '../island-ecology/sow';
import { formOf, type FormName } from './forms';
import type { StrangeWorld } from './record';

export const SHAPE_LEVELS = 3;
export type ShapeFault = { readonly kind: 'not-grown'; readonly form: FormName; readonly why: string } | { readonly kind: 'no-solid'; readonly form: FormName };

// source: ESTIMATE, cells across a unit solid and across a patch of ground, by level
const SOLID_CELLS = [8, 24, 64] as const, ISLE_CELLS = [16, 40, 96] as const, PATCH_CELLS = [32, 96, 240] as const, PATCH_M = 60;

export function stairsOf(w: StrangeWorld, sizeM: number, hotC: number): Stairs {
  const seed = w.seed;
  return { size: sizeM, seed, hot: hotC, air: w.T, run: (x, y) => Math.hypot(x, y - PATCH_M) + sizeM * noise(x / (5 * sizeM), y / (5 * sizeM), 1, seed),
    slope: (x, y) => 0.088 * mix(y, 30 * Math.tanh(y / 30), 0.5) + noise(x / (6 * sizeM), y / (6 * sizeM), 1, seed) };
}

function terrace(stairs: Stairs, cells: number): Mesh {
  const M = new Mesh(), cell = PATCH_M / cells;
  for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++) {
    const x = i * cell - PATCH_M / 2, y = j * cell - PATCH_M / 2;
    M.vert([x, y, pools(stairs, x, y, cell).z], [0, 0, 1], i / cells, j / cells);
  }
  const row = cells + 1;
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const a = j * row + i;
    M.tri(a, a + 1, a + row + 1, 0);
    M.tri(a, a + row + 1, a + row, 0);
  }
  return M;
}

/** The mesh of one of a world's forms, unit size for stacks, metres for the rest; the finer the level, the nearer. */
export function shapeOf(w: StrangeWorld, form: FormName, variant: number, level: number): Result<Mesh, ShapeFault> {
  const grown = formOf(w, form), lv = Math.max(0, Math.min(SHAPE_LEVELS - 1, Math.floor(level)));
  if (!grown.grows) return failed({ kind: 'not-grown', form, why: grown.why.join('; ') });
  const n = grown.numbers;
  switch (form) {
    case 'sea-stacks': {
      const tall = n.heightM! / n.radiusM!;
      const solid = w.rock === 'forsterite' || w.rock === 'quartz' ? butte(w.seed + 17 * variant + 3, 0.5 * tall) : tower(w.seed + 31 * variant + 5, tall);
      return succeeded(skin(`strange-${w.seed}-${variant}`, solid, SOLID_CELLS[lv]!, 0));
    }
    case 'terraces': return succeeded(terrace(stairsOf(w, n.sizeM!, n.hotC!), PATCH_CELLS[lv]!));
    case 'hanging-isles': {
      const all = isles(w, -6000, -6000, 6000, 6000, 40), isle = all[variant % Math.max(1, all.length)];
      if (!isle) return failed({ kind: 'no-solid', form });
      const B = body(isle), cell = (B.hi[0] - B.lo[0]) / ISLE_CELLS[lv]!;
      return succeeded(net(B.f, { lo: B.lo, hi: B.hi, cell, steep: 1.5, rough: B.rough, mat: 0 }));
    }
    case 'fungus-wood':
    case 'glow':
    case 'buttress-forest': {
      const g = kinds(w, variant + 1, k => form === 'fungus-wood' ? k.plant!.organ.gills > 0 : form === 'glow' ? k.plant!.lamp > 0 : k.plant!.organ.gills === 0)[variant];
      if (!g) return failed({ kind: 'no-solid', form });
      return succeeded(grow(g, materials(new Scene(), g, w.star.teffK, null), 2 - lv).M);
    }
    case 'herds':
    case 'flyers': {
      const g = form === 'herds' ? fauna(w, 'walk', variant + 1)[variant] : fauna(w, 'glide', variant + 1)[variant] ?? fauna(w, 'drift', variant + 1)[variant];
      if (!g) return failed({ kind: 'no-solid', form });
      const sc = new Scene();
      return succeeded(build(sc, g, pose(g, homeOf(w), 0, { move: 0 }), hide(sc, g, null), g.size / SOLID_CELLS[lv]! / 2));
    }
    case 'sky-giant': return failed({ kind: 'no-solid', form });
  }
}
