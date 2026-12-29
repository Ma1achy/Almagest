/**
 * The sky around the galaxy: the deep field of background galaxies, foreground stars and
 * companions, placed in 3D and seen through a perspective camera. Equivalent of `buildSky` and
 * `skyParts` (app23.js:L867–920).
 *
 * The **catalogue** is the model tier (a few hundred kilobytes at most, built on the CPU, ADR 0003
 * and docs/architecture.md): up to 6,000 background galaxies, each a position in a shell round the
 * galaxy (40–240 units), a plane normal, a drawing from the pool (`whole`, `env`, `companions`,
 * `arms`), a radius, a spin, a number of arms and a bulge fraction (`buildSky`, L867–877); and up
 * to 2,500 foreground stars at a radius of about 42 units. v21 draws it from one sequential stream
 * (`mulberry32(P.seed · 1013 + 71)`) in a fixed order of 11 numbers per galaxy, so the catalogue is
 * replayable exactly: the golden runner passes v21's own (`SceneOptions.sky`,
 * tests/golden/compare/v21-sky.ts), as it passes v21's variation and part picks. The engine's own is
 * drawn from the counter-based `sky` stream, one index per galaxy (ADR 0004).
 *
 * The **view tier** (compute/sky.wgsl, CPU twin src/fallback/kernels/sky.ts) projects the
 * catalogue through the perspective camera (CAM 30), culls what is off the plate, and for each
 * galaxy that is left draws its dots (`np` = clamp(2.2 · apparent radius, 10, 150), each a point of
 * a small 3D disc and bulge) and places its drawing on the disc plane at pen scale 0.42 (`orient`,
 * `massive` galaxies shear it round a mass, L902). The companions (1–4, at about 4 units, in front
 * of or behind the galaxy) are a few rows laid out on the CPU with the placed parts.
 *
 * Weak lensing of the field (v21 `LENSWL`, L1273–1278) is M9's: the rows the sky writes carry the
 * `post` warp slot the vector expansion already has (src/model/vectors.ts `WarpKind.post`), and
 * `compute/dyn-rows.wgsl` `rows_sky` calls `weak_lens(row)`, the identity today.
 */
import type { Params } from '../core/params';
import { Draws } from '../core/rng';
import { Stream } from '../core/streams';
import type { PackedVectors, VectorAtlas } from '../marks/vector';
import { SKY_RMAX, SKY_RMIN, R_FG } from '../view/camera';
import { sheetStrides, type DynSpec } from './dynvec';
import type { DrawingsMeta } from './variation';

const f = Math.fround;

/** The sheets a background galaxy's drawing is picked from, in v21's order (`fpool`, L870). */
export const SKY_SHEETS = [
  'whole',
  'env',
  'companions',
  'arms',
] as const satisfies readonly VectorAtlas[];

/** The foreground stars' ball with `depthAuto`, galaxy units (ADR 0090). */
export const FG_NEAR = 3;
export const FG_FAR = 26;

/** The most background galaxies and foreground stars (L871, L874). */
export const SKY_BG_MAX = 6000;
export const SKY_FG_MAX = 2500;

/** `np`, the dots of a galaxy: clamp(2.2 · apparent radius, 10, 150) (L890). */
export const SKY_NP_MIN = 10;
export const SKY_NP_MAX = 150;
/** Dot slots per visible galaxy in the buffers (a galaxy's unused slots draw nothing). */
export const SKY_DOTS_PER_GALAXY = SKY_NP_MAX;
/**
 * With the lens on, a dot whose image is magnified by |μ| is drawn as up to this many more copies
 * (ADR 0107): lensing keeps surface brightness, so an arc stretched by |μ| has |μ| times the dots.
 */
export const SKY_LENS_EXTRA = 3;
/** the side images of a lensed dot under `lensAuto` (ADR 0120): two more blocks of dot slots */
export const SKY_LENS_SIDE = 3;
/**
 * The central image of a cored lens is |mu| ~ 0.01–0.1: drawn at its true density it would vanish, so
 * it is kept at least this often (ADR 0128), a faint copy rather than an invisible one.
 */
export const LENS_CENTRAL_MIN = 0.12;

/**
 * `skyLit` (ADR 0132, docs/research/deep-field-stars-lensing.md): the deep field and its stars by the
 * literature. A galaxy's colour (a ramp tint, ADR 0091) and how far out its disc is still seen
 * (cosmological surface-brightness dimming takes the outskirts first) ride in its catalogue's spare
 * word: the tint in bits 0–3, the disc's last radius in bits 4–11 as a fraction of `LIT_DISC_MAX`.
 */
