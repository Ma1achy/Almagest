import { BAR_Q, barPoint, barShape } from '../physics/stellar-bar';
import { faintCeiling, sampleLocalStar } from '../scene/star-counts';
import { binaryLevel, binarySeparationCells, binaryVerticalScale, companionRank, encodeCellKey53, hashCellKey } from '../volume/lattice';
import { EditCache } from '../scene/edit-cache';
import { mainSequenceWeight, relativeStarLuminosity, maxPhysicalStarLum1e6LsunR } from '../scene/stellar-luminosity';
import { LOCAL_DUST_RD_RATIO, SCENE_RD } from '../physics/units';
import {
  STREAM_OCTREE_BASE,
  MERGER_GRID_N,
  MERGER_GRID_BOUND,
  VOL_NR,
  VOL_NPHI,
  VOL_R_MAX,
  VOL_Z,
  CLIPMAP_DEPTH,
  CLIPMAP_CELL,
} from '../generated/config';
import { copySplatRecords, RADIATIVE_SPLAT_3D_BYTES } from '../types';
import {
  cameraFocalPx,
  pixelFootprint,
  cameraFrame,
  cameraRotationMatrix,
  cameraViewKey,
  type CameraState,
} from '../../core/camera';
import { pcg4d } from '../../core/rng';
import { placeBaseCatalogue, type DeformationMap } from '../scene/deformation';
import { buildGalaxyScene, isComposed, type GalaxyScene } from '../scene/galaxy-spec';
import { resolvedStarLumOf } from '../scene/populations';
import {
  RADIATIVE_SPLAT_3D_FLOATS,
  SplatArchetype,
  SplatComponent,
  SplatProvenance, Word, packPopulationBits, packSplatFlags, packHalf2x16AsU32,
  type ProceduralGalaxyParams,
} from '../types';
import { associationClock } from './star-clusters';
import { clusterStarLum, clusterStars } from '../volume/hii-clusters';
import {
  barTipRadius,
  boxMullerF32,
  buildGalaxyStructureContext,
  evalBarSweptGap,
  evalDiscWarpZ,
  evalCorrugationZ,
  evalSpiralKinematics,
  evalSpiralResponse,
  evalTngStellarPopulation,
  smoothstep01,
  spiralArmAngleAtR,
  tierBudgets,
  type ClusterNebulaAnchor,
  type GalaxyStructureContext,
} from './galaxy-field';
import { invSoftplusF32, SplatBufferWriter } from './writer';
import { SUN_POSITION } from '../milky-way';
import { CATALOGUE_LOG_Z, catalogueStars, ownedByCatalogue } from '../scene/solar-neighbourhood';

export interface OctreeCellDebugBox {
  level: number;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  primCount: number;
  weight: number;
}

export interface CameraStarfieldStats {
  baseStarCount: number;
  dynamicPrimCount: number;
  activeOctreeLevels: number;
  cachedCells: number;
  cellHits: number;
  cellMisses: number;
  /** True only when `outSplats` content changed and needs GPU `writeBuffer` upload! */
  splatsChanged?: boolean;
  /** Records shared with the preceding ordered dynamic catalogue. */
  unchangedPrefix?: number;
  /** True when per-primitive `outWeights` are unchanged from the previous frame. */
  weightsUnchanged?: boolean;
}

function u32ToF01(u: number): number {
  return ((u >>> 8) >>> 0) * (1.0 / 16777216.0);
}


// World-space 32^3 density / star-forming lookup for a composed (multi-galaxy) scene, used
// only by dynamic octree refinement, which asks "how much galaxy is here?" at world positions.
// It is built by forward-mapping each galaxy's own canonical fields through its deformation map,
// so it inherits the one galaxy model and needs no inverse map. Interim until canonical-space star
// streaming (track G4) removes it.

interface MergerDensityVolume {
  dens: Float32Array;
  sf: Float32Array;
}

// Canonical sampling grid: radius (area-weighted midpoints), azimuth, and height levels dense near
// the mid-plane but reaching the bulge and thick disc.

function buildSceneDensityVolume(scene: GalaxyScene, ctxs: readonly GalaxyStructureContext[]): MergerDensityVolume {
  const N = MERGER_GRID_N;
  const tot = N * N * N;
  const dens = new Float32Array(tot);
  const sf = new Float32Array(tot);
  const invSpan = N / (2.0 * MERGER_GRID_BOUND);
  const voxelVol = Math.pow((2.0 * MERGER_GRID_BOUND) / N, 3);
  const dZ = VOL_Z.map((_, k) => {
    const lo = k === 0 ? VOL_Z[0]! - (VOL_Z[1]! - VOL_Z[0]!) * 0.5 : 0.5 * (VOL_Z[k - 1]! + VOL_Z[k]!);
    const hi =
      k === VOL_Z.length - 1
        ? VOL_Z[k]! + (VOL_Z[k]! - VOL_Z[k - 1]!) * 0.5
        : 0.5 * (VOL_Z[k]! + VOL_Z[k + 1]!);
    return hi - lo;
  });
  const smp = { x: [0, 0, 0] as [number, number, number], J: new Float64Array(9), stretch: 1, unbound: false };

  // Cloud-in-cell deposit of a canonical mass element at world position (wx, wy, wz).
  const deposit = (wx: number, wy: number, wz: number, wD: number, wSf: number): void => {
    const fx = (wx + MERGER_GRID_BOUND) * invSpan - 0.5;
    const fy = (wy + MERGER_GRID_BOUND) * invSpan - 0.5;
    const fz = (wz + MERGER_GRID_BOUND) * invSpan - 0.5;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const ty = fy - iy;
    const tz = fz - iz;
    for (let dz = 0; dz <= 1; dz++) {
      const jz = iz + dz;
      if (jz < 0 || jz >= N) continue;
      const wz2 = dz === 0 ? 1 - tz : tz;
      for (let dy = 0; dy <= 1; dy++) {
        const jy = iy + dy;
        if (jy < 0 || jy >= N) continue;
        const wy2 = (dy === 0 ? 1 - ty : ty) * wz2;
        for (let dx = 0; dx <= 1; dx++) {
          const jx = ix + dx;
          if (jx < 0 || jx >= N) continue;
          const w = (dx === 0 ? 1 - tx : tx) * wy2;
          const idx = (jz * N + jy) * N + jx;
          dens[idx] = dens[idx]! + wD * w;
          sf[idx] = sf[idx]! + wSf * w;
        }
      }
    }
  };

  scene.galaxies.forEach((g, gi) => {
    const ctx = ctxs[gi]!;
    const map = g.map;
    const s = map?.scale ?? 1;
    // Canonical density per canonical volume -> the same density in the galaxy's own units.
    const norm = (s * s * s) / voxelVol;
    for (let ir = 0; ir < VOL_NR; ir++) {
      const r0 = (ir / VOL_NR) * VOL_R_MAX;
      const r1 = ((ir + 1) / VOL_NR) * VOL_R_MAX;
      const r = Math.sqrt(0.5 * (r0 * r0 + r1 * r1));
      const area = (Math.PI * (r1 * r1 - r0 * r0)) / VOL_NPHI;
      for (let ip = 0; ip < VOL_NPHI; ip++) {
        const phi = ((ip + 0.5) * 2.0 * Math.PI) / VOL_NPHI;
        const cx = r * Math.cos(phi);
        const cy = r * Math.sin(phi);
        const column = evalSpiralResponse(ctx, r, phi, 0);
        for (let iz = 0; iz < VOL_Z.length; iz++) {
          const cz = VOL_Z[iz]!;
          const loc = evalLocalGalaxyDensity3D(ctx, cx, cy, cz, null, column);
          if (loc.totalDens <= 1e-6) continue;
          const m = area * dZ[iz]! * norm;
          if (!map) {
            deposit(cx, cy, cz, loc.totalDens * m, loc.totalDens * loc.sfFrac * m);
            continue;
          }
          // The bulge follows the rigid core. Only the disc carries star formation.
          const bulge = loc.bulgeDens ?? 0;
          if (bulge > 0) {
            map.map(cx, cy, cz, true, smp);
            deposit(smp.x[0], smp.x[1], smp.x[2], bulge * m, 0);
          }
          const disc = loc.totalDens - bulge;
          map.map(cx, cy, cz, false, smp);
          deposit(smp.x[0], smp.x[1], smp.x[2], disc * m, disc * loc.sfFrac * m);
        }
      }
    }
  });
  return { dens, sf };
}

function sampleMergerVolume(
  vol: MergerDensityVolume,
  x: number,
  y: number,
  z: number,
): { totalDens: number; sfFrac: number } {
  const N = MERGER_GRID_N;
  const invSpan = N / (2.0 * MERGER_GRID_BOUND);
  const fx = (x + MERGER_GRID_BOUND) * invSpan - 0.5;
  const fy = (y + MERGER_GRID_BOUND) * invSpan - 0.5;
  const fz = (z + MERGER_GRID_BOUND) * invSpan - 0.5;
  let gD = 0;
  let gSf = 0;
  if (fx >= 0 && fx < N - 1 && fy >= 0 && fy < N - 1 && fz >= 0 && fz < N - 1) {
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const ty = fy - iy;
    const tz = fz - iz;
    for (let dz = 0; dz <= 1; dz++) {
      const wz = dz === 0 ? 1 - tz : tz;
      for (let dy = 0; dy <= 1; dy++) {
        const wy = (dy === 0 ? 1 - ty : ty) * wz;
        for (let dx = 0; dx <= 1; dx++) {
          const w = (dx === 0 ? 1 - tx : tx) * wy;
          const idx = ((iz + dz) * N + (iy + dy)) * N + (ix + dx);
          gD += vol.dens[idx]! * w;
          gSf += vol.sf[idx]! * w;
        }
      }
    }
  }
  return {
    totalDens: gD,
    sfFrac: gD > 1e-6 ? Math.min(1.0, gSf / gD) : 0,
  };
}

