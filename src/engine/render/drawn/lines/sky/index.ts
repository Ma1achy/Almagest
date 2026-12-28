import type { Params } from '../params';
import type { CompanionPick } from '../parts';
import { Draws } from '../rng';
import { Stream } from '../galaxy/streams';
import { SKY_RMAX, SKY_RMIN, R_FG } from '../camera';
import type { DrawingsMeta } from '../variation';
import type { VectorAtlas } from '../vector';

const f = Math.fround;

export const SKY_SHEETS = [
  'whole',
  'env',
  'companions',
  'arms',
] as const satisfies readonly VectorAtlas[];

export const FG_NEAR = 3;
export const FG_FAR = 26;

export const SKY_BG_MAX = 6000;
export const SKY_FG_MAX = 2500;

export const SKY_NP_MIN = 10;
export const SKY_NP_MAX = 150;
export const SKY_LENS_EXTRA = 3;
export const SKY_LENS_SIDE = 3;
export const LENS_CENTRAL_MIN = 0.12;

// source: docs/research/deep-field-stars-lensing.md
export const LIT_DISC_MAX = 1.6;
export const LIT_PAIRED = 0.45;
export const LIT_PAIR_R = 9;
export const LIT_GALAXIES_PER_STAR = 40;
export const LIT_RMAX = 400;
export const LIT_BG_GAIN = 2.5;
export const LIT_SPIKE_SLOTS = 9;
export const LIT_SPIKE_W = 1.3;
export const LIT_SPIKE_LEN = 0.5;
export const LIT_SPIKE_SHORT = 0.45;
export const LIT_SPIKE_TILE = 18;
export const LIT_DOT_FILL = 0.55;
export const LIT_DRAWN_MIN = 6;
export const LIT_DEPTH_EXP = 4;

export interface BgGalaxy {
  w: [number, number, number];
  n: [number, number, number];
  item: number;
  rad: number;
  spin: number;
  na: number;
  bulge: number;
  tint?: number;
  disc?: number;
}

export interface FgStar {
  w: [number, number, number];
  tile: number;
  size: number;
  rot: number;
  tint?: number;
}

export interface SkyCatalogue {
  bg: BgGalaxy[];
  fg: FgStar[];
  companions: CompanionPick[];
}

export const SkyKind = { spiral: 0, smooth: 1, irregular: 2 } as const;

export function skyKinds(meta: DrawingsMeta): number[] {
  const out: number[] = [];
  for (const sheet of SKY_SHEETS) {
    const v = meta.vectors?.[sheet];
    for (let i = 0; i < (v?.n ?? 0); i++) {
      const t = (sheet === 'whole' ? v?.type?.[i] : undefined) ?? '';
      const k = sheet === 'env' ? (v?.kind?.[i] ?? '') : '';
      out.push(
        sheet === 'arms' || k === 'disc' || t.startsWith('edge-on') || /spiral|flocculent/.test(t)
          ? SkyKind.spiral
          : t.startsWith('smooth') || k === 'halo'
            ? SkyKind.smooth
            : SkyKind.irregular,
      );
    }
  }
  return out;
}

export function skyCounts(P: Params): { bg: number; fg: number; companions: number } {
  const bg = P.field > 0.02 ? Math.min(SKY_BG_MAX, Math.round((P.field * 26) / 0.0145)) : 0;
  let fg =
    P.fgstars > 0.02
      ? Math.min(SKY_FG_MAX, Math.round((P.fgstars * 7 * (P.depthAuto > 0 ? 4 : 1)) / 0.021))
      : 0;
  const lit = P.skyAuto > 0 && P.skyLit > 0 && bg >= 200;
  if (lit) fg = Math.min(fg, Math.ceil(bg / LIT_GALAXIES_PER_STAR));
  return {
    bg: lit ? Math.min(SKY_BG_MAX, Math.round(bg * LIT_BG_GAIN)) : bg,
    fg,
    companions: P.companions > 0.05 ? Math.round(1 + 3 * P.companions) : 0,
  };
}

const unit3 = (r: Draws): [number, number, number] => {
  const z = f(f(2 * r.f32()) - 1);
  const t = f(r.f32() * f(6.28318));
  const q = f(Math.sqrt(f(1 - f(z * z))));
  return [f(q * f(Math.cos(t))), f(q * f(Math.sin(t))), z];
};