export const LIT_DISC_MAX = 1.6;
/** the share of the deep field's galaxies that are a near neighbour of another (pairs and groups) */
export const LIT_PAIRED = 0.45;
/** the 3D separation of a neighbour, galaxy units: N(<r) ∝ r^1.2 (ξ ∝ r^-1.8, w(θ) ∝ θ^-0.8) */
export const LIT_PAIR_R = 9;
/** a deep field holds about one drawn star to this many drawn galaxies at most */
export const LIT_GALAXIES_PER_STAR = 40;
/**
 * the deep field's outer limit under `skyLit`, galaxy units: deeper than `SKY_RMAX` so the faint end
 * of the counts keeps rising, with the galaxies' number raised by `LIT_BG_GAIN` (at most
 * `SKY_BG_MAX`) so the near shell is not emptied
 */
export const LIT_RMAX = 400;
export const LIT_BG_GAIN = 2.5;
/**
 * `skyLit`: a foreground star is a core and its diffraction spikes, drawn apart from each other with
 * the `dots` atlas, so a spike lengthens with the star's brightness (∝ 10^(-0.2 m), twice as long
 * every 1.5 mag) at one width. Slots per star: the core, then up to eight spikes (HST four, JWST six
 * and two short).
 */
export const LIT_SPIKE_SLOTS = 9;
/** the spikes' width, plate px, whatever the star's brightness */
export const LIT_SPIKE_W = 1.3;
/** a spike's length as a share of the star's size (the drawn star's arms reach about half of it) */
export const LIT_SPIKE_LEN = 0.5;
/** JWST's two short horizontal spikes (the strut's), as a share of the long ones */
export const LIT_SPIKE_SHORT = 0.45;
/** the `dots` atlas tile of a core and a spike: a round dot filling `LIT_DOT_FILL` of its cell */
export const LIT_SPIKE_TILE = 18;
export const LIT_DOT_FILL = 0.55;
/**
 * a galaxy smaller than this on the plate (apparent radius, px) is drawn as its tinted dots only:
 * a faint galaxy is a coloured smudge, and a drawing at this size is a solid knot of key ink
 */
export const LIT_DRAWN_MIN = 6;
/** the galaxies' number in depth: N(<R) ∝ R^LIT_DEPTH_EXP (3 is uniform; more is a denser past) */
export const LIT_DEPTH_EXP = 4;

/** Floats per catalogue entry of a background galaxy: w (3), rad, n (3), spin, item, na, bulge, pad. */
export const BG_WORDS = 12;
/** Floats per foreground star: w (3), size, rot, tile, tint, pad. */
export const FG_WORDS = 8;

/** A background galaxy of the catalogue (`buildSky`, L872–873). */
export interface BgGalaxy {
  /** its position, galaxy units */
  w: [number, number, number];
  /** its plane's normal */
  n: [number, number, number];
  /** the drawing, an index into the item list */
  item: number;
  rad: number;
  spin: number;
  na: number;
  bulge: number;
  /** `skyLit`: the ramp tint, 1–15 (0: the ink) */
  tint?: number;
  /** `skyLit`: the disc's last radius as seen, in the dot disc's units (≤ `LIT_DISC_MAX`) */
  disc?: number;
}

/** A foreground star (L875). */
export interface FgStar {
  w: [number, number, number];
  tile: number;
  size: number;
  rot: number;
  /** the ramp tint of the star, 1 to 15 (ADR 0091), 0 the ink: only `skyAuto` sets it */
  tint?: number;
}

/** A companion (L913–919): its position, plane normal, drawing, scale and spin. */
export interface CompanionPick {
  w: [number, number, number];
  n: [number, number, number];
  tile: number;
  /** the scale over VIEW.scale: 0.8 + 0.8 u */
  scale: number;
  spin: number;
}

export interface SkyCatalogue {
  bg: BgGalaxy[];
  fg: FgStar[];
  companions: CompanionPick[];
}

/** The class of a drawing for `skyAuto` (ADR 0118): spiral-like, smooth, or irregular. */
export const SkyKind = { spiral: 0, smooth: 1, irregular: 2 } as const;