/** Stellar density and star-forming fraction at (x, y, z). */
export function evalLocalGalaxyDensity3D(
  ctx: GalaxyStructureContext,
  x: number,
  y: number,
  z: number,
  mergerVol?: MergerDensityVolume | null,
  column?: ReturnType<typeof evalSpiralResponse>,
): { totalDens: number; bulgeDens?: number; sfFrac: number } {
  const p = ctx.params;
  if (p.subjectMode === 'star' || p.subjectMode === 'artefact') {
    return { totalDens: 0, sfFrac: 0 };
  }
  if (mergerVol) {
    return sampleMergerVolume(mergerVol, x, y, z);
  }

  const rCyl = Math.hypot(x, y);
  const phi = Math.atan2(y, x);
  const zWarp = evalDiscWarpZ(ctx, rCyl, phi);
  const dz = z - zWarp;

  const rEff = Math.max(p.bulgeSize * (1.0 + 0.45 * ctx.wEllip), 0.06);
  const qFlat = Math.min(Math.max(p.bulgeFlat, 0.22), 1.0);
  const cB = Math.cos(ctx.barAngleRad);
  const sB = Math.sin(ctx.barAngleRad);
  const lx = cB * x + sB * y;
  const ly = -sB * x + cB * y;
  const rSph = p.prolate
    ? Math.hypot(lx, ly / qFlat, z / (qFlat * 0.96))
    : Math.hypot(lx, ly / 0.93, z / qFlat);
  const bulgeD =
    p.bulge *
    2.35 *
    Math.exp(-2.05 * Math.pow(rSph / rEff, 1.0 / Math.max(Math.min(p.sersicN, 4.5) * 0.55, 0.85)));

  let discD = 0;
  let sfFrac = 0;
  const qRad = p.quenchRadius ?? 0;
  const qAct = smoothstep01(0.0, 0.22, qRad);
  const qGate = 1.0 - qAct * (1.0 - 1.0 / (1.0 + Math.exp(-(rCyl - qRad) / 0.16)));
  const knotsCont = Math.min(Math.max(p.knots, 0.0), 1.2);

  if (ctx.wEllip < 0.98 && rCyl < 5.2) {
    const hz = Math.max(p.thick * 0.68, 0.015);
    const vert = Math.exp(-Math.abs(dz) / hz);
    const dustRadial = ctx.gas ? 0 : Math.exp(-rCyl / (LOCAL_DUST_RD_RATIO * SCENE_RD));
    const radial = ctx.potential || ctx.gas ? Math.exp(-rCyl / SCENE_RD) : dustRadial;
    const sp = column ?? evalSpiralResponse(ctx, rCyl, phi, 0);
    const barGap = evalBarSweptGap(ctx, x, y);
    const armMod =
      1.0 - 0.55 * p.armStrength + p.armStrength * (2.6 * sp.ridge + 0.85 * sp.spurRidge);
    discD = (1.0 - p.bulge) * (1.0 - ctx.wEllip) * radial * vert * Math.max(armMod, 0.18) * barGap;

    // Bar shaft + orthogonal x2 ILR nuclear ring + leading bar dust shocks!
    const bLen = Math.max(p.barLen, 0.25);
    const aX2 = ctx.rings?.x2 ?? 0.17 * bLen;
    // The ILR can extend beyond the old bar-shaft bounding box.
    const halfWidth = ctx.rings ? Math.max(bLen, 1.7 * aX2) : bLen;
    if (p.bar > 1e-3 && Math.abs(lx) < bLen * 1.08 && Math.abs(ly) < halfWidth) {
      const barEnv =
        p.bar *
        0.95 *
        barShape(lx / bLen, ly / bLen, p.barWidth ?? BAR_Q) *
        Math.exp(-Math.abs(dz) / (hz * 1.25));
      discD += barEnv * (1.0 - p.bulge);

      // The camera sees the same orthogonal x2 ring as the macro catalogue.
      const bX2 = 0.76 * aX2;
      const rX2 = Math.hypot(lx / Math.max(bX2, 0.02), ly / Math.max(aX2, 0.02));
      const dNuc = p.bar * Math.exp(-Math.pow((rX2 - 1.0) / 0.22, 2)) * Math.exp(-Math.abs(dz) / (hz * 0.7));
      discD += 1.35 * dNuc;
      sfFrac = Math.max(sfFrac, Math.min(1.0, 0.85 * dNuc * knotsCont * qGate));
    }

    sfFrac = Math.max(
      sfFrac,
      Math.min(1.0, (0.14 + 0.86 * Math.max(sp.ridge, sp.spurRidge * 0.72)) * knotsCont * qGate * barGap),
    );
  }

  if (ctx.wEllip > 0.02 && p.dust > 1e-3) {
    // Cen A orthogonal (~78 deg minor-axis) S-warped dust ring density for deep zoom!
    const laneTilt = p.prolate ? 1.34 : 1.24 + 0.18 * Math.min(p.warpStrength ?? 0.35, 1.0);
    const ct = Math.cos(laneTilt);
    const st = Math.sin(laneTilt);
    const lyL = ct * y + st * z;
    const lzL = -st * y + ct * z;
    const rL = Math.hypot(x, lyL);
    const phiL = Math.atan2(lyL, x);
    if (rL < 1.75 * rEff) {
      const wAmp = 0.18 + 0.42 * (p.warpStrength ?? 0.35);
      const warpZ = wAmp * Math.pow(rL / rEff, 1.38) * rEff * Math.sin(phiL - 0.42);
      const dLane =
        ctx.wEllip *
        Math.exp(-Math.abs(lzL - warpZ) / Math.max(0.032 * rEff, 0.008)) *
        Math.exp(-Math.pow((rL / rEff - 0.88) / 0.55, 2));
      sfFrac = Math.max(sfFrac, Math.min(1.0, 0.75 * dLane * knotsCont * qGate));
    }
  }

  const coll = p.collisionalRing ?? 0;
  if (coll > 1e-3) {
    const dRim = Math.exp(-Math.pow((rCyl - 2.38) / 0.16, 2)) * Math.exp(-Math.abs(z) / 0.06);
    discD += dRim * 1.6 * coll;
    sfFrac = Math.max(sfFrac, dRim * 0.9 * coll);
  }
  const polar = p.polarRing ?? 0;
  if (polar > 1e-3) {
    const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
    const lyP = Math.cos(tilt) * y + Math.sin(tilt) * z;
    const lzP = -Math.sin(tilt) * y + Math.cos(tilt) * z;
    const rP = Math.hypot(x, lyP);
    if (rP > 1.25 && rP < 2.6 && Math.abs(lzP) < 0.18) {
      const wP = polar * Math.exp(-Math.abs(lzP) / 0.055);
      discD += 0.95 * wP;
      sfFrac = Math.max(sfFrac, 0.65 * wP * Math.max(knotsCont, 0.35));
    }
  }
  const sep = p.mergerSep ?? 0;
  if (sep > 1e-3) {
    const sepGate = smoothstep01(0.0, 0.45, sep);
    const mAng = ((p.mergerAngleDeg ?? 38) * Math.PI) / 180;
    const cx = sep * Math.cos(mAng);
    const cy = sep * Math.sin(mAng);
    const cz = sep * 0.16 * Math.sin(mAng * 1.5);
    const dComp = Math.hypot(x - cx, y - cy, (z - cz) * 2.2);
    if (dComp < 2.2) {
      discD += 1.15 * sepGate * Math.exp(-dComp / 0.75);
      sfFrac = Math.max(sfFrac, 0.65 * sepGate * Math.exp(-dComp / 0.9));
    }
  }
  const ram = p.ramPressure ?? 0;
  if (ram > 1e-3) {
    const cRam = Math.cos(ctx.ramAngleRad);
    const sRam = Math.sin(ctx.ramAngleRad);
    const along = x * cRam + y * sRam;
    const lat = Math.abs(-x * sRam + y * cRam);
    if (along > 0.4 && along < 4.5 && lat < 1.25 && Math.abs(z + 0.14 * along) < 0.25) {
      const wWake = ram * Math.exp(-0.35 * along) * Math.exp(-lat * 1.2);
      discD += 0.55 * wWake;
      sfFrac = Math.max(sfFrac, 0.88 * wWake);
    }
  }

  return {
    totalDens: Math.min(bulgeD + discD, 4.2),
    // Preserve the bulge fraction when the combined density saturates.
    bulgeDens: bulgeD * (4.2 / Math.max(4.2, bulgeD + discD)),
    sfFrac: Math.min(Math.max(sfFrac, 0), 1),
  };
}

/**
 * 15-level SpaceEngine geometric clipmap covering 1.35x .. 16,384x+ zoom
 * Cell sizes run from 0.80 to 4.88e-5 scene units. Multiply by kpcPerUnit for kpc.
 */
// Intersect the optical axis with the disc in double precision. Near
// grazing incidence smoothly favour closest approach to the nucleus.
function stellarFocus(camera:CameraState) {
  const {eye,axial}=cameraFrame(camera);
  const z=cameraRotationMatrix(camera)[8]!;
  const tOrigin=Math.max(0,axial);
  const plane=Math.max(0,eye[2]/(z || 1));
  const tRayTarget=tOrigin+smoothstep01(.05,.35,Math.abs(z))*(plane-tOrigin);
  return {tOrigin,tRayTarget};
}

// Companions can be 0.03 cells outside their primary's cell. Include
// that reach in the broad phase while keeping the 1.96 radial taper.
const cellReach = (level: number) => level >= binaryLevel ? 1.99 : 1.96;

const CLIPMAP_LEVELS = Array.from({length:CLIPMAP_DEPTH},(_,i)=>({
  level:i+1, cellSize:CLIPMAP_CELL*2**-i,
}));

// Shared by the worker and the synchronous streamer. Each level has a
// different focus in the transition between local and external views.
// Reserve slots only for levels whose cells subtend at least 20 pixels.
export function stellarLevels(focalPx:number, targetDepth:number, distanceToGalaxy:number, near:number) {
  let count=0;
  for (const {cellSize:cs} of CLIPMAP_LEVELS) {
    const focus=smoothstep01(1.15*cs,2.4*cs,distanceToGalaxy)*targetDepth;
    const footprint=pixelFootprint(Math.max(focus,1.05*cs,near),focalPx);
    if (cs < 20*footprint || (focus<near && 1.96*cs<=near*.35)) break;
    count++;
  }
  return count;
}

/** Pre-sorted symmetric 5x5x5 cell offsets (125 entries, zero per-frame allocations!). */
const SORTED_CELL_OFFSETS_5X5X5: readonly [number, number, number][] = (() => {
  const arr: [number, number, number, number][] = [];
  for (let dz = -2; dz <= 2; dz++) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        arr.push([dx, dy, dz, dx * dx + dy * dy + dz * dz]);
      }
    }
  }
  arr.sort((a, b) => a[3] - b[3]);
  return arr.map(([dx, dy, dz]) => [dx, dy, dz]);
})();

const EMPTY_CELL_F32 = new Float32Array(0);

/** Procedural point stars the solar-neighbourhood catalogue owns are not written. */
function catalogueFilter(p: ProceduralGalaxyParams) {
  if (!p.solarNeighbourhood) return undefined;
  const kpc = p.kpcPerUnit ?? 1;
  return (x: number, y: number, z: number, lum: number) => !ownedByCatalogue(x, y, z, lum, kpc);
}

// Two spectral classes per component for the base catalogue and per
// hierarchy level for the dynamic disc. No other flags vary within either.
const pointMeta = Uint32Array.from({length: 32}, (_, i) =>
  packPopulationBits(i & 1, i >> 1, SplatProvenance.PROCEDURAL_SUB_PSF_LOD,
    packSplatFlags({archetype: SplatArchetype.POINT_STAR})));
const dynamicMeta = Uint32Array.from({length: 16}, (_, i) =>
  packPopulationBits(i & 1, SplatComponent.DISC, SplatProvenance.PROCEDURAL_SUB_PSF_LOD,
    packSplatFlags({archetype: SplatArchetype.POINT_STAR, hierarchyLevel: i >> 1})));

// Only for procedural point stars. The base prefix and the cell scratch
// buffer both start zeroed and never write the dust, nebular or quaternion
// xyz lanes. Measured stars with nonzero extra fields use writer.emit.
function writePoint(writer: SplatBufferWriter, x: number, y: number, z: number,
  lum: number, age: number, logZ: number, scale: number, meta: number, seed: number) {
  const j = writer.count++ * RADIATIVE_SPLAT_3D_FLOATS;
  writer.buf[j + Word.pos] = x;
  writer.buf[j + Word.pos + 1] = y;
  writer.buf[j + Word.pos + 2] = z;
  writer.words[j + Word.meta] = meta;
  writer.buf[j + Word.scale] = writer.buf[j + Word.scale + 1] = writer.buf[j + Word.scale + 2] = scale;
  writer.buf[j + Word.quat + 3] = 1;
  writer.buf[j + Word.log_amp] = lum <= 1e-9 ? -22 : invSoftplusF32(lum);
  writer.words[j + Word.spec01] = packHalf2x16AsU32(age, logZ);
  writer.words[j + Word.seed_id] = seed;
}

const maxFieldStars = 76;
/** Cells the renderer keeps, least recently seen dropped first. */
export const HELD_CELLS = 8192;

// Reusable SoA scratch buffer for baseStars generation (zero 24,000-object heap churn!)
let baseStarScratchCap = 0;
let baseStarF32 = new Float32Array(0);
const BASE_STAR_STRIDE = 7;