export function ownCatalogue(
  P: Params,
  nItems: number,
  nTiles: { fgstars: number; companions: number },
  key: number,
  kinds?: readonly number[],
): SkyCatalogue {
  const c = skyCounts(P);
  const cube = (x: number) => x * x * x;
  const auto = P.skyAuto > 0;
  const lit = auto && P.skyLit > 0 && !!kinds;
  const byKind: number[][] = [[], [], []];
  kinds?.forEach((k, i) => byKind[k]?.push(i));
  const bg: BgGalaxy[] = [];
  for (let b = 0; b < c.bg; b++) {
    const r = new Draws(key, Stream.sky, b);
    const u = unit3(r);
    const R = f(Math.cbrt(cube(SKY_RMIN) + r.f32() * (cube(SKY_RMAX) - cube(SKY_RMIN))));
    const n = unit3(r);
    const ui = r.f32();
    let item = Math.min(nItems - 1, Math.floor(ui * nItems));
    const ur = r.f32();
    const rad = auto
      ? f(
          f(0.6 + f(3 * f(Math.pow(ur, 2.2)))) *
            f(1 - f(0.35 * f(f(R - SKY_RMIN) / f(SKY_RMAX - SKY_RMIN)))),
        )
      : f(1.4 + f(3.2 * f(Math.pow(ur, 1.4))));
    const spin = f(r.f32() * f(6.28));
    const na = 2 + (r.f32() < 0.3 ? 1 : 0);
    const bulge = f(0.15 + f(0.35 * r.f32()));
    let uj = 0;
    if (auto && kinds) {
      const t = f(f(R - SKY_RMIN) / f(SKY_RMAX - SKY_RMIN));
      const pick = ui;
      const wSpiral = f(0.55 - f(0.4 * t));
      const wSmooth = f(0.3 - f(0.2 * t));
      const k = pick < wSpiral ? 0 : pick < wSpiral + wSmooth ? 1 : 2;
      const pool = byKind[k] ?? [];
      uj = r.f32();
      if (pool.length) item = pool[Math.min(pool.length - 1, Math.floor(uj * pool.length))] ?? item;
    }
    let w: [number, number, number] = [f(u[0] * R), f(u[1] * R), f(u[2] * R)];
    if (!lit) {
      bg.push({ w, n, item, rad, spin, na, bulge });
      continue;
    }
    const ut = r.f32();
    const up = r.f32();
    const uh = r.f32();
    const us = r.f32();
    const ud = unit3(r);
    const uR = r.f32();
    const RL = f(
      Math.pow(
        f(
          Math.pow(SKY_RMIN, LIT_DEPTH_EXP) +
            f(uR * f(Math.pow(LIT_RMAX, LIT_DEPTH_EXP) - Math.pow(SKY_RMIN, LIT_DEPTH_EXP))),
        ),
        1 / LIT_DEPTH_EXP,
      ),
    );
    w = [f(u[0] * RL), f(u[1] * RL), f(u[2] * RL)];
    let Rg = RL;
    const parent = bg[Math.floor(uh * b)];
    if (b > 0 && up < LIT_PAIRED && parent) {
      const sep = f(f(LIT_PAIR_R) * f(Math.pow(Math.max(us, 1e-3), 1 / 1.2)));
      w = [
        f(parent.w[0] + f(ud[0] * sep)),
        f(parent.w[1] + f(ud[1] * sep)),
        f(parent.w[2] + f(ud[2] * sep)),
      ];
      Rg = f(Math.hypot(w[0], w[1], w[2]));
    }
    const t = Math.min(1, Math.max(0, f(f(Rg - SKY_RMIN) / f(LIT_RMAX - SKY_RMIN))));
    const tm = Math.min(1, Math.max(0, f(f(Rg - SKY_RMIN) / f(SKY_RMAX - SKY_RMIN))));
    // source: Mortlock et al. 2013
    const wSmooth = f(0.3 - f(0.2 * tm));
    const wIrr = f(0.06 + f(0.44 * f(Math.pow(tm, 1.5))));
    const wSpiral = f(f(1 - wSmooth) - wIrr);
    const kind =
      ui < wSpiral ? SkyKind.spiral : ui < wSpiral + wSmooth ? SkyKind.smooth : SkyKind.irregular;
    const pool = byKind[kind] ?? [];
    if (pool.length) item = pool[Math.min(pool.length - 1, Math.floor(uj * pool.length))] ?? item;
    // sizes: a steep size function (many small, few large; Shibuya et al. 2015 log-normal tail),
    // shrinking with depth, the early types faster (van der Wel et al. 2014: (1+z)^-1.48 vs ^-0.75)
    const shrink = kind === SkyKind.smooth ? 0.6 : 0.3;
    const small = kind === SkyKind.irregular ? 0.6 : 1;
    const radLit = f(
      f(f(Math.min(4.6, f(0.6 * f(Math.pow(Math.max(ur, 0.01), -0.35))))) * f(small)) *
        f(1 - f(shrink * t)),
    );
    const tint =
      kind === SkyKind.smooth
        ? 3 + Math.floor(2 * ut)
        : kind === SkyKind.spiral
          ? 7 + Math.floor(2 * ut) + (t > 0.5 ? 1 : 0)
          : 9 + Math.floor(3 * ut);
    const disc = f(f(LIT_DISC_MAX) * f(1 - f(0.6 * t)));
    bg.push({ w, n, item, rad: radLit, spin, na, bulge, tint, disc });
  }
  const fg: FgStar[] = [];
  for (let i = 0; i < c.fg; i++) {
    const r = new Draws(key, Stream.sky, (1 << 24) + i);
    const u = unit3(r);
    let fx = f(R_FG * f(0.85 + f(0.3 * r.f32())));
    let fy = f(R_FG * f(0.85 + f(0.3 * r.f32())));
    let fz = f(R_FG * f(0.85 + f(0.3 * r.f32())));
    if (P.depthAuto > 0) {
      fx = fy = fz = f(FG_NEAR + f(f(FG_FAR - FG_NEAR) * Math.cbrt(f(0.05 + 0.95 * r.f32()))));
    }
    const tile = Math.floor(r.f32() * nTiles.fgstars);
    const us = r.f32();
    const ur2 = r.f32();
    // `skyLit`: star counts rise only 1.25–2x a magnitude (Bahcall & Soneira 1980), and a spike's
    // length ∝ 10^(-0.2 m) (twice as long every 1.5 mag): N(>L) ∝ L^-1, many short spikes, few long
    const size = lit
      ? f(Math.min(70, f(9 / Math.max(us, 0.02))))
      : auto
        ? f(Math.min(90, f(14 * Math.pow(Math.max(us, 0.003), -1 / 3))))
        : f(16 + f(26 * us));
    const rot = auto ? 0 : f(f(ur2 - 0.5) * f(0.6));
    const ut = auto ? r.f32() : 0;
    const tint = lit ? 2 + Math.floor(6 * ut) : auto ? 2 + Math.floor(9 * Math.pow(ut, 1.8)) : 0;
    fg.push({
      w: [f(u[0] * fx), f(u[1] * fy), f(u[2] * fz)],
      tile,
      size,
      rot,
      ...(tint ? { tint } : {}),
    });
  }
  const companions: CompanionPick[] = [];
  for (let i = 0; i < c.companions; i++) {
    const r = new Draws(key, Stream.sky, (2 << 24) + i);
    const u = unit3(r);
    const ud = r.f32();
    const rad = auto ? f(5 + f(5 * ud)) : f(3.4 + f(1.2 * ud));
    const n = unit3(r);
    const tile = Math.min(nTiles.companions - 1, Math.floor(r.f32() * nTiles.companions));
    const us2 = r.f32();
    const scale = auto ? f(0.2 + f(0.3 * us2)) : f(0.8 + f(0.8 * us2));
    const spin = f(r.f32() * f(6.28));
    companions.push({
      w: [f(u[0] * rad), f(u[1] * rad), f(f(u[2] * rad) * f(auto ? 1.4 : 0.7))],
      n,
      tile,
      scale,
      spin,
    });
  }
  return { bg, fg, companions };
}

export function skyItems(meta: DrawingsMeta): { sheet: (typeof SKY_SHEETS)[number]; tile: number; kind: number; arms: boolean; smooth: boolean }[] {
  const kinds = skyKinds(meta); return SKY_SHEETS.flatMap(sheet => Array.from({ length: meta.vectors?.[sheet]?.n ?? 0 }, (_, tile) => ({ sheet, tile }))).map((q, i) => ({ ...q, kind: kinds[i] ?? 0, arms: q.sheet === 'arms', smooth: q.sheet !== 'arms' && kinds[i] === SkyKind.smooth }));
}