/** The class of each item of `skyItems`: by the type of a `whole` drawing, `arms` are spirals. */
export function skyKinds(meta: DrawingsMeta): number[] {
  const out: number[] = [];
  for (const sheet of SKY_SHEETS) {
    const v = meta.vectors?.[sheet];
    for (let i = 0; i < (v?.n ?? 0); i++) {
      const t = (sheet === 'whole' ? v?.type?.[i] : undefined) ?? '';
      // `env` is measured: 13 `disc` drawings (a disc with its structure) and 8 `halo` drawings (a
      // diffuse round envelope); `companions` carry one kind, `overlay:companions`, so a satellite
      // is the irregular dwarf it is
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

/** The drawings background galaxies are picked from: [sheet, tile] in v21's order. */
export function skyItems(lib: PackedVectors, meta: DrawingsMeta): number[] {
  const out: number[] = [];
  for (const sheet of SKY_SHEETS) {
    const n = meta.vectors?.[sheet]?.n ?? 0;
    for (let i = 0; i < n; i++) out.push(lib.first[sheet] + i);
  }
  return out;
}

/** How many background galaxies, foreground stars and companions the parameters ask for. */
export function skyCounts(P: Params): { bg: number; fg: number; companions: number } {
  const bg = P.field > 0.02 ? Math.min(SKY_BG_MAX, Math.round((P.field * 26) / 0.0145)) : 0;
  let fg =
    P.fgstars > 0.02
      ? Math.min(SKY_FG_MAX, Math.round((P.fgstars * 7 * (P.depthAuto > 0 ? 4 : 1)) / 0.021))
      : 0;
  // `skyLit` (ADR 0132): at high Galactic latitude stars are rare beside a deep field's galaxies
  // (about 1:50 by m ≈ 25, far fewer at HUDF depth): a deep field keeps a handful of stars
  const lit = P.skyAuto > 0 && P.skyLit > 0 && bg >= 200;
  if (lit) fg = Math.min(fg, Math.ceil(bg / LIT_GALAXIES_PER_STAR));
  return {
    // `skyLit`: the deeper field holds more galaxies (the stars' cap is the near field's)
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

/** The engine's own catalogue, from the counter-based `sky` stream (one index per entry). */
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
  // the items of each class, for `skyAuto`'s mix by depth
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
    // `skyAuto` (ADR 0113): many small galaxies and a few large, and smaller (younger, more
    // compact) the farther back they lie; v21's sizes are 1.4–4.6 whatever the depth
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
      // `skyAuto`: what a galaxy is follows how far back it lies: near ones are spirals and
      // ellipticals, far ones (young, clumpy, small) mostly irregulars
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
    // `skyLit` (ADR 0132): the draws above stay where they were; these follow them
    const ut = r.f32();
    const up = r.f32();
    const uh = r.f32();
    const us = r.f32();
    const ud = unit3(r);
    // the deeper field (`LIT_RMAX`): a depth uniform in volume to the new limit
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
    // galaxies cluster: a share of them is a near neighbour of an earlier one, at a separation with
    // N(<r) ∝ r^1.2 (the 3D correlation ξ ∝ r^-1.8 behind w(θ) ∝ θ^-0.8)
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
    // the morphology's clock is `skyAuto`'s shell: beyond it the field is all of the far mix
    const tm = Math.min(1, Math.max(0, f(f(Rg - SKY_RMIN) / f(SKY_RMAX - SKY_RMIN))));
    // the morphology mix by depth: irregular/peculiar about 10% near, most of the far field
    // (Mortlock et al. 2013: the crossover near z ≈ 1.9)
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
    // irregulars are the small ones (dwarfs and clumpy young discs), so the bright, large field is
    // the spirals' and ellipticals'
    const small = kind === SkyKind.irregular ? 0.6 : 1;
    const radLit = f(
      f(f(Math.min(4.6, f(0.6 * f(Math.pow(Math.max(ur, 0.01), -0.35))))) * f(small)) *
        f(1 - f(shrink * t)),
    );
    // colour: the faint field is mostly blue-white star-formers; red, passive galaxies are the
    // smooth minority (ramp: 3–4 orange/amber, 7–9 cream to sky, 9–11 sky to periwinkle)
    const tint =
      kind === SkyKind.smooth
        ? 3 + Math.floor(2 * ut)
        : kind === SkyKind.spiral
          ? 7 + Math.floor(2 * ut) + (t > 0.5 ? 1 : 0)
          : 9 + Math.floor(3 * ut);
    // surface-brightness dimming (1+z)^4: a far disc loses its outskirts first
    const disc = f(f(LIT_DISC_MAX) * f(1 - f(0.6 * t)));
    bg.push({ w, n, item, rad: radLit, spin, na, bulge, tint, disc });
  }
  const fg: FgStar[] = [];
  for (let i = 0; i < c.fg; i++) {
    const r = new Draws(key, Stream.sky, (1 << 24) + i);
    const u = unit3(r);
    // v21 parity: the radius factor is drawn afresh for each coordinate (`unit3(r).map(x · R_FG ·
    // (0.85 + 0.3 r()))`, app23.js:L875), so the stars lie in a thick shell, not on a sphere
    let fx = f(R_FG * f(0.85 + f(0.3 * r.f32())));
    let fy = f(R_FG * f(0.85 + f(0.3 * r.f32())));
    let fz = f(R_FG * f(0.85 + f(0.3 * r.f32())));
    if (P.depthAuto > 0) {
      // a shell of v21's radius lies outside the camera's cone, so the slider drew nothing: with
      // `depthAuto` the stars fill a ball round the galaxy, near enough to be seen (ADR 0090)
      fx = fy = fz = f(FG_NEAR + f(f(FG_FAR - FG_NEAR) * Math.cbrt(f(0.05 + 0.95 * r.f32()))));
    }
    const tile = Math.floor(r.f32() * nTiles.fgstars);
    // `skyAuto`: a power-law luminosity function (N(>F) ∝ F^-1.5, flux ∝ size²: many faint stars,
    // few bright), and one spike angle for every star (the telescope's, not the star's)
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
    // `skyAuto`: most field stars are cool (red to gold on the ramp) and a few are hot; the tint
    // rides in the sprite's alpha like a dot's (ADR 0091)
    const ut = auto ? r.f32() : 0;
    // `skyLit`: faint field stars are halo turn-off stars (white-yellow) and K/M dwarfs (orange-red):
    // none blue (ramp 2–7, red-orange to cream)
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
    // `skyAuto`: satellites lie 5–10 units out (1.7–3.5 host radii), stretched along the polar axis
    const ud = r.f32();
    const rad = auto ? f(5 + f(5 * ud)) : f(3.4 + f(1.2 * ud));
    const n = unit3(r);
    const tile = Math.min(nTiles.companions - 1, Math.floor(r.f32() * nTiles.companions));
    // a real satellite is 0.03–0.3 of its host's size, not 0.4–0.8 (`skyAuto`)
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

/** The model tier's sky. */
export interface SkyDesc {
  catalogue: SkyCatalogue;
  /** the drawings a galaxy's `item` indexes: library drawing indices, with their arms flag in bit 31 */
  items: Uint32Array<ArrayBuffer>;
  /** the catalogue as the kernels read it */
  bgBuf: Float32Array<ArrayBuffer>;
  fgBuf: Float32Array<ArrayBuffer>;
  nBg: number;
  nFg: number;
  /** the deep field's drawings: rows (3 per visible galaxy at most) and their slots */
  spec: DynSpec;
  /** the most galaxies the buffers of one view hold */
  visCap: number;
  /** images per source: 2 with the lens on (the primary and the counter-image, ADR 0103), else 1 */
  nImg: number;
  /** the dot passes: the primary, the counter-images', then `SKY_LENS_EXTRA` magnified copies (ADR 0107) */
  nImgDots: number;
  /** shears the drawings round a mass (`massive`, L879): a bulge, a lens, a merger, a Sérsic galaxy */
  massive: boolean;
  /** foreground star tiles in the atlas */
  fgTiles: number;
  /** `skyAuto`: 1 + the host's bulge weight, for the surface density that thins the deep field; 0 = off */
  thin: number;
  /** `skyLit` (ADR 0132): galaxies carry a tint and a dimmed disc edge, the odd lensed image its true |mu| */
  lit: boolean;
  /** `skySpikes`: JWST's six and two spikes rather than HST's four */
  jwst: boolean;
}

/** The smooth flag of an item (`skyAuto`): its drawing keeps at least half its width edge-on. */
export const SMOOTH_FLAG = 0x40000000;

/** The arms flag of an item: its drawing is an `arms` drawing, copied `na` times round the centre. */
export const ARMS_FLAG = 0x80000000;

/** Rows per galaxy: an `arms` drawing is copied up to 3 times (`na`), the others once (L903). */
export const SKY_ROWS_PER_GALAXY = 3;

/**
 * The most galaxies one view holds, for the buffers. At the deep field's strongest (field 1,
 * 1,793 galaxies) a view shows 449 at most, at the smallest zoom (0.15), a quarter of them, and 37
 * at zoom 1 (measured over four orientations, docs/milestones/m7); 35% and 32 more leave a wide
 * margin. A galaxy beyond the capacity is dropped in catalogue order, so the cut is deterministic.
 */
export function visibleCapacity(nBg: number): number {
  return Math.min(nBg, Math.ceil(nBg * 0.35) + 32);
}

/** The catalogue as the kernels read it: BG_WORDS floats per galaxy. */
export function packBg(bg: readonly BgGalaxy[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.max(1, bg.length) * BG_WORDS);
  bg.forEach((g, i) => {
    const o = i * BG_WORDS;
    out.set(g.w.map(f), o);
    out[o + 3] = f(g.rad);
    out.set(g.n.map(f), o + 4);
    out[o + 7] = f(g.spin);
    new Uint32Array(out.buffer)[o + 8] = g.item;
    out[o + 9] = g.na;
    out[o + 10] = f(g.bulge);
    // `skyLit`: the tint (bits 0–3) and the disc's last radius (bits 4–11, of LIT_DISC_MAX)
    if (g.tint !== undefined)
      new Uint32Array(out.buffer)[o + 11] =
        (g.tint & 15) | (Math.round(((g.disc ?? LIT_DISC_MAX) / LIT_DISC_MAX) * 255) << 4);
  });
  return out;
}

export function packFg(fg: readonly FgStar[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.max(1, fg.length) * FG_WORDS);
  fg.forEach((g, i) => {
    const o = i * FG_WORDS;
    out.set(g.w.map(f), o);
    out[o + 3] = f(g.size);
    out[o + 4] = f(g.rot);
    new Uint32Array(out.buffer)[o + 5] = g.tile;
    out[o + 6] = f(g.tint ?? 0);
  });
  return out;
}

/**
 * The sky of the parameters: the catalogue (the engine's own or `given`, v21's for the golden
 * runner), and the capacities of one view. null when nothing is asked for.
 */
export function describeSky(
  P: Params,
  meta: DrawingsMeta,
  lib: PackedVectors,
  fgTiles: number,
  key: number,
  given?: SkyCatalogue,
): SkyDesc | null {
  const c = skyCounts(P);
  if (!c.bg && !c.fg && !c.companions) return null;
  const items = skyItems(lib, meta);
  // without the foreground stars' sheet (or the drawings) there is nothing to draw of them
  if (!fgTiles) c.fg = 0;
  if (!items.length) c.bg = 0;
  const armsFirst = lib.first.arms;
  const armsEnd = armsFirst + (meta.vectors?.arms?.n ?? 0);
  const kinds = P.skyAuto > 0 ? skyKinds(meta) : undefined;
  const itemWords = Uint32Array.from(
    items.map((d, i) =>
      d >= armsFirst && d < armsEnd
        ? (d | ARMS_FLAG) >>> 0
        : kinds?.[i] === SkyKind.smooth
          ? (d | SMOOTH_FLAG) >>> 0
          : d,
    ),
  );
  const cat: SkyCatalogue = given
    ? {
        bg: items.length ? given.bg : [],
        fg: fgTiles ? given.fg : [],
        companions: given.companions,
      }
    : ownCatalogue(
        { ...P, field: c.bg ? P.field : 0, fgstars: c.fg ? P.fgstars : 0 },
        Math.max(1, items.length),
        { fgstars: fgTiles, companions: meta.vectors?.companions?.n ?? 0 },
        key,
        kinds,
      );
  // a lensed deep field's drawings are cut into pieces and put through the lens vertex by vertex
  // (WarpKind.lens, ADR 0101)
  const lensed = P.lensField > 0 && !!P.lensOn;
  // a drawing's rows: the primary image, the counter-image and, with `lensAuto`, the two side images
  const nImg = lensed ? 2 + (P.lensAuto > 0 ? 2 : 0) : 1;
  const nImgDots = lensed ? 2 + SKY_LENS_EXTRA + (P.lensAuto > 0 ? SKY_LENS_SIDE : 0) : 1;
  const strides = sheetStrides(lib, SKY_SHEETS, lensed);
  const visCap = visibleCapacity(cat.bg.length);
  return {
    catalogue: cat,
    items: itemWords.length ? itemWords : new Uint32Array(1),
    bgBuf: packBg(cat.bg),
    fgBuf: packFg(cat.fg),
    nBg: cat.bg.length,
    nFg: cat.fg.length,
    spec: { rows: visCap * SKY_ROWS_PER_GALAXY * nImg, ...strides },
    visCap,
    nImg,
    nImgDots,
    massive: P.bulge > 0.5 || !!P.lensOn || !!P.merger || P.sersicN > 0,
    fgTiles,
    thin: P.skyAuto > 0 ? 1 + 2 * P.bulge : 0,
    lit: P.skyAuto > 0 && P.skyLit > 0,
    jwst: P.skySpikes === 'jwst',
  };
}