// Seed-only variates survive geometry, gas and population edits. Keep
// doubles through normalization so warm and cold catalogues pack alike.
// Cache at most two prefixes (the two progenitors of an interacting pair).
const DRAW_STRIDE = 9;
const drawCache = new Map<number, Float64Array>();
function baseDraws(seed: number, count: number) {
  const prior = drawCache.get(seed);
  const size = count * DRAW_STRIDE;
  if (prior && prior.length >= size) return prior;
  const data = new Float64Array(size);
  if (prior) data.set(prior);
  for (let i = (prior?.length ?? 0) / DRAW_STRIDE; i < count; i++) {
    const [h0, h1, h2, h3] = pcg4d(seed, STREAM_OCTREE_BASE, i, 0);
    const [h4, h5, h6, h7] = pcg4d(seed, STREAM_OCTREE_BASE, i, 1);
    const u0 = u32ToF01(h0);
    const u1 = Math.max(u32ToF01(h1), 1e-6);
    const u2 = Math.max(u32ToF01(h2), 1e-6);
    const u3 = u32ToF01(h3);
    const g1 = boxMullerF32(Math.max(u32ToF01(h4), 1e-6), u32ToF01(h5));
    const g2 = boxMullerF32(Math.max(u32ToF01(h6), 1e-6), u32ToF01(h7));

    const j = i * DRAW_STRIDE;
    data[j] = u0;
    data[j+1] = u1;
    data[j+2] = u2;
    data[j+3] = u3;
    data[j+4] = g1;
    data[j+5] = g2;
    data[j+6] = relativeStarLuminosity(u32ToF01(h2 ^ h6));
    data[j+7] = u32ToF01(h0 ^ h5);
    data[j+8] = -(Math.log(u1) + Math.log(u2));
  }
  if (!prior && drawCache.size === 2) drawCache.delete(drawCache.keys().next().value!);
  drawCache.set(seed, data);
  return data;
}

function ensureBaseStarScratch(n: number): Float32Array {
  if (n > baseStarScratchCap) {
    baseStarScratchCap = Math.max(n, 24576);
    baseStarF32 = new Float32Array(baseStarScratchCap * BASE_STAR_STRIDE);
  }
  return baseStarF32;
}

export interface PrefetchedStarfieldCell {
  key53: number;
  /** One buffer may hold a whole batch: this cell is `bytes` long from `offset`. */
  buffer: ArrayBuffer;
  offset?: number;
  bytes?: number;
  /** Indices into the same modelKey's frozen anchors. -1 marks no young-cluster owner. */
  sourceAnchors?: ArrayBuffer;
}

interface CachedCellEntry {
  block: Float32Array;
  sourceAnchors?: Int32Array;
}

/**
 * Level-0 resolved stars of one isolated galaxy spec, in its canonical frame. `budgetNStellar` is the
 * scene's macro budget (tier and scrub detection are scene-wide) and `countShare` this spec's share
 * of the star count, so composing specs never multiplies the star budget.
 */
export function generateBaseStars(
  ctx: GalaxyStructureContext,
  resolvedStarLum1e6LsunR: number,
  budgetNStellar: number,
  countShare: number,
  births = ctx.gas ? ctx.anchors.filter(a => a.kind === 1) : [],
): { buf: Float32Array<ArrayBuffer>; count: number } {
  const p = ctx.params;
  const isScrub = budgetNStellar > 1800 && budgetNStellar <= 3500;
  const budgets = tierBudgets(p.qualityTier, isScrub);
  const rawTarget = budgetNStellar < 1000 ? 0 : budgets.baseResolvedStars;
  // Smooth C1 star count scaling across wEllip (ZERO knots < 0.12 or bulge > 0.80 6.25x jump!)
  const sfSignal = Math.min(
    1.0,
    Math.max(p.knots, (p.polarRing ?? 0) * 0.7, (p.collisionalRing ?? 0) * 0.8),
  );
  const ellipMult = 0.22 + 0.78 * smoothstep01(0.0, 0.45, sfSignal);
  const countMult = ctx.wEllip * ellipMult + (1.0 - ctx.wEllip) * 1.0;
  const nStars = Math.round(rawTarget * countMult * countShare);
  // How bright a star is does not hang on how many are drawn: all settings share out the light as the usual one does, and
  // scene/stellar-partition.ts brings those that are drawn to the light the picture has for them.
  const nShared = rawTarget ? Math.round(tierBudgets(undefined).baseResolvedStars * countMult * countShare) : 0, nMade = Math.max(nStars, nShared);

  const catalogue = p.solarNeighbourhood ? catalogueStars(p.kpcPerUnit ?? 1) : [];
  if (nStars <= 0 && !catalogue.length) {
    return { buf: new Float32Array(new ArrayBuffer(0)), count: 0 };
  }

  const writer = new SplatBufferWriter(nStars + catalogue.length);
  const keep = catalogueFilter(p);
  const seed = p.seed >>> 0;

  // The spheroid is already fully accounted for in the volume. Resolved
  // light comes from the remaining disc or extended halo population.
  const time = p.stellarTimeMyr ?? 0;
  const mixing = Math.max(0, Math.min(1, p.stellarMixing ?? 0));
  // Many stars share a birth site. Only their individual age and offsets
  // vary, so evaluate the rotation curve just once per site.
  const hubs = ctx.sfComplexes.map(hub => ({
    ...hub,
    drift: evalSpiralKinematics(ctx, hub.rShock).driftPerUnitTime,
    cos: Math.cos(hub.tangentAngle), sin: Math.sin(hub.tangentAngle),
  }));
  const scratch = ensureBaseStarScratch(nMade);
  const draws = baseDraws(seed, nMade);
  let wSum = 0;

  const sep = p.mergerSep ?? 0;
  const sepStr = smoothstep01(0.0, 0.45, sep);
  const coll = Math.min(Math.max(p.collisionalRing ?? 0, 0), 1.0);
  const ram = Math.min(Math.max(p.ramPressure ?? 0, 0), 1.0);
  const polar = Math.min(Math.max(p.polarRing ?? 0, 0), 1.0);
  const knotsCont = Math.min(Math.max(p.knots, 0.0), 1.0);
  const aBlend = Math.pow(Math.min(Math.max(p.armStrength, 0.0), 1.0), 0.72);
  const aPos = smoothstep01(0, .55, p.armStrength) * smoothstep01(0, 1, p.arms);
  const rMin = 0.12 + ctx.wBar * (barTipRadius(ctx) - 0.12);
  const haloShare = ctx.wEllip * (1 - .45 * polar);

  for (let i = 0; i < nMade; i++) {
    const j = i * DRAW_STRIDE;
    const u0 = draws[j]!, u1 = draws[j+1]!, u2 = draws[j+2]!, u3 = draws[j+3]!;
    const g1 = draws[j+4]!, g2 = draws[j+5]!, relative = draws[j+6]!;
    const uHr = draws[j+7]!, radial = draws[j+8]!;

    let x = 0;
    let y = 0;
    let z = 0;
    let w = 1.0;
    let age = 8.5;
    let logZ = 0.0;
    let comp: number = SplatComponent.DISC;

    if (u0 < haloShare) {
      const sig = (.18 + 1.4 * u1) * (1 + .3 * (p.gcSwarm ?? 0));
      const qFlat = Math.min(Math.max(p.bulgeFlat, 0.22), 1.0);
      const gZ = boxMullerF32(u2, Math.max(u3, 1e-6));
      const lx = g1 * sig;
      const ly = g2 * sig * (p.prolate ? qFlat : 0.93);
      const lz = gZ * sig * (p.prolate ? qFlat * 0.96 : qFlat);
      const cB = Math.cos(ctx.barAngleRad);
      const sB = Math.sin(ctx.barAngleRad);
      x = cB * lx - sB * ly;
      y = sB * lx + cB * ly;
      z = lz;
      age = 9.82 + 0.28 * u3;
      logZ = -.25 - .4 * u1;
      w = maxPhysicalStarLum1e6LsunR(age) * relative;
      comp = SplatComponent.HALO;
    } else {
      const uSub = (u0 - haloShare) / Math.max(1.0 - haloShare, 1e-5);
      const collShare = 0.45 * coll;
      const sepShare = 0.34 * sepStr;
      const polarShare = 0.38 * polar;

      if (collShare > 1e-4 && uSub < collShare) {
        // Off-centre eccentric Cartwheel resolved stars (`cxRim = +0.24, cyRim = -0.09, qRim = 0.85, paRim = 0.34`)!
        const cxRim = 0.24;
        const cyRim = -0.09;
        const rRimBase = 2.34;
        const qRim = 0.85;
        const paRim = 0.34;
        const cPa = Math.cos(paRim);
        const sPa = Math.sin(paRim);
        const phi = 2 * Math.PI * u1;
        if (u2 < 0.74) {
          const dr = 0.32 * Math.pow(u3, 1.5);
          const rLoc = rRimBase - dr + g1 * 0.036 + 0.04 * Math.sin(3.0 * phi + 1.1);
          const lx = rLoc * Math.cos(phi);
          const ly = rLoc * qRim * Math.sin(phi);
          x = cxRim + cPa * lx - sPa * ly;
          y = cyRim + sPa * lx + cPa * ly;
          age = 6.42 + 2.1 * dr;
        } else {
          const r = 0.56 + u3 * 1.72;
          x = cxRim * u3 + r * Math.cos(phi);
          y = cyRim * u3 + r * qRim * Math.sin(phi);
          age = 8.55 + 0.9 * u3;
        }
        z = g2 * 0.024;
        logZ = -0.25;
        w = maxPhysicalStarLum1e6LsunR(age) * relative;
        comp = SplatComponent.RING;
      } else if (sepShare > 1e-4 && uSub < collShare + sepShare) {
        const sepSafe = Math.max(sep, 0.35);
        const mAng = ((p.mergerAngleDeg ?? 38) * Math.PI) / 180;
        const cx = sepSafe * Math.cos(mAng);
        const cy = sepSafe * Math.sin(mAng);
        const cz = sepSafe * 0.16 * Math.sin(mAng * 1.5);
        const compScale =
          Math.sqrt(Math.min(Math.max(p.mergerMassRatio ?? 0.55, 0.15), 1.0)) * 0.78;
        if (u3 < 0.32) {
          const isT1 = i % 2 === 0;
          const s = u1;
          const launch = isT1 ? mAng + Math.PI * 0.85 : mAng - 0.22;
          const sweep = launch + (isT1 ? 1.55 : -1.45) * Math.pow(s, 0.85);
          const rad = (0.65 + 3.8 * Math.pow(s, 1.08)) * (isT1 ? 1 : 0.92);
          x = (isT1 ? 0 : cx) + rad * Math.cos(sweep) + g1 * 0.11;
          y = (isT1 ? 0 : cy) + rad * Math.sin(sweep) + g2 * 0.11;
          z = (isT1 ? 0 : cz) + (isT1 ? 0.55 : -0.62) * s * (1.2 - 0.5 * s);
          age = 8.4 + 1.1 * s;
        } else {
          const r = Math.min(-(Math.log(u1) + Math.log(u2)) * 0.46 * compScale, 2.3 * compScale);
          const phi = 2 * Math.PI * u3;
          const tiltC = 0.58;
          const ly = r * Math.sin(phi);
          const lz = g2 * 0.03 * compScale;
          x = cx + r * Math.cos(phi);
          y = cy + Math.cos(tiltC) * ly - Math.sin(tiltC) * lz;
          z = cz + Math.sin(tiltC) * ly + Math.cos(tiltC) * lz;
          age = 6.7 + 2.6 * u2;
        }
        w = maxPhysicalStarLum1e6LsunR(age) * relative;
      } else if (polarShare > 1e-4 && uSub < collShare + sepShare + polarShare) {
        const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
        const r = 1.48 + 0.86 * u2;
        const armP = (i % 2) * Math.PI + 3.2 * Math.log(Math.max(r / 1.5, 0.2));
        const phi = u1 < 0.65 ? armP + g1 * 0.22 : 2 * Math.PI * u1;
        const ly = r * Math.sin(phi);
        const lz = 0.06 * (r - 1.5) * Math.sin(phi) + g2 * 0.032;
        x = r * Math.cos(phi);
        y = Math.cos(tilt) * ly - Math.sin(tilt) * lz;
        z = Math.sin(tilt) * ly + Math.cos(tilt) * lz;
        age = 6.8 + 1.8 * u3;
        logZ = -0.35;
        w = maxPhysicalStarLum1e6LsunR(age) * relative;
        comp = SplatComponent.RING;
      } else {
        let r = Math.min(radial * (ctx.potential ? SCENE_RD : 0.56), 4.4);
        let phi = 2 * Math.PI * u3;
        let inArm = false;
        let usedHubPos = false;

        const cohort = (p.irregularMode ?? 0) < .35 && i % 100 < 64
          ? associationClock(seed, i, time) : null;
        if (cohort) {
          if (i % 100 < 44 && ctx.sfComplexes.length > 0) {
            // 56% of spiral-arm supergiant stars cluster inside shared Soneira-Peebles SF hubs (zero uniform bead ribbons!)
            const hub = hubs[Math.min(hubs.length - 1, Math.floor(u1 * hubs.length))]!;
            const tMyr = cohort.ageMyr;
            const phiHub = hub.phiShock + hub.drift * (0.22 + tMyr * 0.032);
            const birth = births.length ? births[i % births.length] : undefined;
            const hx = birth?.x ?? hub.rShock * Math.cos(phiHub);
            const hy = birth?.y ?? hub.rShock * Math.sin(phiHub);
            const uEff = Math.max(u2, 0.11);
            const rLoc = Math.min(
              0.46 * hub.radius * Math.sqrt(Math.max(Math.pow(uEff, -1.15) - 1.0, 0.0)),
              2.8 * hub.radius,
            );
            const ageDisp = 0.0028 * Math.pow(tMyr, 0.85);
            const ctH = hub.cos;
            const stH = hub.sin;
            const dPar = rLoc * Math.cos(2.0 * Math.PI * u3) * 1.55 + g1 * (hub.radius * 0.25 + ageDisp);
            const dPerp = rLoc * Math.sin(2.0 * Math.PI * u3) * 0.70 + g2 * (hub.radius * 0.20 + ageDisp);
            const tx = hx + ctH * dPar - stH * dPerp;
            const ty = hy + stH * dPar + ctH * dPerp;
            x = (1 - aPos) * r * Math.cos(phi) + aPos * tx;
            y = (1 - aPos) * r * Math.sin(phi) + aPos * ty;
            r = Math.hypot(x, y);
            phi = Math.atan2(y, x);
            inArm = true;
            usedHubPos = true;
          } else {
            // Shifted Freeman (1970) exponential disc Gamma(2, 0.52) starting smoothly at rMin:
            // eliminates Math.max(rMin, r) boundary ring at r=0.16 while keeping true inner-disc concentration!
            r = rMin + Math.min(radial * 0.52, 3.55 - Math.min(rMin, 2.5));
            const m = Math.max(1, Math.min(p.arms, ctx.arms.length));
            const floor = Math.floor(m);
            const armK = Math.floor(u0 * floor);
            const kin = evalSpiralKinematics(ctx, r);
            const tMyr = cohort.ageMyr;
            const phaseTarget = kin.dustPhaseRad + kin.driftPerUnitTime * (0.24 + tMyr * 0.03);
            const scatter = ((0.15 + 0.35 * p.flocc) / Math.max(m * .5, 1)) * (1.7 - 0.7 * aBlend);
            const phiArm = spiralArmAngleAtR(ctx, armK, r, phaseTarget) + g1 * scatter;
            const next = floor === m ? phiArm :
              spiralArmAngleAtR(ctx, Math.floor(u0 * (floor+1)), r, phaseTarget) + g1 * scatter;
            phi = (1 - aPos) * phi + aPos * (phiArm + smoothstep01(floor, floor+1, m) * (next - phiArm));
            inArm = true;
          }
        } else if (p.bar > 1e-3 && uSub < collShare + sepShare + polarShare + 0.18 * p.bar) {
          const bLen = Math.max(p.barLen, 0.25);
          const [u, v] = barPoint(u1, u3, p.barWidth ?? BAR_Q);
          const lx = u * bLen, ly = v * bLen;
          x = Math.cos(ctx.barAngleRad) * lx - Math.sin(ctx.barAngleRad) * ly;
          y = Math.sin(ctx.barAngleRad) * lx + Math.cos(ctx.barAngleRad) * ly;
          r = Math.hypot(x, y);
          phi = Math.atan2(y, x);
          comp = SplatComponent.BAR;
        }

        if ((p.lopsidedM1 ?? 0) > 0 && comp === SplatComponent.DISC) {
          r *= 1.0 + (p.lopsidedM1 ?? 0) * 0.38 * Math.tanh(r) * Math.cos(phi - 0.6);
          usedHubPos = false;
        }

        if (comp !== SplatComponent.BAR && !usedHubPos) {
          x = r * Math.cos(phi);
          y = r * Math.sin(phi);
        }
        // Let associations flare into the outer stellar layer instead of
        // tracing a thin parallel ribbon all the way to the truncation.
        const flare = mixing * smoothstep01(1.45, 2.65, r);
        const zScale = inArm ? Math.max(p.thick * (.34 + .39 * flare), .014)
          : Math.max(p.thick * (.62 - .07 * mixing + .21 * flare), .018);
        z = evalDiscWarpZ(ctx, r, phi) + g2 * zScale;

        const [baseAge, baseZ, qGate] = evalTngStellarPopulation(
          ctx,
          r,
          Math.abs(g2) * zScale,
          inArm ? 0.85 * aBlend : 0.04,
          u0,
        );
        logZ = baseZ;
        // Short-lived (<25 Myr) sapphire OB supergiants stay strictly confined to spiral arms (<1% inter-arm runaways),
        // while phase-mixed (150 Myr - 1.2 Gyr) warm-white/golden A/F & red-clump giants populate the whole thin disc!
        const youngGate = knotsCont * qGate * (inArm ? aPos : .012);
        const association = cohort && uHr < .58;
        if (comp === SplatComponent.BAR) age = 9.45 + .55 * uHr;
        else if (association) age = 6 + Math.log10(1 + cohort.ageMyr);
        else age = Math.min(baseAge, 8.24 + 1.72 * uHr);
        // Associations still ride the corrugated gas layer they formed in.
        if (association && comp !== SplatComponent.BAR) z += evalCorrugationZ(ctx, x, y);

        // Physics fix: ICM ram pressure displaces ONLY collisional gas-born young stars (<80 Myr)!
        if (ram > 1e-4 && age < 7.9 && r > 1.02) {
          const windDot = Math.cos(phi - ctx.ramAngleRad);
          if (windDot > 0) {
            const tail = ram * 0.92 * Math.pow(r - 1.0, 1.2) * windDot * (1.0 - smoothstep01(7.2, 7.9, age));
            x += Math.cos(ctx.ramAngleRad) * tail;
            y += Math.sin(ctx.ramAngleRad) * tail;
            z -= 0.14 * tail;
          }
        }

        const barGap = comp === SplatComponent.DISC ? evalBarSweptGap(ctx, x, y) : 1.0;
        w = (maxPhysicalStarLum1e6LsunR(age) * relative) * (1.0 + 0.35 * aBlend * (inArm ? 1 : 0)) * barGap;
        if (association) w *= youngGate * cohort.weight * 4;
      }
    }

    const o = i * BASE_STAR_STRIDE;
    scratch[o + 0] = x;
    scratch[o + 1] = y;
    scratch[o + 2] = z;
    scratch[o + 3] = w;
    scratch[o + 4] = age;
    scratch[o + 5] = logZ;
    scratch[o + 6] = comp;
    if (i < nShared) wSum += w;
  }

  if (wSum > 1e-12) {
    // One common scale preserves the LF: the first `nShared` stars together have the light reserved for them.
    const scaleNorm = resolvedStarLum1e6LsunR / wSum;

    for (let i = 0; i < nStars; i++) {
      const o = i * BASE_STAR_STRIDE;
      const age = scratch[o + 4] ?? 9.2;
      const w = scratch[o + 3] ?? 0;
      const finalLum = w * scaleNorm;
      // The catalogue holds this star's light (scene/solar-neighbourhood.ts).
      if (keep && !keep(scratch[o]!, scratch[o + 1]!, scratch[o + 2]!, finalLum)) continue;
      const component = scratch[o + 6]!;
      writePoint(writer, scratch[o]!, scratch[o + 1]!, scratch[o + 2]!,
        finalLum, age, scratch[o + 5]!, .0005, pointMeta[2 * component + +(age < 7.5)]!, 200000 + i);
    }
  }
  // Point sources have no opacity or nebular component. Carry A_V and
  // the negative V flux scale there, keeping the nebular mixing weight zero. Negative
  // detail tags measurements independently of their colour.
  // Offset by one so an unreddened star survives half-float packing.
  // Points have no orientation. Store the reference observer in quaternion xyz.
  catalogue.forEach((star, i) => {
    writer.emit({
      x: star.x, y: star.y, z: star.z, sx: .0005, sy: .0005, sz: .0005,
      qx: SUN_POSITION[0], qy: SUN_POSITION[1], qz: SUN_POSITION[2], qw: 1,
      lum1e6Lsun: star.lum1e6LsunR, u0: star.age, u1: CATALOGUE_LOG_Z, tauV0: star.av, microDetail: -1 - star.depth, dustOrNeb: -star.visualScale,
      clsId: +(star.age < 7.5), component: SplatComponent.DISC, archetype: SplatArchetype.POINT_STAR,
      provenance: SplatProvenance.PROCEDURAL_SUB_PSF_LOD, seedId: 400000 + i,
    });
  });

  return {
    buf: writer.buf.subarray(0, writer.count * RADIATIVE_SPLAT_3D_FLOATS) as Float32Array<ArrayBuffer>,
    count: writer.count,
  };
}

