import type { Params } from '../lines/params';
import type { AtlasName, Pop } from './layers';
import { Cls } from '../lines/classes';
import type { PartPicks } from '../lines/parts';
import { describeVectors, packedLibrary, type VectorDesc } from './marks/vectors';
import type { CurvePicks } from '../lines/curves';
import type { RingKnotPick } from './sky/clumps';
import type { DustPicks } from '../lines/galaxy/lanes';
import { packNoise, type NoiseTable } from '../lines/noise';
import { describeGalaxy, rstarBound, type GalaxyDesc } from './galaxy';
import { sheetStrides, type DynSpec } from './merger/dynvec';
import { describeStars, starSlotCapacity, type StarPicks, type StarsDesc } from '../lines/sky/stars';
import { describeSky, type SkyCatalogue, type SkyDesc } from './sky';
import { cameraOf, orientationOf, structuralIncl, type Orientation } from '../lines/camera';
import { describeRibbons, type RibbonDesc } from './marks/ribbons';
import { describeLens, type LensOptions, type LensScene } from './lens';
import { makeVariation, type DrawingsMeta, type Variation } from '../lines/variation';

export interface GalaxyScene {
  P: Params;
  variation: Variation;
  galaxy: GalaxyDesc;
  ribbons: RibbonDesc;
  vectors: VectorDesc;
  meta: DrawingsMeta;
  rstars: DynSpec;
  stars: StarsDesc | null;
  sky: SkyDesc | null;
  starSlots: number;
  home: Orientation;
  lens?: LensScene;
}

export interface SceneOptions {
  variation?: Variation;
  curvePicks?: CurvePicks;
  partPicks?: PartPicks;
  placementKey?: number;
  dustPicks?: DustPicks;
  ringKnotPicks?: RingKnotPick[];
  noise?: NoiseTable[];
  starPicks?: StarPicks;
  sky?: SkyCatalogue;
  home?: Orientation;
  rmax?: number;
  dotScale?: number;
  lens?: LensOptions;
  tide?: 0 | 1;
  skyHost?: boolean;
}

export function withoutGalaxy(P: Params): Params {
  return {
    ...P,
    stars: 0,
    arms: 0,
    irr: 0,
    ring: 0,
    bar: 0,
    bulge: 0,
    sersicN: 0,
    lines: 0,
    dust: 0,
    dustAuto: 0,
    bulgeAuto: 0,
    starsAuto: 0,
    occlAuto: 0,
    dustLines: 0,
    dustScribble: 0,
    outline: 0,
    tail: 0,
    lens: 0,
    shells: 0,
    shellsOn: 0,
    envelope: 0,
    whole: 0,
    nuclear: 0,
    bubbles: 0,
    merger: 0,
    lensOn: 0,
    companions: P.companions,
  };
}

export function buildScene(P0: Params, meta: DrawingsMeta, opts: SceneOptions = {}): GalaxyScene {
  const P = P0;
  const Pg = P.subject === 'galaxy' && !opts.skyHost ? P : withoutGalaxy(P);
  const variation = opts.variation ?? makeVariation(P, meta);
  const key = (opts.placementKey ?? P.seed) >>> 0;
  const galaxy = describeGalaxy(Pg, variation, meta, {
    key,
    ...(opts.ringKnotPicks ? { ringKnots: opts.ringKnotPicks } : {}),
  });
  if (opts.noise) galaxy.noise = packNoise(opts.noise);
  if (opts.rmax !== undefined) galaxy.g.rmax = Math.fround(opts.rmax);
  if (opts.dotScale !== undefined)
    galaxy.dotBase = galaxy.dotBase.map((x) => Math.fround(x * (opts.dotScale ?? 1)));
  const ribbons = describeRibbons(
    Pg,
    variation,
    meta.strokes,
    meta.penlines,
    structuralIncl(P),
    opts.curvePicks,
    galaxy.noise,
    key,
    opts.dustPicks,
  );
  const lib = packedLibrary(meta.vectors);
  const sky = describeSky(P, meta, lib, meta.fgstars?.count ?? 0, galaxy.g.key, opts.sky);
  const vectors = describeVectors(
    Pg,
    variation,
    meta,
    structuralIncl(P),
    opts.partPicks,
    sky?.catalogue.companions,
    opts.tide,
    opts.tide !== undefined ? ribbons.lanes.hatches.map((h) => h.tile) : undefined,
  );
  if (opts.tide !== undefined) {
    ribbons.nCaps = 0;
    ribbons.nHDots = 0;
    ribbons.nHBlobs = 0;
  }
  const stars = describeStars(P, variation, meta, opts.starPicks, galaxy.g.key);
  const home = opts.home ?? orientationOf(cameraOf(P));
  const strides = sheetStrides(vectors.lib, ['sstars']);
  const rstars: DynSpec = {
    rows:
      strides.strideCaps + strides.strideDots + strides.strideBlobs
        ? rstarBound(galaxy) + (stars?.nDrawn ?? 0)
        : 0,
    ...strides,
  };
  const lens =
    P.lensOn && !P.merger && P.subject === 'galaxy'
      ? describeLens(P, meta, buildScene, {
          ...opts.lens,
          ...(opts.placementKey === undefined ? {} : { placementKey: opts.placementKey }),
        })
      : undefined;
  return {
    P: opts.skyHost ? Pg : P,
    variation,
    galaxy,
    ribbons,
    vectors,
    meta,
    rstars,
    stars,
    sky,
    starSlots: stars ? starSlotCapacity(stars, P, home) : 0,
    home,
    ...(lens ? { lens } : {}),
  };
}

export const STIPPLE_LAYERS: readonly { cls: number; atlas: AtlasName; name: string; pop: Pop }[] =
  [
    { cls: Cls.old, atlas: 'dots', name: 'old', pop: 'old' },
    { cls: Cls.disc, atlas: 'dots', name: 'disc', pop: 'disc' },
    { cls: Cls.young, atlas: 'dots', name: 'young', pop: 'young' },
    { cls: Cls.knot, atlas: 'knots', name: 'knots', pop: 'hii' },
    { cls: Cls.star, atlas: 'stars', name: 'stars', pop: 'young' },
  ];

export interface MarkCounts {
  dots: number;
  knots: number;
  stars: number;
  rstars: number;
  curves?: number;
  pieces?: number;
  ribbonSegments?: number;
  hatches?: number;
  drawings?: number;
  vectorCaps?: number;
  vectorDots?: number;
  vectorBlobs?: number;
  streamDots?: number;
  streamKnots?: number;
  starCaps?: number;
  used?: number;
  old: number;
  disc: number;
  young: number;
}

export function markCounts(perClass: ArrayLike<number>): MarkCounts {
  const c = (k: number) => perClass[k] ?? 0;
  return {
    dots: c(Cls.old) + c(Cls.disc) + c(Cls.young),
    knots: c(Cls.knot),
    stars: c(Cls.star),
    rstars: c(Cls.rstar),
    old: c(Cls.old),
    disc: c(Cls.disc),
    young: c(Cls.young),
  };
}