/** Resolve and place a progenitor independently. Use the canonical
 * context before birth anchors are appended by the macro emitter. */
export function placedStars(ctx: GalaxyStructureContext, map: DeformationMap | null, budget: number) {
  const part = generateBaseStars(ctx, resolvedStarLumOf(ctx.params, ctx),
    budget, ctx.params.nStellar / Math.max(budget, 1));
  if (ctx.hii) part.buf = joinStars([part, regionStars(ctx)], false);
  part.count = part.buf.length / RADIATIVE_SPLAT_3D_FLOATS;
  if (map) placeBaseCatalogue(part.buf, part.count, map);
  return part;
}

/** The brightest stars of the clusters that light nebulae, in the galaxy's own frame. */
export function regionStars(ctx: GalaxyStructureContext): { buf: Float32Array<ArrayBuffer>; count: number } {
  const seed = ctx.params.seed >>> 0, hii = ctx.hii, gas = ctx.gas;
  if (!hii || !gas || ctx.params.enableCameraStars === false) return { buf: new Float32Array(new ArrayBuffer(0)), count: 0 };
  // By cluster, not by region: which clusters share a front changes with the disc's height, a star's number may not.
  const pc = 1000 * gas.kpcPerUnit, all = hii.clusters.flatMap(c => clusterStars(c, seed, pc).stars.map(s => ({ c, s }))).sort((a, b) => a.s.key - b.s.key);
  const writer = new SplatBufferWriter(all.length);
  for (const { c, s } of all) writePoint(writer, c.centre[0] + s.at[0] / pc, c.centre[1] + s.at[1] / pc, c.centre[2] + s.at[2] / pc,
      gas.ionised.mappedStars * c.massMsun / hii.mass * s.light, 6 + Math.log10(Math.max(c.ageMyr, 1)), c.logZ, .0005, pointMeta[2 * SplatComponent.DISC + 1]!, 500000 + writer.count);
  return { buf: writer.buf.subarray(0, writer.count * RADIATIVE_SPLAT_3D_FLOATS) as Float32Array<ArrayBuffer>, count: writer.count };
}

/** galaxies: each part is a galaxy of its own, whose seeds must stay apart. */
export function joinStars(parts: { buf: Float32Array<ArrayBuffer>; count: number }[], galaxies = true) {
  const total = parts.reduce((n, part) => n + part.count, 0);
  const buf = new Float32Array(total * RADIATIVE_SPLAT_3D_FLOATS);
  const words = new Uint32Array(buf.buffer);
  let offset = 0;
  parts.forEach((part, gi) => {
    copySplatRecords(buf, offset, part.buf, part.count);
    if (galaxies && gi > 0) {
      for (let i = offset; i < offset + part.count; i++) {
        const o = i * RADIATIVE_SPLAT_3D_FLOATS + Word.seed_id;
        words[o] = (words[o]! + (gi << 24)) >>> 0;
      }
    }
    offset += part.count;
  });
  return buf;
}

/** World-space octree density for a composed scene (see `buildSceneDensityVolume`). */
function sceneDensityVolumeFor(p: ProceduralGalaxyParams): MergerDensityVolume {
  const scene = buildGalaxyScene(p);
  return buildSceneDensityVolume(
    scene,
    scene.galaxies.map((g) => buildGalaxyStructureContext(g.spec.params, !scene.dynamics)),
  );
}

// Foreground counts and dust sampling do not affect stellar kinematics,
// birth anchors or the LF. Mergers split budgets, so retain all inputs.
// The worker uses this as a placement hint. The renderer still checks
// the generated luminosity and the ordered anchors before accepting a hit.
export function starInputs(p: ProceduralGalaxyParams, gasColumn = false) {
  return JSON.stringify(isComposed(p) ? p : {
    ...p, nFgStars: 0, nDustEmit: 0, enableFractalDust: undefined,
    dust: gasColumn ? undefined : p.dust,
  });
}

export class CameraStarfieldRefiner {
  /** How far beyond the picture's edge a star can stand and still be seen in it, radians: a hole beside the picture bends its light (body/parts.ts StarBend). */
  past = 0;
  private modelKey = '';
  private ctx: GalaxyStructureContext | null = null;
  // The global view draws the mapped base catalogue without querying
  // octree density. Construct the identical grid on its first real query.
  private volume: MergerDensityVolume | null = null;
  private buildVolume: (() => MergerDensityVolume) | null = null;
  private get mergerVol() {
    if (this.buildVolume) {
      this.volume = this.buildVolume();
      this.buildVolume = null;
    }
    return this.volume;
  }
  private anchorBuckets = new Map<number, ClusterNebulaAnchor[]>();
  private readonly anchorGridInv = 1.0 / 0.35; // 0.35 u 3D spatial anchor buckets

  private readonly stars: EditCache<Float32Array<ArrayBuffer>>;
  private baseStarsBuf: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(0));
  private baseStarCount = 0;

  private readonly cellCache = new Map<number, CachedCellEntry>();
  // A gas column owns all non-stellar cell products. Retain only the
  // admitted star records across a dust edit, never an admission decision.
  private readonly stellarCells = new Map<number, CachedCellEntry>();
  private stellarKey?: string;
  private prevCopiedCells = new Float64Array(0);
  private prevCopiedCount = -1;
  private compactWords = new Uint32Array(0);
  private compactCount = 0;
  private lastDebugBoxes: OctreeCellDebugBox[] = [];
  private lastPoseKey = '';
  private lastMemoStats: CameraStarfieldStats | null = null;
  private lastMemoSplatsRef: Float32Array | null = null;
  private lastMemoWeightsRef: Float32Array | null = null;
  private lastMemoSourceAnchorsRef: Int32Array | undefined;

  constructor(private readonly trackYoungAnchors = false, private readonly maxCachedCells = HELD_CELLS,
    historyBytes = 24 << 20) {
    this.stars = new EditCache(historyBytes);
  }

  /** Lightweight worker-side model setup (zero 24,000 baseStars synthesis!). */
  setWorkerContext(modelKey: string, ctx: GalaxyStructureContext): void {
    if (modelKey === this.modelKey && this.ctx) return;
    this.modelKey = modelKey;
    this.ctx = ctx;
    this.stellarCells.clear();
    this.stellarKey = undefined;
    this.cellCache.clear();
    this.prevCopiedCount = -1;
    this.compactCount = 0;
    this.lastPoseKey = '';
    this.lastMemoStats = null;
    this.anchorBuckets.clear();
    this.volume = null;
    this.buildVolume = isComposed(ctx.params) ? () => sceneDensityVolumeFor(ctx.params) : null;
  }

  /** Ingest zero-copy prefetched octree cell blocks computed off-thread by `lod-worker.ts`. */
  ingestPrefetchedCells(
    modelKey: string,
    entries: readonly PrefetchedStarfieldCell[],
  ): number {
    if (modelKey !== this.modelKey || entries.length === 0) return 0;
    let added = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]!;
      if (!this.cellCache.has(e.key53)) {
        const bytes = e.bytes ?? e.buffer.byteLength;
        let sourceAnchors: Int32Array | undefined;
        if (bytes % RADIATIVE_SPLAT_3D_BYTES !== 0) throw new Error('Truncated worker splat block');
        if (this.trackYoungAnchors && bytes !== 0) {
          const n = bytes / (RADIATIVE_SPLAT_3D_FLOATS * Float32Array.BYTES_PER_ELEMENT);
          if (!Number.isInteger(n) || e.sourceAnchors?.byteLength !== n * Int32Array.BYTES_PER_ELEMENT) continue;
          sourceAnchors = new Int32Array(e.sourceAnchors);
          if (sourceAnchors.some(id => id !== -1 && this.ctx?.anchors[id]?.kind !== 1)) continue;
        }
        this.insertCache(e.key53, bytes ? new Float32Array(e.buffer, e.offset ?? 0, bytes / 4) : EMPTY_CELL_F32, sourceAnchors);
        added++;
      }
    }
    return added;
  }

  /**
   * Off-thread Web Worker helper: generate up to `maxNewCells` octree cells along `camera` + velocity lookahead
   * that are not yet in `known`, returning raw transferable `ArrayBuffer`s. `known` gains every cell met.
   */
  generatePrefetchCellsForPoses(
    poses: readonly CameraState[],
    known: Set<number>,
    maxNewCells = 36,
    shard = 0,
    shards = 1,
  ): PrefetchedStarfieldCell[] {
    const out: PrefetchedStarfieldCell[] = [];
    if (!this.ctx || poses.length === 0) return out;

    for (let pIdx = 0; pIdx < poses.length && out.length < maxNewCells; pIdx++) {
      const camera = poses[pIdx]!;
      const rCam = cameraRotationMatrix(camera);
      const r20 = rCam[6] ?? 0;
      const r21 = rCam[7] ?? 0;
      const r22 = rCam[8] ?? 1;

      const focalPx = cameraFocalPx(camera);
      const { eye: [eyeX, eyeY, eyeZ], origin: [origX, origY, origZ], shift } = cameraFrame(camera);
      const nearClip = Math.max(camera.nearClip ?? .012,1.5e-4);
      const fwdX = -r20;
      const fwdY = -r21;
      const fwdZ = -r22;

      const pCtx = this.ctx.params;
      const rCylEye = Math.hypot(eyeX, eyeY);
      const phiEye = Math.atan2(eyeY, eyeX);
      const zMidEye = evalDiscWarpZ(this.ctx, Math.min(rCylEye, 4.5), phiEye);
      const hzEnv = Math.max(pCtx.thick * 1.35, 0.085);
      const dDisc = Math.hypot(Math.max(rCylEye - 3.4, 0.0), Math.max(Math.abs(eyeZ - zMidEye) - hzEnv, 0.0));
      const rSphEnv = this.ctx.wEllip > 0.5 ? 2.4 : Math.max(pCtx.bulgeSize * 1.4, 0.22);
      const dGalEye = Math.min(dDisc, Math.max(Math.hypot(rCylEye, eyeZ) - rSphEnv, 0.0));

      const {tOrigin,tRayTarget} = stellarFocus(camera);

      const levels = stellarLevels(focalPx,tRayTarget,dGalEye,nearClip);

      for (let lIdx = 0; lIdx < levels && out.length < maxNewCells; lIdx++) {
        const lt = CLIPMAP_LEVELS[lIdx]!;
        const cs = lt.cellSize;
        // Keep nearby shells eye-centred so rotation cannot reshuffle stars.
        const tFocus = smoothstep01(1.15 * cs, 2.40 * cs, dGalEye) * tRayTarget;
        const fx = eyeX + tFocus * fwdX;
        const fy = eyeY + tFocus * fwdY;
        const fz = eyeZ + tFocus * fwdZ;
        const cix = Math.floor(fx / cs);
        const ciy = Math.floor(fy / cs);
        const ciz = Math.floor(fz / cs);
        let hasBulgeLobe = false;
        if (lIdx <= 2 && dGalEye < 0.45 && tOrigin > 1.10 * cs && tOrigin < 3.6) {
          const bOrigin = Math.hypot(eyeX + tOrigin * fwdX, eyeY + tOrigin * fwdY, eyeZ + tOrigin * fwdZ);
          const bulgeCellPx = (focalPx / Math.max(tOrigin, nearClip)) * cs;
          hasBulgeLobe = bOrigin < 1.35 && bulgeCellPx > 24 && bulgeCellPx < 2900;
        }
        const nLobes = hasBulgeLobe ? 2 : 1;
        for (let lobe = 0; lobe < nLobes && out.length < maxNewCells; lobe++) {
          const lFx = lobe === 0 ? fx : 0.0;
          const lFy = lobe === 0 ? fy : 0.0;
          const lFz = lobe === 0 ? fz : 0.0;
          const lCix = lobe === 0 ? cix : 0;
          const lCiy = lobe === 0 ? ciy : 0;
          const lCiz = lobe === 0 ? ciz : 0;
          for (let oIdx = 0; oIdx < SORTED_CELL_OFFSETS_5X5X5.length && out.length < maxNewCells; oIdx++) {
            const off = SORTED_CELL_OFFSETS_5X5X5[oIdx]!;
            const ix = lCix + off[0];
            const iy = lCiy + off[1];
            const iz = lCiz + off[2];
            const bx = Math.max(ix * cs - lFx, 0.0, lFx - (ix + 1) * cs);
            const by = Math.max(iy * cs - lFy, 0.0, lFy - (iy + 1) * cs);
            const bz = Math.max(iz * cs - lFz, 0.0, lFz - (iz + 1) * cs);
            if (bx * bx + by * by + bz * bz >= (cellReach(lt.level) * cs) ** 2) continue;
            if (((ix + iy + iz) % shards + shards) % shards !== shard) continue;
            // The frame's own viewport test, a little wider for a bent path.
            const vx = (ix + .5) * cs - origX, vy = (iy + .5) * cs - origY, vz = (iz + .5) * cs - origZ;
            const radius = (lt.level >= binaryLevel ? .897 : .867) * cs;
            const depth = shift - r20 * vx - r21 * vy - r22 * vz;
            if (depth + radius <= nearClip) continue;
            if (depth > radius + nearClip) {
              const pad = 1.5 * radius * focalPx / Math.max(depth - radius, nearClip) + 40, k = focalPx / depth;
              if (Math.abs(rCam[0]! * vx + rCam[1]! * vy + rCam[2]! * vz) * k > camera.width / 2 + pad ||
                Math.abs(rCam[3]! * vx + rCam[4]! * vy + rCam[5]! * vz) * k > camera.height / 2 + pad) continue;
            }
            const key53 = encodeCellKey53(lt.level, ix, iy, iz);
            // Move a cell still in view to the young end.
            const held = known.delete(key53);
            known.add(key53);
            if (held) continue;
            const { block, sourceAnchors } = this.getOrGenerateOctreeCell(lt.level, ix, iy, iz, cs);
            const copy = new Float32Array(new ArrayBuffer(block.byteLength));
            copySplatRecords(copy, 0, block, block.length / RADIATIVE_SPLAT_3D_FLOATS);
            out.push({ key53, buffer: copy.buffer,
              ...(sourceAnchors ? { sourceAnchors: sourceAnchors.slice().buffer } : {}) });
          }
        }
      }
    }
    return out;
  }

  getModelKey(): string {
    return this.modelKey;
  }

  // Large associations span thousands of cells. Invert the old scatter:
  // gather only the visited buckets, in catalogue order, with the same
  // inclusive bounds and the same cap before the spherical test.
  private anchorBucket(bx: number, by: number, bz: number) {
    const key = encodeCellKey53(1, bx, by, bz);
    let list = this.anchorBuckets.get(key);
    if (list) return list;
    list = [];
    const inv = this.anchorGridInv;
    for (const a of this.ctx!.anchors) {
      const reach = Math.max(a.radius * 3.5, 0.04);
      if (Math.floor((a.x - reach) * inv) > bx || Math.floor((a.x + reach) * inv) < bx ||
          Math.floor((a.y - reach) * inv) > by || Math.floor((a.y + reach) * inv) < by ||
          Math.floor((a.z - reach) * inv) > bz || Math.floor((a.z + reach) * inv) < bz) continue;
      list.push(a);
      if (list.length === 24) break;
    }
    // Bound empty-space travel as well as populated buckets.
    if (this.anchorBuckets.size >= this.maxCachedCells) this.anchorBuckets.clear();
    this.anchorBuckets.set(key, list);
    return list;
  }

  private hasNearbyAnchor(cx: number, cy: number, cz: number, halfDiag: number): boolean {
    if (!this.ctx?.anchors.length) return false;
    const inv = this.anchorGridInv;
    const list = this.anchorBucket(Math.floor(cx * inv), Math.floor(cy * inv), Math.floor(cz * inv));
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      const maxD = a.radius * 3.5 + halfDiag;
      const dx = a.x - cx;
      const dy = a.y - cy;
      const dz = a.z - cz;
      if (dx * dx + dy * dy + dz * dz <= maxD * maxD) return true;
    }
    return false;
  }

  /** Build persistent Level-0 galaxy-wide resolved star granulation once per model change. */
  setModel(
    modelKey: string,
    ctx: GalaxyStructureContext,
    resolvedStarLum1e6LsunR: number,
    prepared?: Float32Array<ArrayBuffer>,
  ): { baseStars: Float32Array<ArrayBuffer>; baseCount: number } {
    const p = ctx.params;
    const merger = isComposed(p);
    // The elliptical dust lane also controls the young-star fraction.
    const independent = !merger && !!ctx.gas && ctx.useDustColumn && ctx.wEllip <= .02;
    const key = JSON.stringify([resolvedStarLum1e6LsunR, starInputs(p, independent),
      independent, ctx.anchors]);
    if (modelKey === this.modelKey && this.ctx === ctx && key === this.stellarKey) {
      return { baseStars: this.baseStarsBuf, baseCount: this.baseStarCount };
    }
    if (!independent || key !== this.stellarKey) this.stellarCells.clear();
    this.stellarKey = key;
    this.modelKey = modelKey;
    this.ctx = ctx;
    this.cellCache.clear();
    this.prevCopiedCount = -1;
    this.compactCount = 0;
    this.lastPoseKey = '';
    this.lastMemoStats = null;
    this.anchorBuckets.clear();

    if (
      p.enableCameraStars === false ||
      p.scaffoldOnly ||
      p.subjectMode === 'star' ||
      p.subjectMode === 'artefact' ||
      resolvedStarLum1e6LsunR <= 0
    ) {
      this.volume = this.buildVolume = null;
      this.baseStarsBuf = new Float32Array(new ArrayBuffer(0));
      this.baseStarCount = 0;
      return { baseStars: this.baseStarsBuf, baseCount: 0 };
    }

    const cached = this.stars.get(key) ?? prepared;
    if (prepared && prepared === cached) this.stars.put(key, prepared, prepared.buffer.byteLength);
    if (cached) {
      this.volume = null;
      this.buildVolume = merger ? () => sceneDensityVolumeFor(p) : null;
      this.baseStarsBuf = cached;
      this.baseStarCount = cached.length / RADIATIVE_SPLAT_3D_FLOATS;
      return {baseStars: cached, baseCount: this.baseStarCount};
    }
    if (merger) {
      // Composed scene: every galaxy's resolved stars come from its own spec, sampled in its
      // canonical frame and pushed through its deformation map, exactly like its macro splats.
      const scene = buildGalaxyScene(p);
      const ctxs = scene.galaxies.map((g) => buildGalaxyStructureContext(g.spec.params, !scene.dynamics));
      this.volume = null;
      this.buildVolume = () => buildSceneDensityVolume(scene, ctxs);
      this.baseStarsBuf = joinStars(scene.galaxies.map((g, gi) =>
        placedStars(ctxs[gi]!, g.map, p.nStellar)));
      this.stars.put(key, this.baseStarsBuf, this.baseStarsBuf.byteLength);
      this.baseStarCount = this.baseStarsBuf.length / RADIATIVE_SPLAT_3D_FLOATS;
      return { baseStars: this.baseStarsBuf, baseCount: this.baseStarCount };
    }

    this.volume = this.buildVolume = null;
    this.baseStarsBuf = joinStars([generateBaseStars(ctx, resolvedStarLum1e6LsunR - clusterStarLum(ctx), p.nStellar, 1), regionStars(ctx)], false);
    this.stars.put(key, this.baseStarsBuf, this.baseStarsBuf.byteLength);
    this.baseStarCount = this.baseStarsBuf.length / RADIATIVE_SPLAT_3D_FLOATS;
    return { baseStars: this.baseStarsBuf, baseCount: this.baseStarCount };
  }

  // One primary and at most one companion per rank. Cache a private
  // slice of the populated prefix and recycle the fixed-size staging area.
  private readonly cellWriter = new SplatBufferWriter(maxFieldStars * 2);

  /** The stars of one cell of level 1 and finer, wherever one looks from. */
  cell(level: number, ix: number, iy: number, iz: number): Float32Array { return this.ctx ? this.getOrGenerateOctreeCell(level, ix, iy, iz, CLIPMAP_CELL * 2 ** (1 - level)).block : EMPTY_CELL_F32; }

  private getOrGenerateOctreeCell(
    level: number,
    ix: number,
    iy: number,
    iz: number,
    cellSize: number,
  ): { block: Float32Array; sourceAnchors?: Int32Array; hit: boolean } {
    const key53 = encodeCellKey53(level, ix, iy, iz);
    const existing = this.cellCache.get(key53);
    if (existing) {
      this.cellCache.delete(key53);
      this.cellCache.set(key53, existing);
      return { block: existing.block, sourceAnchors: existing.sourceAnchors, hit: true };
    }

    const ctx = this.ctx!;
    const p = ctx.params;
    const seed = p.seed >>> 0;
    const minX = ix * cellSize;
    const minY = iy * cellSize;
    const minZ = iz * cellSize;
    const maxZ = minZ + cellSize;
    const cx = minX + 0.5 * cellSize;
    const cy = minY + 0.5 * cellSize;
    const cz = minZ + 0.5 * cellSize;

    const rMid = Math.hypot(cx, cy);
    const phiMid = Math.atan2(cy, cx);
    const zMidplane = evalDiscWarpZ(ctx, rMid, phiMid);
    const zProbe = Math.min(Math.max(zMidplane, minZ), maxZ);
    const peakDens = evalLocalGalaxyDensity3D(ctx, cx, cy, zProbe, this.mergerVol);

    // Anchors only affect admission in low-density cells. ClusterFrame
    // resolves their King ranks separately, with no duplicate emitters.
    if (peakDens.totalDens < 0.012 &&
        (level < 3 || !this.hasNearbyAnchor(cx, cy, cz, 0.87 * cellSize))) {
      this.insertCache(key53, EMPTY_CELL_F32);
      return { block: EMPTY_CELL_F32, hit: false };
    }

    const retained = this.stellarCells.get(key53);
    if (retained) {
      this.insertCache(key53, retained.block, retained.sourceAnchors);
      return { ...retained, hit: true };
    }

    const cellHash = hashCellKey(level, ix, iy, iz);
    const hzDisc = Math.max(p.thick * 0.62, 0.018);
    const slabFill = Math.min(1.0, (2.2 * hzDisc) / Math.max(cellSize, 1e-5));
    const effectiveDens = peakDens.totalDens * (0.35 + 0.65 * slabFill);
    // Multiscale volume-density taper at fine shells (level >= 7): keeps S3-S5 (L1..L6) densely populated
    // while preventing sub-parsec L8..L15 cells from exceeding physical parsec density or flooding the camera near-plane!
    const subParsecVolTaper = level <= 6 ? 1.0 : Math.max(0.06, Math.pow(0.58, level - 6));
    // The exponential disc is already down to ~4% of its central
    // density at the solar circle. Sample the local faint population
    // more deeply as the clipmap reaches individual stellar scales.
    const sampling = ctx.gas ? 1 + 12 * smoothstep01(1, 4, level) : 1;
    const fieldTargetStars = Math.min(maxFieldStars, Math.max(0, Math.round(effectiveDens * 68 * sampling * subParsecVolTaper)));
    if (fieldTargetStars <= 0) {
      this.insertCache(key53, EMPTY_CELL_F32);
      return { block: EMPTY_CELL_F32, hit: false };
    }

    const writer = this.cellWriter;
    writer.count = 0;
    const keep = catalogueFilter(p);
    const levelLumScale = (p.intrinsicLum1e6LsunR / 18000) * 0.072 * Math.pow(3.03, -level);
    const metaOffset = 2 * Math.min(level, 7);
    const localLF = p.localIsm && p.enablePopulationStars !== false && levelLumScale < faintCeiling;

    // Only star-forming cells use the three deterministic cluster hubs.
    const hubCount = level >= 3 && peakDens.sfFrac > 0.18 ? 3 : 0;
    const hubs: [number, number, number][] = [];
    for (let h = 0; h < hubCount; h++) {
      const [hx, hy, hz] = pcg4d(seed ^ cellHash, STREAM_OCTREE_BASE + 85, h, 0);
      hubs.push([
        minX + (0.15 + 0.70 * u32ToF01(hx)) * cellSize,
        minY + (0.15 + 0.70 * u32ToF01(hy)) * cellSize,
        Math.min(Math.max(zProbe + (u32ToF01(hz) - 0.5) * cellSize * 0.6, minZ), maxZ),
      ]);
    }

    const maxTrials = fieldTargetStars * 3;
    // A trial is a persistent candidate, independent of how many preceding
    // stars passed density rejection. Keep the same key for future systems.
    let starsEmitted = 0;
    for (let trial = 0; trial < maxTrials && starsEmitted < fieldTargetStars; trial++) {
      const [h0, h1, h2, h3] = pcg4d(seed ^ cellHash, STREAM_OCTREE_BASE + level, trial, 0);
      const [h4, h5] = pcg4d(seed ^ cellHash, STREAM_OCTREE_BASE + level, trial, 1);
      const uPop = u32ToF01(h4);

      let x = minX + u32ToF01(h0) * cellSize;
      let y = minY + u32ToF01(h1) * cellSize;
      let z = minZ + u32ToF01(h2) * cellSize;

      // Fractal EFF hub clustering in star-forming spiral arm cells (level >= 3)
      if (hubCount && uPop < 0.58 * peakDens.sfFrac) {
        const hub = hubs[trial % hubCount]!;
        const rEffHub = cellSize * 0.09 * Math.sqrt(Math.max(Math.pow(Math.max(u32ToF01(h0), 0.08), -1.6) - 1.0, 0.01));
        const thH = 2.0 * Math.PI * u32ToF01(h1);
        const czH = 2.0 * u32ToF01(h2) - 1.0;
        const szH = Math.sqrt(Math.max(1.0 - czH * czH, 0.0));
        x = Math.min(Math.max(hub[0] + rEffHub * szH * Math.cos(thH), minX), minX + cellSize * 0.999);
        y = Math.min(Math.max(hub[1] + rEffHub * szH * Math.sin(thH), minY), minY + cellSize * 0.999);
        z = Math.min(Math.max(hub[2] + rEffHub * czH * 0.7, minZ), maxZ);
      } else if (
        cellSize > 2.5 * hzDisc &&
        zMidplane >= minZ - hzDisc &&
        zMidplane <= maxZ + hzDisc &&
        (h0 & 3) !== 0
      ) {
        const uLap = u32ToF01(h2) * 2.0 - 1.0;
        const zCand =
          zMidplane +
          Math.sign(uLap) * hzDisc * 0.85 * Math.log(Math.max(1.0 - Math.abs(uLap) * 0.96, 1e-3));
        if (zCand >= minZ && zCand <= maxZ) z = zCand;
      }

      const uAccept = u32ToF01(h3);
      const loc = evalLocalGalaxyDensity3D(ctx, x, y, z, this.mergerVol);
      const acceptProb = loc.totalDens / Math.max(peakDens.totalDens * 1.05, 0.02);
      if (uAccept > acceptProb) continue;

      const uLum = u32ToF01(h5);
      const rCyl = Math.hypot(x, y);
      const [baseAge, logZ, qGateLoc] = evalTngStellarPopulation(ctx, rCyl, Math.abs(z), loc.sfFrac, uPop);
      let age = baseAge;
      const sfCut = loc.sfFrac > 0.05 ? loc.sfFrac * 0.62 : 0.0;
      if (sfCut > 0.0 && uPop < sfCut) {
        age = 6.42 + 1.45 * (uPop / Math.max(sfCut, 1e-3));
      } else if (ctx.wEllip < 0.5 && Math.abs(z) < hzDisc * 1.65 && uPop < sfCut + 0.24 * qGateLoc) {
        age = Math.min(baseAge, 7.68 + 1.08 * ((uPop - sfCut) / Math.max(0.24 * qGateLoc, 1e-3)));
      } else if (uPop > 0.68) {
        age = 9.55 + 0.52 * (uPop - 0.68);
      }
      let lum: number;
      if (localLF) {
        lum = sampleLocalStar(uLum, levelLumScale);
      } else {
        const supergiantTail =
          uLum > 0.964 ? 26.0 * Math.pow((uLum - 0.964) / 0.036, 2.35) : 0.0;
        const giantBranch = 3.2 * Math.pow(uLum, 6.2);
        const physCeil = maxPhysicalStarLum1e6LsunR(age) * 3.4;
        const rawLum = levelLumScale * mainSequenceWeight(uLum) * (0.085 + 1.15 * Math.pow(uLum, 2.15) + giantBranch + supergiantTail);
        const rEdd = rawLum / Math.max(physCeil, 1e-12);
        lum = physCeil * (rEdd / (1.0 + rEdd));
      }

      const primary = Math.max(lum, 1e-10);
      if (!keep || keep(x, y, z, primary)) {
        writePoint(writer, x, y, z, primary, age, logZ, .00015,
          dynamicMeta[metaOffset + +(age < 7.6)]!, cellHash + trial);
      }
      // Count the rank even if the catalogue owned this primary. Its
      // companion has its own independent catalogue test.
      starsEmitted++;

      // Field / OB visual binary companion at parsec zoom (level >= 8)
      if (level >= binaryLevel && u32ToF01(h3 ^ h4) < (age < 7.8 ? 0.55 : 0.34)) {
        const sepB = cellSize * binarySeparationCells(u32ToF01(h0 ^ h5));
        const angB = 2.0 * Math.PI * u32ToF01(h1 ^ h4);
        const qB = 0.28 + 0.62 * u32ToF01(h2 ^ h5);
        const ageB = Math.min(10.05, age + 0.45 * (1.0 - qB));
        const bx = x + sepB * Math.cos(angB);
        const by = y + sepB * Math.sin(angB);
        const bz = z + sepB * binaryVerticalScale * (uPop - 0.5);
        const companion = Math.max(lum * Math.pow(qB, 2.2), 1e-10);
        if (!keep || keep(bx, by, bz, companion)) {
          writePoint(writer, bx, by, bz, companion, ageB, logZ, .00015,
            dynamicMeta[metaOffset + +(ageB < 7.6)]!, cellHash + companionRank + trial);
        }
      }
    }

    const block = writer.buf.slice(0, writer.count * RADIATIVE_SPLAT_3D_FLOATS);
    const owners = this.trackYoungAnchors ? new Int32Array(writer.count).fill(-1) : undefined;
    this.insertCache(key53, block, owners);
    return { block, sourceAnchors: owners, hit: false };
  }

  private insertCache(key53: number, block: Float32Array, sourceAnchors?: Int32Array): void {
    if (this.cellCache.size >= this.maxCachedCells) {
      const oldest = this.cellCache.keys().next();
      if (!oldest.done) {
        this.cellCache.delete(oldest.value);
      }
    }
    const entry = { block, sourceAnchors };
    this.cellCache.set(key53, entry);
    if (this.stellarKey && this.ctx?.gas && this.ctx.useDustColumn && block.length) {
      this.stellarCells.delete(key53);
      this.stellarCells.set(key53, entry);
      if (this.stellarCells.size > this.maxCachedCells) {
        this.stellarCells.delete(this.stellarCells.keys().next().value!);
      }
    }
  }

  /** The stars held now: the galaxy's brightest, then the cells round the camera. */
  *held(): Generator<Float32Array> {
    yield this.baseStarsBuf;
    for (const cell of this.cellCache.values()) if (cell.block.length) yield cell.block;
  }

  getDebugOctreeBoxes(): readonly OctreeCellDebugBox[] {
    return this.lastDebugBoxes;
  }

  private curCopiedCells = new Float64Array(1024);

  /** Gather the union of the camera and bulge supports on the stellar
   * lattice. Cell keys identify whole blocks for incremental uploads. */
  updateDynamicOctree(
    camera: CameraState,
    outSplats: Float32Array,
    outWeights: Float32Array,
    weightStartIdx: number,
    maxDynamicSlots: number,
    collectDebug = false,
    outSourceAnchors?: Int32Array,
    projected = 0,
  ): CameraStarfieldStats {
    // Ownership is zero-based in outSplats, regardless of weightStartIdx. Only the active prefix is defined.
    if (outSourceAnchors && (!this.trackYoungAnchors || outSourceAnchors.length < maxDynamicSlots)) {
      throw new Error('Young-source ownership requires opt-in and one output slot per dynamic primitive');
    }
    this.lastDebugBoxes = [];
    const local = 1 - projected;
    if (
      !this.ctx ||
      this.ctx.params.enableCameraStars === false ||
      this.ctx.params.scaffoldOnly ||
      this.ctx.params.subjectMode === 'star' ||
      this.ctx.params.subjectMode === 'artefact' ||
      maxDynamicSlots <= 0 || (local === 0 && !!this.ctx.gas)
    ) {
      const changed = this.prevCopiedCount !== 0;
      this.prevCopiedCount = 0;
      this.lastPoseKey = '';
      return {
        baseStarCount: this.baseStarCount,
        dynamicPrimCount: 0,
        activeOctreeLevels: 0,
        cachedCells: this.cellCache.size,
        cellHits: 0,
        cellMisses: 0,
        splatsChanged: changed,
        weightsUnchanged: !changed,
      };
    }

    const poseKey = !collectDebug
      ? `${cameraViewKey(camera)}:${weightStartIdx}:${maxDynamicSlots}:${projected}:${this.past}`
      : '';
    if (
      poseKey !== '' &&
      poseKey === this.lastPoseKey &&
      this.lastMemoStats !== null &&
      this.lastMemoSplatsRef === outSplats &&
      this.lastMemoWeightsRef === outWeights &&
      this.lastMemoSourceAnchorsRef === outSourceAnchors
    ) {
      return {
        ...this.lastMemoStats,
        cachedCells: this.cellCache.size,
        cellMisses: 0,
        splatsChanged: false,
        weightsUnchanged: true,
      };
    }
    // Publish the complete spatial cut. Prefetch only changes the cost of
    // generating a cell. A deadline or birth tick here changes both visible
    // ranks and the normalisation of every other star in the population.
    const rCam = cameraRotationMatrix(camera);
    const r00 = rCam[0] ?? 1;
    const r01 = rCam[1] ?? 0;
    const r02 = rCam[2] ?? 0;
    const r10 = rCam[3] ?? 0;
    const r11 = rCam[4] ?? 1;
    const r12 = rCam[5] ?? 0;
    const r20 = rCam[6] ?? 0;
    const r21 = rCam[7] ?? 0;
    const r22 = rCam[8] ?? 1;

    const {origin:refOrig,shift} = cameraFrame(camera);
    const origX = refOrig[0] ?? 0;
    const origY = refOrig[1] ?? 0;
    const origZ = refOrig[2] ?? 0;

    const focalPx = cameraFocalPx(camera);

    const scrCx = 0.5 * camera.width;
    const scrCy = 0.5 * camera.height;
    const scrW = camera.width;
    const scrH = camera.height;
    // Pixels more on each side for stars whose light comes in bent.
    const more = (half: number) => this.past ? focalPx * Math.tan(Math.min(1.5, Math.atan(half / focalPx) + this.past)) - half : 0;
    const moreX = more(scrCx), moreY = more(scrCy);

    const [eyeX,eyeY,eyeZ] = cameraFrame(camera).eye;
    const nearClip = Math.max(camera.nearClip ?? .012,1.5e-4);
    const fwdX = -r20;
    const fwdY = -r21;
    const fwdZ = -r22;

    // Unified mode-invariant smooth 3D galaxy-volume distance (`0.0000` inside the disc/bulge -> SO(3) eye-centred;
    // smoothly tracks the damped central ray-galaxy intersection when outside the galaxy in BOTH Orbit and Fly!).
    const pCtx = this.ctx.params;
    const rCylEye = Math.hypot(eyeX, eyeY);
    const phiEye = Math.atan2(eyeY, eyeX);
    const zMidEye = evalDiscWarpZ(this.ctx, Math.min(rCylEye, 4.5), phiEye);
    const hzEnv = Math.max(pCtx.thick * 1.35, 0.085);
    const dDisc = Math.hypot(Math.max(rCylEye - 3.4, 0.0), Math.max(Math.abs(eyeZ - zMidEye) - hzEnv, 0.0));
    const rSphEnv = this.ctx.wEllip > 0.5 ? 2.4 : Math.max(pCtx.bulgeSize * 1.4, 0.22);
    const dGalEye = Math.min(dDisc, Math.max(Math.hypot(rCylEye, eyeZ) - rSphEnv, 0.0));

    const {tOrigin,tRayTarget} = stellarFocus(camera);

    const levels = stellarLevels(focalPx,tRayTarget,dGalEye,nearClip);

    let written = 0;
    let activeLvls = 0;
    let hits = 0;
    let misses = 0;
    let copiedCellCount = 0;

    // Evaluate both supports before imposing the storage limit. In the
    // ordinary case the cut fits directly in the upload buffers.
    let records = outSplats;
    let weights = outWeights;
    let owners = outSourceAnchors;
    const stride = RADIATIVE_SPLAT_3D_FLOATS;
    for (let lobe = 0; lobe < 2; lobe++) {
      const maxLIdx = lobe === 0 ? levels - 1 : 2;
      if (lobe === 1 && (dGalEye >= 0.45 || tOrigin >= 3.6)) break;

      for (let lIdx = 0; lIdx <= maxLIdx; lIdx++) {
        const lt = CLIPMAP_LEVELS[lIdx]!;
        const cs = lt.cellSize;

        // Keep nearby shells eye-centred so rotation cannot reshuffle stars.
        const tFocus = smoothstep01(1.15 * cs, 2.40 * cs, dGalEye) * tRayTarget;
        const fx = eyeX + tFocus * fwdX;
        const fy = eyeY + tFocus * fwdY;
        const fz = eyeZ + tFocus * fwdZ;

        // Never discard a point source because its parent exceeds the viewport.
        if (lobe === 0) activeLvls = lt.level;

        const cix = Math.floor(fx / cs);
        const ciy = Math.floor(fy / cs);
        const ciz = Math.floor(fz / cs);
        const cellBoundingRad = (lt.level >= binaryLevel ? .897 : .867) * cs;

        let wBulgeLobe = 0.0;
        if (lIdx <= 2 && dGalEye < 0.45 && tOrigin > 1.10 * cs && tOrigin < 3.6) {
          const bOrigin = Math.hypot(
            eyeX + tOrigin * fwdX,
            eyeY + tOrigin * fwdY,
            eyeZ + tOrigin * fwdZ,
          );
          const bulgeCellPx = (focalPx / Math.max(tOrigin, nearClip)) * cs;
          if (bOrigin < 1.35 && bulgeCellPx > 24 && bulgeCellPx < 2900) {
            wBulgeLobe =
              smoothstep01(24, 26, bulgeCellPx) *
              (1 - smoothstep01(2600, 2900, bulgeCellPx)) *
              (1 - smoothstep01(3.25, 3.6, tOrigin)) *
              smoothstep01(1.10 * cs, 1.85 * cs, tOrigin) *
              (1.0 - smoothstep01(0.65, 1.35, bOrigin)) *
              (1.0 - smoothstep01(0.15, 0.45, dGalEye));
          }
        }
        if (lobe === 1 && wBulgeLobe <= 0) continue;

        const lFx = lobe === 0 ? fx : 0.0;
        const lFy = lobe === 0 ? fy : 0.0;
        const lFz = lobe === 0 ? fz : 0.0;
        const lCix = lobe === 0 ? cix : 0;
        const lCiy = lobe === 0 ? ciy : 0;
        const lCiz = lobe === 0 ? ciz : 0;
        const lobeScale = lobe === 0 ? 1.0 : wBulgeLobe;

        for (let oIdx = 0; oIdx < SORTED_CELL_OFFSETS_5X5X5.length; oIdx++) {
          const off = SORTED_CELL_OFFSETS_5X5X5[oIdx]!;
          const ix = lCix + off[0];
          const iy = lCiy + off[1];
          const iz = lCiz + off[2];
          const cellCx = (ix + 0.5) * cs;
          const cellCy = (iy + 0.5) * cs;
          const cellCz = (iz + 0.5) * cs;

          // The two lobes share a lattice. The primary cube also contains
          // cells rejected by its radial test. Only skip the intersection
          // of the actual supports, or stars blink at every cube crossing.
          const bx = Math.max(ix * cs - fx, 0, fx - (ix + 1) * cs);
          const by = Math.max(iy * cs - fy, 0, fy - (iy + 1) * cs);
          const bz = Math.max(iz * cs - fz, 0, fz - (iz + 1) * cs);
          const primary = bx * bx + by * by + bz * bz < (cellReach(lt.level) * cs) ** 2;
          if (lobe === 0 ? !primary : primary && lIdx < levels) continue;
          if (lobe === 1) {
            const dx = Math.max(ix, 0, -ix - 1);
            const dy = Math.max(iy, 0, -iy - 1);
            const dz = Math.max(iz, 0, -iz - 1);
            if (dx * dx + dy * dy + dz * dz >= 1.96 ** 2) continue;
          }

          // Conservatively reject cells outside the padded viewport.
          const vdx = cellCx - origX;
          const vdy = cellCy - origY;
          const vdz = cellCz - origZ;
          const zvC = r20 * vdx + r21 * vdy + r22 * vdz;
          if (shift-zvC + cellBoundingRad <= nearClip) continue;

          const xvC = r00 * vdx + r01 * vdy + r02 * vdz;
          const yvC = r10 * vdx + r11 * vdy + r12 * vdz;
          const sCellMax = focalPx / Math.max(shift-zvC-cellBoundingRad,nearClip);
          const padPx = cellBoundingRad * sCellMax * 1.35 + 24.0;

          if (shift-zvC > cellBoundingRad + nearClip) {
            const sCellC = focalPx / (shift-zvC);
            const sxC = scrCx + xvC * sCellC;
            const syC = scrCy + yvC * sCellC;
            if (sxC + padPx < -moreX || sxC - padPx > scrW + moreX || syC + padPx < -moreY || syC - padPx > scrH + moreY) {
              continue;
            }
          }

          const key53 = encodeCellKey53(lt.level, ix, iy, iz);
          const { block, sourceAnchors, hit } = this.getOrGenerateOctreeCell(lt.level, ix, iy, iz, cs);
          if (hit) hits++;
          else misses++;

          const nPrims = block.length / RADIATIVE_SPLAT_3D_FLOATS;
          if (nPrims <= 0) continue;

          const end = written + nPrims;
          if (end > maxDynamicSlots && (records === outSplats || end * stride > records.length)) {
            const capacity = 2 * end;
            const grown = new Float32Array(capacity * stride);
            copySplatRecords(grown, 0, records, written);
            records = grown;
            const fades = new Float32Array(weightStartIdx + capacity);
            fades.set(weights.subarray(weightStartIdx, weightStartIdx + written), weightStartIdx);
            weights = fades;
            if (owners) {
              const ids = new Int32Array(capacity);
              ids.set(owners.subarray(0, written));
              owners = ids;
            }
          }
          if (owners) {
            if (!sourceAnchors) throw new Error('Missing young-anchor ownership for cached block');
            owners.set(sourceAnchors, written);
          }
          // Same typed-array element type copies all raw words, including NaN seed bits.
          records.set(block, written * stride);

          // Both lobes vanish before the edge of the five-cell stencil.
          // Scene coordinates are bounded. Avoid scaled hypot in the inner loop.
          const distance = (x: number, y: number, z: number) => Math.sqrt(x*x + y*y + z*z);
          const invCs = 1.0 / cs;
          let maxWInCell = 0.0;
          for (let pIdx = 0; pIdx < nPrims; pIdx++) {
            const bo = pIdx * RADIATIVE_SPLAT_3D_FLOATS;
            const px = block[bo] ?? 0;
            const py = block[bo + 1] ?? 0;
            const pz = block[bo + 2] ?? 0;
            let wRad = (1.0 - smoothstep01(1.16, 1.96, distance(px - lFx, py - lFy, pz - lFz) * invCs)) * lobeScale;
            if (wBulgeLobe > 0 && lobe === 0) {
              const wBulgePrim = wBulgeLobe * (1.0 - smoothstep01(1.16, 1.96, distance(px, py, pz) * invCs));
              if (wBulgePrim > wRad) wRad = wBulgePrim;
            }
            if (wRad <= 0.0) {
              weights[weightStartIdx + written + pIdx] = 0.0;
              continue;
            }
            const dEyePrim = distance(px - eyeX, py - eyeY, pz - eyeZ);
            // SO(3) rotation-invariant & Orbit/Fly-identical 3D Euclidean distance from camera eye!
            const sP = 1/pixelFootprint(Math.max(dEyePrim,nearClip),focalPx);
            const cellPx = sP * cs;
            const wProj = smoothstep01(24, 50, cellPx);
            const wPrim = wRad * wProj * local;
            weights[weightStartIdx + written + pIdx] = wPrim;
            if (wPrim > maxWInCell) maxWInCell = wPrim;
          }

          const signatureIndex = copiedCellCount * 2;
          if (signatureIndex >= this.curCopiedCells.length) {
            const next = new Float64Array(this.curCopiedCells.length * 2);
            next.set(this.curCopiedCells);
            this.curCopiedCells = next;
          }
          // Store the key and count separately so the comparison stays exact at deep levels.
          this.curCopiedCells[signatureIndex] = key53;
          this.curCopiedCells[signatureIndex + 1] = nPrims;
          copiedCellCount++;
          written += nPrims;

          if (collectDebug && maxWInCell > 1e-4) {
            this.lastDebugBoxes.push({
              level: lt.level,
              minX: ix * cs,
              minY: iy * cs,
              minZ: iz * cs,
              maxX: (ix + 1) * cs,
              maxY: (iy + 1) * cs,
              maxZ: (iz + 1) * cs,
              primCount: nPrims,
              weight: maxWInCell,
            });
          }
        }
      }
    }

    // When the pool fills, fade to zero at the first omitted apparent
    // flux. Switching ranks at the threshold therefore swaps zero light.
    // PopulationWeights accounts for the remaining LF budget before the
    // detector splits each retained record into point and field.
    if (records !== outSplats) {
      const scores = new Float64Array(written);
      for (let i = 0; i < written; i++) {
        const o = i * stride;
        const a = records[o + Word.log_amp]!;
        if (a <= -22) continue;
        const dx = records[o]! - eyeX, dy = records[o+1]! - eyeY, dz = records[o+2]! - eyeZ;
        const lum = a > 20 ? a : Math.log1p(Math.exp(a));
        scores[i] = weights[weightStartIdx+i]! * lum / Math.max(nearClip*nearClip, dx*dx + dy*dy + dz*dz);
      }
      const floor = scores.slice().sort()[written - maxDynamicSlots - 1]!;
      const src = new Uint32Array(records.buffer, records.byteOffset, records.length);
      const dst = new Uint32Array(outSplats.buffer, outSplats.byteOffset, outSplats.length);
      let n = 0;
      for (let i = 0; i < written; i++) {
        const score = scores[i]!;
        if (score <= floor) continue;
        const fade = floor > 0 ? smoothstep01(1, 2, score / floor) : 1;
        outWeights[weightStartIdx+n] = weights[weightStartIdx+i]! * fade;
        for (let k = 0; k < stride; k++) dst[n*stride+k] = src[i*stride+k]!;
        if (outSourceAnchors) outSourceAnchors[n] = owners![i]!;
        n++;
      }
      written = n;
    }

    // A compacted cut can change inside a cell. Compare actual words
    // (including seed bits), reserving the shadow only on overflow.
    let unchangedPrefix = 0;
    let splatsChanged: boolean;
    if (records !== outSplats) {
      const words = new Uint32Array(outSplats.buffer, outSplats.byteOffset, written * stride);
      const limit = this.prevCopiedCount === -1 ? Math.min(written, this.compactCount) * stride : 0;
      let i = 0;
      while (i < limit && words[i] === this.compactWords[i]) i++;
      unchangedPrefix = Math.floor(i / stride);
      splatsChanged = unchangedPrefix !== written || this.compactCount !== written;
      if (this.compactWords.length < words.length) this.compactWords = new Uint32Array(maxDynamicSlots * stride);
      this.compactWords.set(words);
      this.compactCount = written;
      this.prevCopiedCount = -1;
    } else {
      this.compactCount = 0;
      splatsChanged = copiedCellCount !== this.prevCopiedCount;
      const common = Math.min(copiedCellCount, this.prevCopiedCount);
      for (let i = 0; i < common; i++) {
        const k = 2 * i;
        if (this.curCopiedCells[k] !== this.prevCopiedCells[k] ||
            this.curCopiedCells[k+1] !== this.prevCopiedCells[k+1]) {
          splatsChanged = true;
          break;
        }
        unchangedPrefix += this.curCopiedCells[k+1]!;
      }
      if (splatsChanged) {
        const length = copiedCellCount * 2;
        if (this.prevCopiedCells.length < length) this.prevCopiedCells = new Float64Array(Math.max(length, 1024));
        this.prevCopiedCells.set(this.curCopiedCells.subarray(0, length));
        this.prevCopiedCount = copiedCellCount;
      }
    }

    const resultStats: CameraStarfieldStats = {
      baseStarCount: this.baseStarCount,
      dynamicPrimCount: written,
      activeOctreeLevels: activeLvls,
      cachedCells: this.cellCache.size,
      cellHits: hits,
      cellMisses: misses,
      splatsChanged,
      unchangedPrefix,
      weightsUnchanged: false,
    };

    if (poseKey !== '') {
      this.lastPoseKey = poseKey;
      this.lastMemoStats = {
        ...resultStats,
        cellHits: hits + misses,
        cellMisses: 0,
      };
      this.lastMemoSplatsRef = outSplats;
      this.lastMemoWeightsRef = outWeights;
      this.lastMemoSourceAnchorsRef = outSourceAnchors;
    } else {
      this.lastPoseKey = '';
      this.lastMemoStats = null;
    }

    return resultStats;
  }
}
