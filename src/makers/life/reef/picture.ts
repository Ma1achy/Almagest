// source: legacy reef-life/scenes.ts, zone.ts, reef-life.md; Pope & Fry 1997 water attenuation; Mazel 1997 fluorescence; Haddock & Case 1999 bioluminescence
import { meshToLaid } from './standing';
import { defaultFishCounts, schools, SCHOOL_RADIUS_M } from './schools';
import type { Lamp } from '../../../core/physics/light/emission/lamp';
import { TWELVE_BANDS, blackBodySurfaceWatts } from '../../../core/physics/light/spectrum/bands';
import { linearToSrgbScalar, rec709Luma } from '../../../core/physics/light/srgb.twin';
import type { Kelvin, Metres, Seconds, UnitInterval } from '../../../core/units';
import type { LaidCopy, LaidMaterial, LaidMesh, LaidScene } from '../../shared/laid/scene';
import { jelly, ray, release, turtle, whale } from '../fauna/reef/swim';
import {
  type Affine,
  Mesh,
  Rand,
  Scene,
  TAU,
  UNIT,
  type Vector3,
  add,
  along,
  cross,
  dot,
  len,
  mad,
  mul,
  noise,
  sat,
  scale,
  smooth,
  sub,
  transformPoint,
  turn,
  unit,
} from '../flora/growth/kit';
import {
  FAR_CELLS,
  type GrownColony,
  type GrowthOrder,
  buildBenthicColony,
  buildCoralColony,
  buildDrifter,
  buildKelpPlant,
  buildRubbleChip,
  buildSeagrassTuft,
  buildSmokeVolume,
  buildTubeWorms,
  buildVentChimney,
  buildVentShrimp,
  buildWhiteAnemone,
  crowd,
  growOrganism,
  substrateMaterials,
} from './grow';
import {
  type CoverSummary,
  type PlacedColony,
  type PlacementWant,
  type SeaFloorPatch,
  type SeaHabitat,
  type ThermalDynamics,
  bleachingAndAgeState,
  classifySubstrate,
  coverAtSpot,
  habitatOrganisms,
  levelOfColony,
  settlePatch,
} from './habitat';
import { DRIFTER_RECORDS, KELP_RECORD, type ReefOrganismRecord, SEAGRASS_RECORD } from './records';
import { shade, stillBend, thinMesh } from './shapes';
import {
  BANDS,
  BASE,
  LAM,
  PIG,
  type Stuff,
  type StuffEntry,
  band,
  bandToLinearRgbMatrix,
  flat,
  fluorescenceEmissionSpec,
  radianceToLinearRgb,
  stuff,
  stuffToLaidMaterial,
  table,
  waterAttenuationByBand,
} from './stuff';
import { swayBend, waveShiftM } from './surge';

export interface ReefVolume {
  readonly kind: 'vent-smoke' | 'water-column';
  readonly originM: Vector3;
  readonly lowM: Vector3;
  readonly highM: Vector3;
  readonly gridSize: readonly [number, number, number];
  readonly density: Float32Array;
  readonly attenuationPerM: number;
  readonly albedoByBand: readonly number[];
  readonly source: string;
}

export interface ReefPoint {
  readonly kind: 'drifter-spark' | 'marine-snow' | 'pelagic-fish';
  readonly positionM: Vector3;
  readonly radiusM: Metres;
  readonly reflectanceByBand: readonly number[];
  readonly emissionByBandWm2: readonly number[];
  readonly glowPeakNm?: number;
}

export interface ReefEmissionPart {
  readonly name: string;
  readonly mechanism: 'fluorescence' | 'bioluminescence' | 'thermal-vent';
  readonly direction: 'hemisphere' | 'isotropic';
  readonly watts: number;
  readonly peakNm?: number;
  readonly temperatureK?: Kelvin;
  readonly basis: 'measured' | 'derived' | 'modelled';
  readonly source: string;
}

export interface ReefEmissionSummary {
  readonly lamps: readonly Lamp[];
  readonly parts: readonly ReefEmissionPart[];
  readonly visibleWatts: number;
  readonly nearIrWatts: number;
  readonly fluorescenceWatts: number;
  readonly bioluminescenceWatts: number;
  readonly thermalVentWatts: number;
  readonly totalWatts: number;
  readonly emissionByBandWm2: readonly number[];
}

export type ReefShapePool = Map<string, { readonly temp: Scene; readonly colony: GrownColony }>;

export interface ReefSurfFoam {
  readonly originM: Vector3;
  readonly reachM: Metres;
  readonly thicknessM: Metres;
}

export interface ReefPictureOptions {
  readonly organisms?: readonly ReefOrganismRecord[];
  readonly timeS?: Seconds;
  readonly includeBed?: boolean;
  readonly includeFish?: boolean;
  readonly includeRubble?: boolean;
  readonly includeDrifters?: boolean;
  readonly includeKelp?: boolean;
  readonly includeSeagrass?: boolean;
  readonly includeVent?: boolean;
  readonly includeRay?: boolean;
  readonly includeWhale?: boolean;
  readonly includeTurtle?: boolean;
  readonly surfFoam?: ReefSurfFoam;
  readonly detailedProps?: boolean;
  readonly blueDiveLamp?: boolean;
  readonly yellowBarrierFilter?: boolean;
  readonly lampPowerScale?: number;
  readonly maxShapesPerKind?: number;
  readonly bedFarM?: Metres;
  readonly bedCellPx?: number;
  readonly rubblePerM2?: number;
  readonly fishCounts?: Readonly<Record<string, number>>;
  readonly fishRadiusM?: Metres;
  readonly fishCentreM?: Vector3;
  readonly fishSeed?: number;
  readonly drifterSeedBase?: number;
  readonly minColonyLevel?: number;
  readonly maxColonyLevel?: number;
  readonly farSourceLevel?: number;
  readonly coverScale?: number;
  readonly shapePool?: ReefShapePool;
}

export interface ReefPictureStats {
  readonly settledCount: number;
  readonly byLevel: readonly number[];
  readonly shapesCount: number;
  readonly copyCount: number;
  readonly totalTriangles: number;
  readonly bedTriangles: number;
  readonly kelpCount: number;
  readonly seagrassCount: number;
  readonly ventChimneys: number;
  readonly fishCount: number;
  readonly volumeCount: number;
  readonly pointCount: number;
  readonly lampCount: number;
}

export interface ReefPicturePacket {
  readonly habitat: SeaHabitat;
  readonly cover: CoverSummary;
  readonly dynamics: ThermalDynamics;
  readonly surfaces: LaidScene;
  readonly stuffs: readonly StuffEntry[];
  readonly volumes: readonly ReefVolume[];
  readonly points: readonly ReefPoint[];
  readonly surfFoam?: ReefSurfFoam;
  readonly emission: ReefEmissionSummary;
  readonly colonies: readonly PlacedColony[];
  readonly stats: ReefPictureStats;
}

export interface CpuRenderCamera {
  readonly eye: Vector3;
  readonly look: Vector3;
  readonly fovDeg: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface CpuRenderOptions {
  readonly sunDir?: Vector3;
  readonly blueDiveLamp?: boolean;
  readonly yellowBarrierFilter?: boolean;
  readonly infrared800nm?: boolean;
  readonly lampPowerScale?: number;
  readonly exposure?: number;
  readonly whiteBalance?: UnitInterval;
  readonly maxTriangles?: number;
}

export interface CpuImageMetrics {
  readonly hitShare: UnitInterval;
  readonly meanLuma: number;
  readonly meanR: number;
  readonly meanG: number;
  readonly meanB: number;
  readonly maxLuma: number;
  readonly blueToRedRatio: number;
  readonly greenToRedRatio: number;
  readonly fluorescenceMeanLuma: number;
  readonly smokeOpacityMean: number;
  readonly meanDepthM: Metres;
  readonly renderedTriangles: number;
}

export interface CpuReefImage {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
  readonly metrics: CpuImageMetrics;
}

interface PlacedRecord {
  readonly obj: number;
  readonly m: Affine;
  readonly tint: Vector3;
}

export { waterAttenuationByBand };

// source: legacy reef-life/scenes.ts blue dive excitation lamp (30 W LED at 450 nm)
export function diveLampByBandWm2(powerScale = 1): readonly number[] {
  return band(nm => 140 * powerScale * Math.exp(-(((nm - 450) / 18) ** 2)));
}

function facingFrame(direction: Vector3, up: Vector3, origin: Vector3, scaleM: Metres): Affine {
  const x = unit(direction);
  let y = cross(up, x);
  if (len(y) < 1e-4) y = [0, 1, 0];
  y = unit(y);
  const z = cross(x, y);
  return [
    x[0] * scaleM, y[0] * scaleM, z[0] * scaleM, origin[0],
    x[1] * scaleM, y[1] * scaleM, z[1] * scaleM, origin[1],
    x[2] * scaleM, y[2] * scaleM, z[2] * scaleM, origin[2],
  ];
}

function buildBedMesh(
  scene: Scene,
  patch: SeaFloorPatch,
  want: PlacementWant,
  bleachShare: UnitInterval,
  farM: Metres,
  cellPx: number,
): Mesh {
  const s0 = patch.nearestAlong(want.eye);
  const y0 = want.eye[1];
  const pixRad = 2 * Math.tan(want.fovDeg * Math.PI / 360) / want.widthPx;
  const d0 = Math.max(0.12, len(sub(patch.at(s0, y0, 0.1).p, want.eye)));
  const da = Math.max(0.0032, pixRad * cellPx);
  const lookVec = sub(want.look, want.eye);
  const lookLen = Math.max(1e-6, len(lookVec));
  const vertical = Math.abs(lookVec[2]) / lookLen;
  const sLook = patch.nearestAlong(want.look);
  const dirAngle = Math.atan2(want.look[1] - y0, sLook - s0);
  const fullCircle = Math.hypot(want.look[1] - y0, sLook - s0) < 0.6 || vertical > 0.8;
  const halfAngle = fullCircle ? Math.PI : Math.min(Math.PI, want.fovDeg * Math.PI / 360 * 1.35 + 0.25);
  const angleSteps = Math.max(16, Math.min(480, Math.ceil((2 * halfAngle) / da)));
  const actualDa = (2 * halfAngle) / angleSteps;
  const rings: number[] = [0.02];
  while (rings[rings.length - 1]! < farM && rings.length < 280) {
    const r = rings[rings.length - 1]!;
    rings.push(r + Math.max(0.010, Math.hypot(r, d0) * actualDa * 1.05));
  }

  const pts: Vector3[] = [];
  const sands: number[] = [];
  const shelters: number[] = [];
  const stride = angleSteps + 1;
  for (let ri = 0; ri < rings.length; ri++) {
    const r = rings[ri]!;
    const dr = ri + 1 < rings.length ? rings[ri + 1]! - r : ri > 0 ? r - rings[ri - 1]! : 0.02;
    const arcStep = Math.max(0.004, r * actualDa);
    // source: Nyquist band-limiting of seafloor relief to actual triangle edge size
    const fp = Math.max(Math.hypot(r, d0) * actualDa * 0.9, Math.max(dr, arcStep) * 0.78, 0.0015);
    for (let k = 0; k <= angleSteps; k++) {
      const a = dirAngle - halfAngle + (2 * halfAngle * k) / angleSteps;
      const q = patch.at(s0 + r * Math.cos(a), y0 + r * Math.sin(a), fp);
      pts.push(q.p);
      sands.push(q.sandM);
      shelters.push(q.shelterFactor);
    }
  }
  const faces: number[] = [];
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < angleSteps; k++) {
      const a = i * stride + k;
      const b = a + stride;
      faces.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  const norms = shade(pts, faces);
  const mats = substrateMaterials(scene);
  const mesh = new Mesh();
  const matOfVert = new Uint8Array(pts.length);
  for (let i = 0; i < pts.length; i++) {
    const [matIdx, pig] = classifySubstrate(
      patch.seed,
      patch.kdPerM,
      pts[i]!,
      norms[i]!,
      sands[i]!,
      shelters[i]!,
      bleachShare,
    );
    matOfVert[i] = matIdx;
    mesh.vert(pts[i]!, norms[i]!, 0, 0, pig);
  }
  for (let i = 0; i < faces.length; i += 3) {
    mesh.tri(faces[i]!, faces[i + 1]!, faces[i + 2]!, mats[matOfVert[faces[i]!]!]!);
  }
  return mesh;
}

function computeReefEmission(
  habitat: SeaHabitat,
  colonies: readonly PlacedColony[],
  stuffs: readonly StuffEntry[],
  ventMouthWorldPositions: readonly Vector3[],
  drifterPoints: readonly ReefPoint[],
  incidentByBandWm2: readonly number[],
  blueDiveLamp: boolean,
): ReefEmissionSummary {
  const visibleBand = TWELVE_BANDS.find(b => b.id === 'visible')!;
  const nearIrBand = TWELVE_BANDS.find(b => b.id === 'near-ir')!;
  const lamps: Lamp[] = [];
  const parts: ReefEmissionPart[] = [];
  const emissionByBand = flat(0);

  let fluorescenceWatts = 0;

  for (const colony of colonies) {
    if (colony.record.guild !== 'stony-coral') continue;
    const hue = colony.record.hues[colony.seed % colony.record.hues.length]!;
    if (!hue.fluo || hue.fluo === 'none' || !(hue.glow && hue.glow > 0)) continue;
    const entry = stuffs.find(s => s.name.startsWith(`${colony.record.name}-`) && s.s.fluo?.em.some(v => v > 0));
    if (!entry) continue;
    const fluoSpec = fluorescenceEmissionSpec(entry.s, incidentByBandWm2, hue.glow);
    const bandSumWm2 = fluoSpec.reduce((a, b) => a + b, 0);
    if (bandSumWm2 <= 1e-6) continue;
    const areaM2 = Math.PI * (colony.sizeM * 0.45) ** 2;
    const watts = bandSumWm2 * areaM2;
    fluorescenceWatts += watts;
    for (let i = 0; i < BANDS; i++) emissionByBand[i]! += fluoSpec[i]! * areaM2;
    if (lamps.length < 36) {
      let peakIdx = 0;
      for (let i = 1; i < BANDS; i++) if (fluoSpec[i]! > fluoSpec[peakIdx]!) peakIdx = i;
      const rgb = radianceToLinearRgb(fluoSpec);
      const lampScale = Math.max(0.05, watts);
      lamps.push({
        p: [colony.p[0], colony.p[1], colony.p[2] + colony.sizeM * 0.25],
        r: Math.max(0.04, colony.sizeM * 0.35),
        i: [rgb[0] * lampScale, rgb[1] * lampScale, rgb[2] * lampScale],
        line: { um: LAM[peakIdx]! * 1e-3, watts },
      });
    }
  }

  if (fluorescenceWatts > 0) {
    parts.push({
      name: 'coral-fluorescence',
      mechanism: 'fluorescence',
      direction: 'hemisphere',
      watts: fluorescenceWatts,
      peakNm: 516,
      basis: 'measured',
      source: blueDiveLamp
        ? 'Mazel 1997 (4-6% coral FP yield under 450 nm blue dive excitation)'
        : 'Mazel 1997 (4-6% coral FP yield under underwater daylight)',
    });
  }

  let bioluminescenceWatts = 0;
  for (const pt of drifterPoints) {
    if (pt.kind !== 'drifter-spark') continue;
    const sumWm2 = pt.emissionByBandWm2.reduce((a, b) => a + b, 0);
    if (sumWm2 <= 0) continue;
    const areaM2 = 4 * Math.PI * pt.radiusM * pt.radiusM;
    const watts = sumWm2 * areaM2;
    bioluminescenceWatts += watts;
    for (let i = 0; i < BANDS; i++) emissionByBand[i]! += pt.emissionByBandWm2[i]! * areaM2;
    if (lamps.length < 48) {
      const rgb = radianceToLinearRgb(pt.emissionByBandWm2);
      lamps.push({
        p: pt.positionM,
        r: Math.max(0.005, pt.radiusM * 2),
        i: [rgb[0] * watts, rgb[1] * watts, rgb[2] * watts],
        line: { um: (pt.glowPeakNm ?? 470) * 1e-3, watts },
      });
    }
  }
  if (bioluminescenceWatts > 0) {
    parts.push({
      name: 'pelagic-bioluminescence',
      mechanism: 'bioluminescence',
      direction: 'isotropic',
      watts: bioluminescenceWatts,
      peakNm: 470,
      basis: 'measured',
      source: 'Haddock & Case 1999 (440-506 nm marine drifter bioluminescence)',
    });
  }

  let thermalVisibleW = 0;
  let thermalNearIrW = 0;
  if (ventMouthWorldPositions.length > 0 && habitat.ventFluidWarmthK > 350) {
    const orificeAreaM2 = Math.PI * 0.06 * 0.06;
    const visPerMouth = blackBodySurfaceWatts(visibleBand, habitat.ventFluidWarmthK, orificeAreaM2, 0.92).watts;
    const nirPerMouth = blackBodySurfaceWatts(nearIrBand, habitat.ventFluidWarmthK, orificeAreaM2, 0.92).watts;
    thermalVisibleW = visPerMouth * ventMouthWorldPositions.length;
    thermalNearIrW = nirPerMouth * ventMouthWorldPositions.length;
    for (const mouth of ventMouthWorldPositions) {
      const glowScale = Math.max(1e-6, visPerMouth + 0.05 * nirPerMouth);
      lamps.push({
        p: mouth,
        r: 0.08,
        i: [glowScale, glowScale * 0.25, glowScale * 0.04],
      });
    }
    parts.push({
      name: 'vent-orifice-thermal',
      mechanism: 'thermal-vent',
      direction: 'hemisphere',
      watts: thermalVisibleW + thermalNearIrW,
      temperatureK: habitat.ventFluidWarmthK,
      basis: 'derived',
      source: 'Planck blackbody thermal exitance at hydrothermal vent orifice (Van Dover et al. 1996)',
    });
  }

  const visibleWatts = fluorescenceWatts + bioluminescenceWatts + thermalVisibleW;
  const nearIrWatts = thermalNearIrW;
  const thermalVentWatts = thermalVisibleW + thermalNearIrW;
  const totalWatts = visibleWatts + nearIrWatts;
  return {
    lamps,
    parts,
    visibleWatts,
    nearIrWatts,
    fluorescenceWatts,
    bioluminescenceWatts,
    thermalVentWatts,
    totalWatts,
    emissionByBandWm2: emissionByBand,
  };
}

export function buildReefPicture(
  patch: SeaFloorPatch,
  want: PlacementWant,
  options: ReefPictureOptions = {},
): ReefPicturePacket {
  const habitat = patch.habitat;
  const organisms = options.organisms ?? habitatOrganisms(habitat);
  const cover = coverAtSpot(habitat, organisms);
  const dynamics = bleachingAndAgeState(habitat, habitat.seed);
  const scene = new Scene();
  const placedObjects: PlacedRecord[] = [];
  const volumes: ReefVolume[] = [];
  const points: ReefPoint[] = [];
  const timeS = options.timeS ?? want.timeS ?? 0;

  const putTracked = (obj: number, m: Affine, tint: Vector3 = [1, 1, 1]): void => {
    scene.put(obj, m, tint);
    placedObjects.push({ obj, m, tint });
  };

  let bedTriangles = 0;
  const includeBed = options.includeBed ?? (habitat.submerged && cover.community !== 'pelagic-drifters');
  if (includeBed) {
    const bedMesh = buildBedMesh(
      scene,
      patch,
      want,
      dynamics.bleachShare,
      options.bedFarM ?? Math.max(24, (want.farM ?? 36) * 1.6),
      options.bedCellPx ?? 14,
    );
    bedTriangles = bedMesh.nt;
    putTracked(scene.single(bedMesh), UNIT);
  }

  const byLevel = [0, 0, 0, 0, 0, 0];
  let settled: PlacedColony[] = [];
  let shapesCount = 0;
  const shouldSettle = habitat.submerged
    && habitat.habitable
    && cover.community !== 'hydrothermal-vent'
    && cover.community !== 'pelagic-drifters'
    && (cover.coralCover + cover.weedCover + cover.softCover + cover.spongeCover > 0.03);

  if (shouldSettle) {
    const effectiveWant: PlacementWant = {
      ...want,
      coverScale: options.coverScale ?? want.coverScale ?? (cover.community === 'seagrass-meadow' ? 0.35 : 1),
    };
    settled = settlePatch(patch, effectiveWant, organisms);
    const shapeCache = new Map<string, { readonly obj: number; readonly colony: GrownColony }>();
    const farSourceCache: ReefShapePool = options.shapePool ?? new Map();
    const maxVariants = options.maxShapesPerKind ?? 2;
    const minLevel = options.minColonyLevel ?? 0;
    const maxLevel = options.maxColonyLevel ?? 5;
    const farSourceFine = options.farSourceLevel ?? (minLevel >= 3 ? 3 : 2);

    for (const col of settled) {
      const fine = Math.max(minLevel, Math.min(maxLevel, levelOfColony(col, effectiveWant)));
      byLevel[fine]!++;
      const rec = col.record;
      const isCoral = rec.guild === 'stony-coral';
      const sizeStepWidth = fine > 2 ? 0.7 : 0.45;
      const step = Math.round(Math.log(col.sizeM) / sizeStepWidth);
      const baseSizeM = Math.exp(step * sizeStepWidth);
      const variant = (col.seed >>> 0) % maxVariants;
      const colDyn = isCoral ? bleachingAndAgeState(habitat, col.seed, rec) : undefined;
      const isHealthy = !colDyn || (colDyn.bleachShare < 0.02 && colDyn.deadShare < 0.25);
      const farBleachTint = isCoral && fine > 2 && !isHealthy;
      const bleachBin = isCoral && !isHealthy && !farBleachTint ? Math.round(colDyn!.bleachShare * 4) / 4 : 0;
      // source: legacy reef-life/zone.ts natural variant base mortality 0.05 + 0.5 * (variant / maxVariants)
      const naturalDead = isCoral ? 0.05 + 0.5 * (variant / maxVariants) : 0;
      const deadBin = !isCoral
        ? 0
        : farBleachTint
          ? naturalDead
          : isHealthy
            ? naturalDead
            : Math.round(colDyn!.deadShare * 4) / 4;
      const brokenFlag = isCoral && fine <= 2 && colDyn!.brokenShare > 0.15 ? 1 : 0;
      const lightBin = !isCoral
        ? 0
        : fine > 2
          ? -0.6
          : fine > 1
            ? (col.env.light < 0.2 ? -1.5 : -0.4)
            : Math.round(Math.log(Math.max(col.env.light, 0.02)) / 1.2) * 0.8;
      const flowBin = !isCoral ? 0 : fine > 1 ? 1 : Math.round(col.env.flow / 0.45);
      const limp = rec.traits.limpness;
      const phaseBins = limp > 0 && patch.swell.heightM > 0 && fine < 2 ? 4 : 1;
      const phaseBin = phaseBins > 1
        ? ((Math.round((timeS / patch.swell.periodS - (col.p[0] * Math.cos(patch.swell.headingRad) + col.p[1] * Math.sin(patch.swell.headingRad)) / 60) * phaseBins) % phaseBins) + phaseBins) % phaseBins
        : 0;
      const depthBin = phaseBins > 1 ? Math.round(-col.p[2] / 6) * 6 : 0;
      const orderSeed = isCoral ? variant * 13 + step + 40 : variant * 7 + 3;
      const sizeKey = `${sizeStepWidth === 0.7 ? 'f' : 'n'}${step}`;
      const baseKey = `${rec.name}/${sizeKey}/${variant}/${lightBin}/${flowBin}/${phaseBin}/${bleachBin}/${deadBin}/${brokenFlag}/${depthBin}`;
      const key = `${baseKey}/${fine}`;

      let cached = shapeCache.get(key);
      if (!cached) {
        const farCells = FAR_CELLS[fine]!;
        let src = farSourceCache.get(key);
        if (!src) {
          if (farCells > 0) {
            const srcKey = `${baseKey}/s${farSourceFine}`;
            let baseSrc = farSourceCache.get(srcKey);
            if (!baseSrc) {
              const tempBase = new Scene();
              const env = { light: Math.exp(lightBin * 1.5), flow: flowBin * 0.45 };
              const state = { bleach: bleachBin, dead: deadBin, broken: brokenFlag ? colDyn!.brokenShare : 0 };
              const baseColony = isCoral
                ? buildCoralColony(tempBase, rec, orderSeed, baseSizeM, env, farSourceFine, state)
                : buildBenthicColony(tempBase, rec, orderSeed, baseSizeM, farSourceFine, stillBend);
              baseSrc = { temp: tempBase, colony: baseColony };
              farSourceCache.set(srcKey, baseSrc);
            }
            const tempClust = new Scene();
            const baseRemap = table(baseSrc.temp).map(entry => stuff(tempClust, entry.name, () => entry.s));
            const clustered = thinMesh(baseSrc.temp, baseSrc.colony.parts, farCells);
            clustered.m = clustered.m.map(idx => baseRemap[idx]!);
            src = {
              temp: tempClust,
              colony: { ...baseSrc.colony, parts: [{ mesh: tempClust.add(clustered), m: UNIT }], triangles: clustered.nt },
            };
            farSourceCache.set(key, src);
          } else {
            const temp = new Scene();
            const order: GrowthOrder = {
              record: rec,
              seed: orderSeed,
              sizeM: baseSizeM,
              level: fine,
              env: { light: Math.exp(lightBin * 1.5), flow: flowBin * 0.45 },
              state: { bleach: bleachBin, dead: deadBin, broken: brokenFlag ? colDyn!.brokenShare : 0 },
              ...(phaseBins > 1 ? { swell: patch.swell, phase01: phaseBin / phaseBins, depthM: depthBin } : {}),
            };
            src = { temp, colony: growOrganism(temp, order) };
            farSourceCache.set(key, src);
          }
        }
        const remap = table(src.temp).map(entry => stuff(scene, entry.name, () => entry.s));
        const meshIds = src.temp.mesh.map(m => {
          const copy = new Mesh();
          copy.p.a = m.p.a;
          copy.p.n = m.p.n;
          copy.q.a = m.q.a;
          copy.q.n = m.q.n;
          copy.t.a = m.t.a;
          copy.t.n = m.t.n;
          copy.c.a = m.c.a;
          copy.c.n = m.c.n;
          copy.f.a = m.f.a;
          copy.f.n = m.f.n;
          copy.nv = m.nv;
          copy.m = m.m.map(idx => remap[idx]!);
          return scene.add(copy);
        });
        const grown: GrownColony = {
          ...src.colony,
          parts: src.colony.parts.map(p => ({ ...p, mesh: meshIds[p.mesh!]! })),
        };
        cached = { obj: scene.object(grown.parts), colony: grown };
        shapeCache.set(key, cached);
      }

      const traits = rec.traits;
      const upVec: Vector3 = [0, 0, 1];
      const axis = unit(add(scale(col.n, traits.normalAlignment), scale(upVec, traits.flatGrowth ? 1 : 0.5)));
      const a = col.spinRad;
      const turnRef: Vector3 = traits.currentFacing
        ? [1, 0.25 * Math.sin(a), 0]
        : traits.limpness > 0
          ? [Math.cos(0.35 * (a - Math.PI)), Math.sin(0.35 * (a - Math.PI)), 0]
          : [Math.cos(a), Math.sin(a), 0];
      const scaleRatio = col.sizeM / baseSizeM;
      const sinkM = traits.flatGrowth ? 0 : Math.min(0.02, 0.02 * col.sizeM);
      const liftDir = traits.flatGrowth && col.n[2] < 0.6 ? col.n : upVec;
      const liftM = traits.flatGrowth && col.n[2] < 0.6 ? 0.15 * col.sizeM : 0;
      const anchor = mad(mad(col.p, col.n, -sinkM), liftDir, liftM);
      const hueJitter = 0.86 + 0.28 * ((col.seed >>> 8) % 97) / 97;
      const algaeKeep = farBleachTint ? 1 - 0.93 * colDyn!.bleachShare : 1;
      const hostKeep = farBleachTint ? 0.25 + 0.75 * algaeKeep : 1;
      const glowBoost = farBleachTint ? 1 + 0.6 * colDyn!.bleachShare : 1;
      putTracked(cached.obj, along(axis, turnRef, anchor, scaleRatio), [hueJitter * algaeKeep, hueJitter * hostKeep, glowBoost]);
    }
    shapesCount = shapeCache.size;
  }

  const detailed = options.detailedProps ?? false;
  let kelpCount = 0;
  const includeKelp = options.includeKelp ?? (cover.kelpCover >= 0.15);
  if (includeKelp && habitat.submerged && habitat.habitable) {
    const rng = new Rand(habitat.seed * 17 + 8);
    const kelpCache = new Map<string, number>();
    const spacingM = KELP_RECORD.spacingM;
    const reachM = Math.min(want.farM ?? 24, 24);
    const halfSpan = Math.ceil(reachM / spacingM);
    const cAlong = patch.nearestAlong(want.look);
    const cAcross = want.look[1];
    const variantCount = detailed ? 4 : 3;
    for (let i = -halfSpan; i <= halfSpan; i++) {
      for (let j = -halfSpan; j <= halfSpan; j++) {
        const s = cAlong + (i + 0.15 + 0.7 * rng.u()) * spacingM;
        const y = cAcross + (j + 0.15 + 0.7 * rng.u()) * spacingM;
        const flipSign = rng.u() < 0.5 ? 1 : -1;
        const yawRad = (rng.u() - 0.5) * 0.9;
        const variant = Math.floor(rng.u() * variantCount);
        const keepDraw = rng.u();
        const bedPt = patch.at(s, y, 0.2).p;
        const distM = Math.hypot(bedPt[0] - want.eye[0], bedPt[1] - want.eye[1]);
        if (distM < 1.8 || distM > reachM || keepDraw < 0.14 || bedPt[2] > -1.2) continue;
        const fine = distM > 12 ? 2 : detailed ? 0 : 1;
        const plantH = Math.max(2, -bedPt[2]);
        const key = `${variant}/${fine}/${Math.round(timeS * 4)}`;
        let obj = kelpCache.get(key);
        if (obj === undefined) {
          const grown = buildKelpPlant(
            scene,
            variant + 1,
            Math.min(12, Math.max(3, habitat.depthM)),
            KELP_RECORD.stipeCountRange[0] + variant * (detailed ? 3 : 2),
            fine,
            q => {
              const [dx, dy] = waveShiftM(patch.swell, variant * 9, variant * 5, q[2] - plantH, timeS);
              return [0.95 * dx + habitat.currentEastMS * 2.2, 0.95 * dy + habitat.currentNorthMS * 2.2];
            },
          );
          obj = scene.object(grown.parts);
          kelpCache.set(key, obj);
        }
        const zScale = plantH / Math.min(12, Math.max(3, habitat.depthM));
        const cosY = Math.cos(yawRad);
        const sinY = Math.sin(yawRad);
        putTracked(obj, [
          cosY, -sinY * flipSign, 0, bedPt[0],
          sinY, cosY * flipSign, 0, bedPt[1],
          0, 0, zScale, bedPt[2],
        ]);
        kelpCount++;
      }
    }
  }

  let seagrassCount = 0;
  const includeSeagrass = options.includeSeagrass ?? (cover.seagrassCover >= 0.15);
  if (includeSeagrass && habitat.submerged && habitat.habitable) {
    const rng = new Rand(habitat.seed * 19 + 5);
    const tuftCache = new Map<string, number>();
    const reachM = Math.min(want.farM ?? (detailed ? 18 : 14), detailed ? 18 : 14);
    const stepM = detailed ? SEAGRASS_RECORD.tuftSpacingM * 1.15 : Math.max(0.28, SEAGRASS_RECORD.tuftSpacingM * 1.8);
    const halfSpan = Math.min(detailed ? 55 : 24, Math.ceil(reachM / stepM));
    const cAlong = patch.nearestAlong(want.look);
    const cAcross = want.look[1];
    for (let i = -halfSpan; i <= halfSpan; i++) {
      for (let j = -halfSpan; j <= halfSpan; j++) {
        const s = cAlong + (i + rng.u()) * stepM;
        const y = cAcross + (j + rng.u()) * stepM;
        const u = rng.u();
        const variant = Math.floor(rng.u() * 3);
        const bedPt = patch.at(s, y, 0.15).p;
        const distM = len(sub(bedPt, want.eye));
        if (distM > reachM || distM < 0.4 || bedPt[2] > -0.3) continue;
        if (noise(bedPt[0] / 3.4, bedPt[1] / 3.4, 0, 9) + 0.35 * noise(bedPt[0] / 0.9, bedPt[1] / 0.9, 0, 8) < -0.65 + 0.45 * u) continue;
        const fine = distM > 7 ? 2 : distM > 3 ? 1 : detailed ? 0 : 1;
        const bin = ((Math.round((timeS / patch.swell.periodS - (bedPt[0] * Math.cos(patch.swell.headingRad) + bedPt[1] * Math.sin(patch.swell.headingRad)) / 22) * 8) % 8) + 8) % 8;
        const key = `${variant}/${fine}/${bin}`;
        let obj = tuftCache.get(key);
        if (obj === undefined) {
          const bend = swayBend(
            patch.swell,
            [(-bin / 8) * 22 * Math.cos(patch.swell.headingRad), 0, -Math.max(1.5, habitat.depthM)],
            SEAGRASS_RECORD.bladeHeightM,
            SEAGRASS_RECORD.limpness,
            0,
          );
          const mesh = buildSeagrassTuft(scene, variant + 1, SEAGRASS_RECORD.bladeHeightM, fine === 2 ? 12 : 18, fine, bend, 0.11);
          obj = scene.single(mesh);
          tuftCache.set(key, obj);
        }
        const scaleM = 0.72 + 0.52 * u;
        putTracked(obj, [scaleM, 0, 0, bedPt[0], 0, variant % 2 ? -scaleM : scaleM, 0, bedPt[1], 0, 0, scaleM, bedPt[2]], [0.85 + 0.3 * u, 0.8 + 0.5 * rng.u(), 1]);
        seagrassCount++;
      }
    }
    if (options.includeTurtle) {
      const turtleObj = scene.single(turtle(scene, 0.12, detailed ? 0 : 1));
      const turtlePos: Vector3 = [want.look[0] + 0.65, want.look[1] - 1.1, want.look[2] + 0.75];
      putTracked(turtleObj, facingFrame([-0.85, -0.35, 0.12], [0.05, -0.42, 1], turtlePos, 0.86));
    }
  }

  let ventChimneys = 0;
  const ventMouthWorldPositions: Vector3[] = [];
  const includeVent = options.includeVent ?? (cover.ventCover >= 0.15 || habitat.ventActive);
  if (includeVent && habitat.submerged && habitat.habitable) {
    const rng = new Rand(habitat.seed * 23 + 4);
    const center = patch.at(patch.nearestAlong(want.look), want.look[1], 0.15).p;
    const mainPos = detailed
      ? patch.at(patch.nearestAlong([center[0] + 1.0, center[1] + 1.1, center[2]]), center[1] + 1.1, 0.15).p
      : center;
    const mainHeightM = 2.6 + 1.4 * habitat.ventStrength;
    const mainChimney = buildVentChimney(scene, habitat.seed + 3, mainHeightM, detailed ? 0 : 2);
    const mainObj = scene.single(mainChimney.mesh);
    putTracked(mainObj, [1, 0, 0, mainPos[0], 0, 1, 0, mainPos[1], 0, 0, 1, mainPos[2]]);
    ventChimneys++;
    if (detailed) {
      const backPos = patch.at(patch.nearestAlong([center[0] - 2.6, center[1] + 2.8, center[2]]), center[1] + 2.8, 0.15).p;
      putTracked(mainObj, [0.55, -0.6, 0, backPos[0], 0.6, 0.55, 0, backPos[1], 0, 0, 0.62, backPos[2]]);
      ventChimneys++;
    }
    const smokeH = 4.2 + 1.8 * habitat.ventStrength;
    const smokeGrid: readonly [number, number, number] = detailed ? [44, 44, 96] : [22, 22, 48];
    mainChimney.mouths.slice(0, 3).forEach((mouth, idx) => {
      const worldMouth: Vector3 = [mainPos[0] + mouth[0], mainPos[1] + mouth[1], mainPos[2] + mouth[2] - 0.10];
      ventMouthWorldPositions.push(worldMouth);
      const builtSmoke = buildSmokeVolume(scene, habitat.seed + idx + 2, smokeH * (idx === 0 ? 1 : 0.72), 0.058, detailed ? 2.4 : 1.5, smokeGrid);
      putTracked(builtSmoke.objectIndex, [1, 0, 0, worldMouth[0], 0, 1, 0, worldMouth[1], 0, 0, 1, worldMouth[2]]);
      volumes.push({
        kind: 'vent-smoke',
        originM: worldMouth,
        lowM: builtSmoke.volume.lo,
        highM: builtSmoke.volume.hi,
        gridSize: builtSmoke.volume.n,
        density: builtSmoke.volume.dens,
        attenuationPerM: 1.0,
        albedoByBand: flat(0.018),
        source: 'hydrothermal sulphide black smoker plume volume',
      });
    });

    const wormMeshes = [0, 1, 2, 3].slice(0, detailed ? 4 : 3).map(v =>
      scene.single(buildTubeWorms(scene, habitat.seed + v + 1, detailed ? 56 : 32, 0.24, 0.72, detailed ? 0 : 1)),
    );
    const wormOffsets: readonly [number, number, number][] = detailed
      ? [
          [-1.15, 0.35, 0.92], [-0.45, 0.75, 1.05], [-1.65, 0.85, 0.95], [0.25, 0.45, 0.76], [-1.0, 1.35, 1.1],
          [1.85, 0.55, 0.82], [2.35, 1.15, 0.96], [-2.2, 1.65, 0.95], [0.55, 1.1, 0.86], [-1.85, 0.05, 0.65],
        ]
      : [
          [-0.9, -0.4, 1.0], [-0.4, 0.6, 1.1], [0.85, -0.35, 0.9], [1.1, 0.55, 1.0], [-1.3, 0.4, 0.85], [0.3, -0.9, 0.8],
        ];
    for (const [dx, dy, s] of wormOffsets) {
      const pt = patch.at(patch.nearestAlong([center[0] + dx, center[1] + dy, center[2]]), center[1] + dy, 0.15).p;
      const a = rng.u() * TAU;
      putTracked(
        wormMeshes[Math.floor(rng.u() * wormMeshes.length)]!,
        [s * Math.cos(a), -s * Math.sin(a), 0, pt[0], s * Math.sin(a), s * Math.cos(a), 0, pt[1], 0, 0, s, pt[2]],
      );
    }
    const musselObjs = [0, 1, 2].slice(0, detailed ? 3 : 2).map(v => scene.single(crowd(scene, 'mussel', v, detailed ? 0 : 1)));
    const anemoneObjs = [0, 1, 2].slice(0, detailed ? 3 : 1).map(v => scene.single(buildWhiteAnemone(scene, v, detailed ? 0 : 1)));
    const shrimpObj = scene.single(buildVentShrimp(scene));
    const musselTries = detailed ? 1400 : 64;
    for (let i = 0; i < musselTries; i++) {
      const x = center[0] + (rng.u() * 2 - 1) * 2.8;
      const y = center[1] + (rng.u() * 2 - 1) * 2.4;
      if (detailed) {
        const patchVal = noise(x * 0.9, y * 0.9, 1, 5) + 0.4 * noise(x * 3, y * 3, 1, 5);
        if (patchVal < 0.15 + 0.5 * rng.u()) continue;
      }
      const q = patch.at(patch.nearestAlong([x, y, center[2]]), y, 0.12).p;
      const a = rng.u() * TAU;
      putTracked(musselObjs[i % musselObjs.length]!, along([0.6 * Math.cos(a), 0.6 * Math.sin(a), 1], [Math.sin(a), Math.cos(a), 0], q, 0.07 + 0.07 * rng.u()));
    }
    const anemoneCount = detailed ? 90 : 18;
    for (let i = 0; i < anemoneCount; i++) {
      const x = center[0] + (rng.u() * 2 - 1) * 2.8;
      const y = center[1] + (rng.u() * 2 - 1) * 2.4;
      const sAlong = patch.nearestAlong([x, y, center[2]]);
      putTracked(anemoneObjs[i % anemoneObjs.length]!, along(patch.normal(sAlong, y, 0.12), [1, 0, 0], patch.at(sAlong, y, 0.12).p, 0.07 + 0.08 * rng.u()));
    }
    const shrimpCount = detailed ? 200 : 36;
    for (let i = 0; i < shrimpCount; i++) {
      const a = rng.u() * TAU;
      const h = 0.4 + 2.4 * rng.u();
      const rad = 0.40 + 0.35 * rng.u() + 0.30 * Math.max(0, 1.3 - h);
      putTracked(
        shrimpObj,
        facingFrame([rng.n(), rng.n(), 0.5 * rng.n()], [Math.cos(a), Math.sin(a), 0.3], [mainPos[0] + rad * Math.cos(a), mainPos[1] + rad * Math.sin(a), mainPos[2] + h], 0.048 + 0.02 * rng.u()),
      );
    }
  }

  const includeDrifters = options.includeDrifters ?? (
    cover.community === 'pelagic-drifters'
    || (habitat.submerged && habitat.habitable && habitat.depthM >= 180 && cover.community !== 'hydrothermal-vent')
  );
  if (includeDrifters && habitat.submerged && habitat.habitable) {
    const seedBase = options.drifterSeedBase ?? habitat.seed;
    const rng = new Rand(seedBase * 31 + 12);
    const forward = unit(sub(want.look, want.eye));
    const right = unit(cross(forward, [0, 0, 1]));
    const up = cross(right, forward);
    // source: legacy reef-life/scenes.ts drifters (2 jellies glow=0.022, 2 combs, 1 chain, 260 sparks)
    const jellyObj = scene.single(jelly(scene, seedBase + 3, (timeS * 0.25 + 0.25) % 1, 0.022, detailed ? 0 : 1));
    const combObj = scene.single(buildDrifter(scene, seedBase + 2, 'comb'));
    const chainObj = scene.single(buildDrifter(scene, seedBase + 5, 'chain'));
    const sparkObjs = detailed ? [1, 2, 3, 4, 5].map(i => scene.single(buildDrifter(scene, i, 'spark'))) : [];
    const placeRel = (fwdM: number, rightM: number, upM: number): Vector3 =>
      add(add(mad(want.eye, forward, fwdM), scale(right, rightM)), scale(up, upM));
    const mainJellyPos = placeRel(2.0, -0.35, 0.15);
    putTracked(jellyObj, [
      0.9 * 0.55, 0, 0.2 * 0.55, mainJellyPos[0],
      0, 0.95 * 0.55, 0, mainJellyPos[1],
      -0.2 * 0.55, 0, 0.9 * 0.55, mainJellyPos[2],
    ]);
    putTracked(combObj, along([0.3, 0.1, 1], [1, 0, 0], placeRel(1.7, 0.62, -0.05), 0.36));
    const chainPos = placeRel(2.7, 0.2, 0.4);
    putTracked(chainObj, [0.8, 0, 0, chainPos[0], 0, 0.8, 0, chainPos[1], 0, 0, 0.8, chainPos[2]]);
    const backJellyPos = placeRel(4.5, 1.5, -0.6);
    putTracked(jellyObj, [0.3, 0, 0, backJellyPos[0], 0, 0.3, 0, backJellyPos[1], 0, 0, 0.3, backJellyPos[2]]);
    putTracked(combObj, along([-0.4, 0.2, 1], [1, 0, 0], placeRel(4.2, -1.7, -0.8), 0.30));

    const sparkCount = detailed ? 260 : 160;
    const bluePeak = DRIFTER_RECORDS[2]!.glowPeakNm;
    const greenPeak = 506;
    for (let i = 0; i < sparkCount; i++) {
      const distM = 0.9 + 9.0 * rng.u();
      const pos = placeRel(distM, (rng.u() * 2 - 1) * distM * 0.75, (rng.u() * 2 - 1) * distM * 0.50);
      const rad = 0.0016 + 0.003 * (rng.u() ** 3);
      const peakNm = i % 5 === 0 ? greenPeak : bluePeak;
      const emit = band(nm => 2.2 * Math.exp(-(((nm - peakNm) / 24) ** 2)));
      if (sparkObjs.length > 0) {
        putTracked(sparkObjs[i % sparkObjs.length]!, [rad, 0, 0, pos[0], 0, rad, 0, pos[1], 0, 0, rad, pos[2]]);
      }
      points.push({
        kind: 'drifter-spark',
        positionM: pos,
        radiusM: rad * 1.4,
        reflectanceByBand: flat(0.2),
        emissionByBandWm2: emit,
        glowPeakNm: peakNm,
      });
    }
  }

  if (options.includeRubble && habitat.submerged && habitat.habitable) {
    const rng = new Rand(habitat.seed * 37 + 91);
    const chips = [0, 1, 2, 3, 4, 5, 6, 7].map(v => scene.single(buildRubbleChip(scene, v)));
    const reachM = Math.min(7, want.farM ?? 7);
    const perM2 = options.rubblePerM2 ?? 2;
    const tries = Math.min(detailed ? 2200 : 120, Math.round(perM2 * reachM * reachM * (detailed ? 2 : 1)));
    const s0 = patch.nearestAlong(want.eye);
    let placedRubble = 0;
    const maxRubble = detailed ? 500 : 80;
    for (let i = 0; i < tries && placedRubble < maxRubble; i++) {
      const s = s0 + (2 * rng.u() - 1) * reachM;
      const y = want.eye[1] + (2 * rng.u() - 1) * reachM;
      const q = patch.at(s, y, 0.05);
      const g = 0.6 + 1.3 * (rng.u() ** 2);
      const hollowBias = detailed ? smooth(-0.10, 0.02, q.sandM) * smooth(0.40, 0.05, q.sandM) : 1;
      const a = rng.u() * TAU;
      const k = rng.u();
      const pDraw = rng.u();
      if (pDraw > hollowBias) continue;
      if (want.keep && !want.keep(q.p, 0.03)) continue;
      const n = patch.normal(s, y, 0.05);
      if (n[2] < 0.55) continue;
      putTracked(chips[Math.floor(k * chips.length)]!, along(n, [Math.cos(a), Math.sin(a), 0], mad(q.p, n, 0.003), g), [0.7 + 0.6 * k, 0.7 + 0.6 * pDraw, 1]);
      placedRubble++;
    }
  }

  let fishCount = 0;
  const fishMap = options.fishCounts ?? (options.includeFish === false ? {} : defaultFishCounts(habitat, cover));
  const fishBaseCount = scene.ni;
  if (Object.keys(fishMap).length > 0 && habitat.submerged && habitat.habitable) {
    const fishSeed = options.fishSeed ?? (habitat.seed * 41 + 4);
    const pixRad = 2 * Math.tan(want.fovDeg * Math.PI / 360) / want.widthPx;
    const centre = options.fishCentreM ?? want.look;
    const radiusM = options.fishRadiusM ?? SCHOOL_RADIUS_M;
    const groundZ = (x: number, y: number): number => patch.at(patch.alongForX(x), y, 0.5).p[2];
    for (const { species: spec, swimmers } of schools(fishMap, fishSeed, centre, radiusM, groundZ, timeS)) {
        const visibleSwimmers = swimmers.filter(s => len(sub(s.p, want.eye)) > Math.max(0.35, spec.size * 1.6));
        release(scene, spec, visibleSwimmers, want.eye, pixRad, fishSeed);
        fishCount += visibleSwimmers.length;
    }
    if (options.includeRay) {
      const rayObj = scene.single(ray(scene, 0.15, true, detailed ? 0 : 1));
      const rayPos: Vector3 = [want.look[0] + 5.6, 6.5, want.look[2] + 0.6];
      putTracked(rayObj, facingFrame([-0.8, -0.5, 0.05], [0.1, 0.1, 1], rayPos, 2.6));
    }
    if (options.includeWhale) {
      const whaleObj = scene.single(whale(scene, 0.2));
      const whalePos: Vector3 = [want.look[0] + 17, 25, want.look[2] - 1.6];
      putTracked(whaleObj, facingFrame([-1, 0.25, 0.06], [0, 0, 1], whalePos, 12));
    }
  }

  if (habitat.submerged) {
    const snowRng = new Rand(habitat.seed * 47 + 19);
    const forward = unit(sub(want.look, want.eye));
    const right = unit(cross(forward, [0, 0, 1]));
    const up = cross(right, forward);
    const snowCount = habitat.depthM > 150 ? 28 : 42;
    for (let i = 0; i < snowCount; i++) {
      const distM = 0.6 + 6.5 * snowRng.u();
      const pos = add(add(mad(want.eye, forward, distM), scale(right, (snowRng.u() * 2 - 1) * distM * 0.7)), scale(up, (snowRng.u() * 2 - 1) * distM * 0.45));
      points.push({
        kind: 'marine-snow',
        positionM: pos,
        radiusM: 0.0018 + 0.0022 * snowRng.u(),
        reflectanceByBand: BASE.sand,
        emissionByBandWm2: flat(0),
      });
    }
    const kWater = waterAttenuationByBand(habitat.kdPerM);
    const waterAlbedo = kWater.map(k => sat(0.06 / (k + 0.06)));
    volumes.push({
      kind: 'water-column',
      originM: want.look,
      lowM: [-60, -60, -Math.max(40, habitat.depthM + 20)],
      highM: [60, 60, 0],
      gridSize: [1, 1, 1],
      density: new Float32Array([1]),
      attenuationPerM: habitat.kdPerM,
      albedoByBand: waterAlbedo,
      source: 'Pope & Fry 1997 + habitat waters kdPerM optical column',
    });
  }

  const stuffs = table(scene);
  const blueDiveLamp = options.blueDiveLamp ?? (habitat.isNight && cover.community === 'coral-reef');
  const lampScale = options.lampPowerScale ?? 1;
  const lampSpec = blueDiveLamp ? diveLampByBandWm2(lampScale) : flat(0);
  const incidentByBandWm2 = habitat.bandIrradianceWm2.map((dayWm2, i) => dayWm2 + lampSpec[i]!);
  const emission = computeReefEmission(
    habitat,
    settled,
    stuffs,
    ventMouthWorldPositions,
    points,
    incidentByBandWm2,
    blueDiveLamp,
  );

  let idxCounter = 0;
  scene.instances((obj, m) => {
    if (idxCounter >= fishBaseCount) {
      placedObjects.push({ obj, m, tint: [1, 1, 1] });
    }
    idxCounter++;
  });

  const laidMeshes: LaidMesh[] = scene.mesh.map(meshToLaid);
  const laidMaterials: LaidMaterial[] = stuffs.map(entry => stuffToLaidMaterial(entry.s, incidentByBandWm2));
  const laidCopies: LaidCopy[] = [];
  let totalTriangles = 0;
  for (const placed of placedObjects) {
    const objParts = scene.obj[placed.obj];
    if (!objParts) continue;
    for (const part of objParts) {
      if (part.mesh === undefined) continue;
      const partMesh = scene.mesh[part.mesh];
      if (!partMesh) continue;
      totalTriangles += partMesh.nt;
      const partTint = part.tint ?? [1, 1, 1];
      laidCopies.push({
        mesh: part.mesh,
        m: mul(placed.m, part.m),
        tint: [placed.tint[0] * partTint[0], placed.tint[1] * partTint[1], placed.tint[2] * partTint[2]],
      });
    }
  }

  return {
    habitat,
    cover,
    dynamics,
    surfaces: { meshes: laidMeshes, materials: laidMaterials, copies: laidCopies },
    stuffs,
    volumes,
    points,
    ...options.surfFoam && { surfFoam: options.surfFoam },
    emission,
    colonies: settled,
    stats: {
      settledCount: settled.length,
      byLevel,
      shapesCount,
      copyCount: laidCopies.length,
      totalTriangles,
      bedTriangles,
      kelpCount,
      seagrassCount,
      ventChimneys,
      fishCount,
      volumeCount: volumes.length,
      pointCount: points.length,
      lampCount: emission.lamps.length,
    },
  };
}

// source: legacy reef-life/reef-life.md switching bands or lamps redoes light only while shapes and places stay
export function relightReefPicture(
  packet: ReefPicturePacket,
  nextHabitat: SeaHabitat,
  options: { readonly blueDiveLamp?: boolean; readonly lampPowerScale?: number } = {},
): ReefPicturePacket {
  const blueDiveLamp = options.blueDiveLamp ?? (nextHabitat.isNight && packet.cover.community === 'coral-reef');
  const lampSpec = blueDiveLamp ? diveLampByBandWm2(options.lampPowerScale ?? 1) : flat(0);
  const incidentByBandWm2 = nextHabitat.bandIrradianceWm2.map((dayWm2, i) => dayWm2 + lampSpec[i]!);
  const ventMouths = packet.volumes.filter(v => v.kind === 'vent-smoke').map(v => v.originM);
  const emission = computeReefEmission(
    nextHabitat,
    packet.colonies,
    packet.stuffs,
    ventMouths,
    packet.points,
    incidentByBandWm2,
    blueDiveLamp,
  );
  const laidMaterials: LaidMaterial[] = packet.stuffs.map(entry => stuffToLaidMaterial(entry.s, incidentByBandWm2));
  return {
    ...packet,
    habitat: nextHabitat,
    surfaces: { ...packet.surfaces, materials: laidMaterials },
    emission,
    stats: { ...packet.stats, lampCount: emission.lamps.length },
  };
}

function bandProjectionMatrix(): readonly (readonly [number, number, number])[] {
  return bandToLinearRgbMatrix();
}

function sampleSmokeDensity(volume: ReefVolume, worldPos: Vector3): number {
  const rx = worldPos[0] - volume.originM[0];
  const ry = worldPos[1] - volume.originM[1];
  const rz = worldPos[2] - volume.originM[2];
  const u = (rx - volume.lowM[0]) / Math.max(1e-6, volume.highM[0] - volume.lowM[0]);
  const v = (ry - volume.lowM[1]) / Math.max(1e-6, volume.highM[1] - volume.lowM[1]);
  const w = (rz - volume.lowM[2]) / Math.max(1e-6, volume.highM[2] - volume.lowM[2]);
  if (u < 0 || u >= 1 || v < 0 || v >= 1 || w < 0 || w >= 1) return 0;
  const [nx, ny, nz] = volume.gridSize;
  const ix = Math.min(nx - 1, Math.floor(u * nx));
  const iy = Math.min(ny - 1, Math.floor(v * ny));
  const iz = Math.min(nz - 1, Math.floor(w * nz));
  return volume.density[(iz * ny + iy) * nx + ix]!;
}

// source: 16-band underwater deferred spectral rasterizer using core CIE observer, sRGB twin, and Pope & Fry 1997 optics
export function renderReefPictureCpu(
  packet: ReefPicturePacket,
  camera: CpuRenderCamera,
  options: CpuRenderOptions = {},
): CpuReefImage {
  const width = Math.max(8, Math.round(camera.widthPx));
  const height = Math.max(8, Math.round(camera.heightPx));
  const pixelCount = width * height;
  const zBuf = new Float32Array(pixelCount).fill(1e9);
  const matBuf = new Int32Array(pixelCount).fill(-1);
  const wxBuf = new Float32Array(pixelCount);
  const wyBuf = new Float32Array(pixelCount);
  const wzBuf = new Float32Array(pixelCount);
  const nxBuf = new Float32Array(pixelCount);
  const nyBuf = new Float32Array(pixelCount);
  const nzBuf = new Float32Array(pixelCount);
  const c0Buf = new Float32Array(pixelCount);
  const c1Buf = new Float32Array(pixelCount);
  const c2Buf = new Float32Array(pixelCount);

  const forward = unit(sub(camera.look, camera.eye));
  const rawRight = cross(forward, [0, 0, 1]);
  const right = len(rawRight) > 1e-4 ? unit(rawRight) : [1, 0, 0] as Vector3;
  const up = cross(right, forward);
  const aspect = width / height;
  const tanHalfY = Math.tan((camera.fovDeg * Math.PI) / 360);
  const tanHalfX = tanHalfY * aspect;
  const sunDir = unit(options.sunDir ?? [0.28, -0.42, 0.86]);

  const projectVertex = (worldPos: Vector3): [number, number, number] => {
    const rel = sub(worldPos, camera.eye);
    const cz = dot(rel, forward);
    const cx = dot(rel, right);
    const cy = dot(rel, up);
    const invZ = cz > 0.04 ? 1 / cz : 1 / 0.04;
    const sx = (0.5 + 0.5 * (cx * invZ) / tanHalfX) * width;
    const sy = (0.5 - 0.5 * (cy * invZ) / tanHalfY) * height;
    return [sx, sy, cz];
  };

  const maxTriangles = options.maxTriangles ?? 2_000_000;
  let renderedTriangles = 0;
  const meshes = packet.surfaces.meshes;
  const stuffs = packet.stuffs;

  const meshBounds = meshes.map(mesh => {
    let minX = 1e9;
    let minY = 1e9;
    let minZ = 1e9;
    let maxX = -1e9;
    let maxY = -1e9;
    let maxZ = -1e9;
    for (let i = 0; i < mesh.corners; i++) {
      const x = mesh.p[3 * i]!;
      const y = mesh.p[3 * i + 1]!;
      const z = mesh.p[3 * i + 2]!;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
    const cx = 0.5 * (minX + maxX);
    const cy = 0.5 * (minY + maxY);
    const cz = 0.5 * (minZ + maxZ);
    const r = Math.hypot(maxX - cx, maxY - cy, maxZ - cz);
    return { c: [cx, cy, cz] as Vector3, r };
  });

  const sortedCopies: { readonly copy: LaidCopy; readonly key: number }[] = [];
  let copyIdx = 0;
  for (const copy of packet.surfaces.copies) {
    const ci = copyIdx++;
    const mesh = meshes[copy.mesh];
    if (!mesh || mesh.triangles === 0) continue;
    const b = meshBounds[copy.mesh]!;
    const m: Affine = [...copy.m];
    const wc = transformPoint(m, b.c);
    const sMax = Math.max(
      Math.hypot(m[0]!, m[4]!, m[8]!),
      Math.hypot(m[1]!, m[5]!, m[9]!),
      Math.hypot(m[2]!, m[6]!, m[10]!),
    );
    const wr = b.r * sMax;
    const rel = sub(wc, camera.eye);
    const cz = dot(rel, forward);
    if (cz + wr < 0.05) continue;
    const cx = Math.abs(dot(rel, right));
    const cy = Math.abs(dot(rel, up));
    const spanZ = Math.max(0.1, cz);
    if (cx - wr > spanZ * tanHalfX * 1.15 || cy - wr > spanZ * tanHalfY * 1.15) continue;
    const isBed = ci === 0 && wr > 8;
    sortedCopies.push({ copy, key: isBed ? -1e6 : Math.max(0, cz - wr) });
  }
  sortedCopies.sort((a, b) => a.key - b.key);

  for (const { copy } of sortedCopies) {
    if (renderedTriangles >= maxTriangles) break;
    const mesh = meshes[copy.mesh]!;
    const m: Affine = [...copy.m];
    const tint = copy.tint;
    const nv = mesh.corners;
    const projX = new Float32Array(nv);
    const projY = new Float32Array(nv);
    const projZ = new Float32Array(nv);
    const worldX = new Float32Array(nv);
    const worldY = new Float32Array(nv);
    const worldZ = new Float32Array(nv);
    const normX = new Float32Array(nv);
    const normY = new Float32Array(nv);
    const normZ = new Float32Array(nv);
    const seenV = new Uint8Array(nv);

    const prepVertex = (vi: number): void => {
      if (seenV[vi]) return;
      seenV[vi] = 1;
      const wp = transformPoint(m, [mesh.p[3 * vi]!, mesh.p[3 * vi + 1]!, mesh.p[3 * vi + 2]!]);
      const wn = turn(m, [mesh.n[3 * vi]!, mesh.n[3 * vi + 1]!, mesh.n[3 * vi + 2]!]);
      const pr = projectVertex(wp);
      worldX[vi] = wp[0];
      worldY[vi] = wp[1];
      worldZ[vi] = wp[2];
      normX[vi] = wn[0];
      normY[vi] = wn[1];
      normZ[vi] = wn[2];
      projX[vi] = pr[0];
      projY[vi] = pr[1];
      projZ[vi] = pr[2];
    };

    for (let t = 0; t < mesh.triangles; t++) {
      if (renderedTriangles >= maxTriangles) break;
      const i0 = mesh.f[3 * t]!;
      const i1 = mesh.f[3 * t + 1]!;
      const i2 = mesh.f[3 * t + 2]!;
      prepVertex(i0);
      prepVertex(i1);
      prepVertex(i2);
      const z0 = projZ[i0]!;
      const z1 = projZ[i1]!;
      const z2 = projZ[i2]!;
      if (z0 <= 0.06 || z1 <= 0.06 || z2 <= 0.06) continue;

      const x0 = projX[i0]!;
      const y0 = projY[i0]!;
      const x1 = projX[i1]!;
      const y1 = projY[i1]!;
      const x2 = projX[i2]!;
      const y2 = projY[i2]!;
      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)));
      if (minX > maxX || minY > maxY) continue;

      const area2 = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(area2) < 1e-5) continue;
      const invArea2 = 1 / area2;
      renderedTriangles++;
      const matIdx = mesh.m[t]!;
      const c00 = mesh.c[3 * i0]! * tint[0];
      const c01 = mesh.c[3 * i0 + 1]! * tint[1];
      const c02 = mesh.c[3 * i0 + 2]! * tint[2];
      const c10 = mesh.c[3 * i1]! * tint[0];
      const c11 = mesh.c[3 * i1 + 1]! * tint[1];
      const c12 = mesh.c[3 * i1 + 2]! * tint[2];
      const c20 = mesh.c[3 * i2]! * tint[0];
      const c21 = mesh.c[3 * i2 + 1]! * tint[1];
      const c22 = mesh.c[3 * i2 + 2]! * tint[2];

      for (let py = minY; py <= maxY; py++) {
        const cy = py + 0.5;
        const rowOff = py * width;
        for (let px = minX; px <= maxX; px++) {
          const cx = px + 0.5;
          const b0 = ((x1 - cx) * (y2 - cy) - (x2 - cx) * (y1 - cy)) * invArea2;
          const b1 = ((x2 - cx) * (y0 - cy) - (x0 - cx) * (y2 - cy)) * invArea2;
          const b2 = 1 - b0 - b1;
          if (b0 < -1e-4 || b1 < -1e-4 || b2 < -1e-4) continue;
          const depth = b0 * z0 + b1 * z1 + b2 * z2;
          const pix = rowOff + px;
          if (depth >= zBuf[pix]!) continue;
          zBuf[pix] = depth;
          matBuf[pix] = matIdx;
          wxBuf[pix] = b0 * worldX[i0]! + b1 * worldX[i1]! + b2 * worldX[i2]!;
          wyBuf[pix] = b0 * worldY[i0]! + b1 * worldY[i1]! + b2 * worldY[i2]!;
          wzBuf[pix] = b0 * worldZ[i0]! + b1 * worldZ[i1]! + b2 * worldZ[i2]!;
          nxBuf[pix] = b0 * normX[i0]! + b1 * normX[i1]! + b2 * normX[i2]!;
          nyBuf[pix] = b0 * normY[i0]! + b1 * normY[i1]! + b2 * normY[i2]!;
          nzBuf[pix] = b0 * normZ[i0]! + b1 * normZ[i1]! + b2 * normZ[i2]!;
          c0Buf[pix] = b0 * c00 + b1 * c10 + b2 * c20;
          c1Buf[pix] = b0 * c01 + b1 * c11 + b2 * c21;
          c2Buf[pix] = b0 * c02 + b1 * c12 + b2 * c22;
        }
      }
    }
  }

  const hab = packet.habitat;
  const kWater = waterAttenuationByBand(hab.kdPerM);
  const infrared = options.infrared800nm ?? false;
  const blueLamp = !infrared && (options.blueDiveLamp ?? (hab.isNight && packet.cover.community === 'coral-reef'));
  const yellowFilter = !infrared && (options.yellowBarrierFilter ?? blueLamp);
  const lampPower = options.lampPowerScale ?? 1;
  const lampBand = blueLamp ? diveLampByBandWm2(lampPower) : infrared ? flat(35 * lampPower) : flat(0);
  const isVentDark = packet.cover.community === 'hydrothermal-vent' && hab.depthM > 200;
  const isDrifterDark = packet.cover.community === 'pelagic-drifters' || (hab.depthM > 250 && !isVentDark);
  const subLampBand = isVentDark
    ? band(nm => 18 * lampPower * (0.45 + 0.55 * smooth(420, 620, nm)))
    : isDrifterDark
      ? band(nm => 0.35 * Math.exp(-(((nm - 475) / 55) ** 2)))
      : flat(0);
  const dayScale = hab.isNight || infrared || hab.depthM > 250 ? 0 : 1;
  // source: Schott GG495 longpass barrier filter blocking 450 nm excitation (<0.05% transmission below 485 nm)
  const filterByBand = yellowFilter ? band(nm => 0.0002 + 0.9998 * smooth(490, 516, nm)) : flat(1);
  const bandToRgb = bandProjectionMatrix();

  // source: Pope & Fry 1997 clear ocean downwelling and Rayleigh-Petzold blue-cyan water backscattering
  const surfaceDayBand = band(nm => {
    const solar = 1.0 - 0.10 * smooth(580, 700, nm) - 0.12 * smooth(440, 400, nm);
    return dayScale * 4.8 * solar;
  });
  const waterScatterBand = band(nm => 0.015 * ((475 / nm) ** 2.6) * (1 + 1.8 * Math.max(0, hab.kdPerM - 0.04)));

  // source: underwater chromatic adaptation white balance at mean scene depth (legacy reef-life/scenes.ts white: 0.68..0.88)
  const whiteShare = options.whiteBalance ?? (blueLamp || isDrifterDark ? 0 : isVentDark ? 0.65 : 0.72);
  const refDepthM = Math.max(0.5, Math.min(18, -camera.look[2]));
  const refDownBand = LAM.map((_, b) => Math.max(0.08, Math.exp(-kWater[b]! * refDepthM * 0.75)));
  const refDownRgb = radianceToLinearRgb(refDownBand);
  const refMean = (refDownRgb[0] + refDownRgb[1] + refDownRgb[2]) / 3 || 1;
  const wbR = 1 + whiteShare * (Math.min(3.4, refMean / Math.max(0.06, refDownRgb[0])) - 1);
  const wbG = 1 + whiteShare * (Math.min(2.2, refMean / Math.max(0.06, refDownRgb[1])) - 1);
  const wbB = 1 + whiteShare * (Math.min(1.6, refMean / Math.max(0.06, refDownRgb[2])) - 1);

  const radR = new Float32Array(pixelCount);
  const radG = new Float32Array(pixelCount);
  const radB = new Float32Array(pixelCount);
  const fluoLuma = new Float32Array(pixelCount);
  const incidentBuf = new Float64Array(BANDS);

  const aoAt = (px: number, py: number, centerZ: number): number => {
    if (centerZ > 1e8) return 1;
    let occ = 0;
    const step = width > 120 ? 2 : 1;
    for (const [dx, dy] of [[-step, 0], [step, 0], [0, -step], [0, step], [-step, -step], [step, step]] as const) {
      const qx = px + dx;
      const qy = py + dy;
      if (qx < 0 || qx >= width || qy < 0 || qy >= height) continue;
      const dz = centerZ - zBuf[qy * width + qx]!;
      if (dz > 0.015 && dz < 0.85) occ += smooth(0.015, 0.28, dz);
    }
    return 1 - 0.36 * Math.min(1, occ / 4.2);
  };

  for (let py = 0; py < height; py++) {
    const nyRay = (0.5 - (py + 0.5) / height) * 2 * tanHalfY;
    const rowOff = py * width;
    for (let px = 0; px < width; px++) {
      const pix = rowOff + px;
      const distM = zBuf[pix]!;
      const matIdx = matBuf[pix]!;
      if (matIdx < 0 || distM > 1e8) {
        const nxRay = ((px + 0.5) / width - 0.5) * 2 * tanHalfX;
        const rayDir = unit(add(add(forward, scale(right, nxRay)), scale(up, nyRay)));
        const eyeDepthM = Math.max(0.2, -camera.eye[2]);
        const upLift = smooth(-0.15, 0.65, rayDir[2]);
        const snellGlow = rayDir[2] > 0.12
          ? smooth(0.12, 0.58, rayDir[2]) * (0.45 + 0.22 * noise(rayDir[0] * 14, rayDir[1] * 14, 0, 17))
          : 0;
        let bgR = 0;
        let bgG = 0;
        let bgB = 0;
        if (infrared) {
          radR[pix] = 0;
          radG[pix] = 0;
          radB[pix] = 0;
          continue;
        }

        for (let b = 0; b < BANDS; b++) {
          const depthAtten = Math.exp(-kWater[b]! * eyeDepthM * (1.15 - 0.45 * upLift));
          const colScatter = surfaceDayBand[b]! * depthAtten * (waterScatterBand[b]! / (kWater[b]! + 0.032)) * (0.72 + 1.35 * upLift + 1.1 * snellGlow);
          const filtered = colScatter * filterByBand[b]!;
          bgR += filtered * bandToRgb[b]![0];
          bgG += filtered * bandToRgb[b]![1];
          bgB += filtered * bandToRgb[b]![2];
        }
        radR[pix] = bgR * wbR;
        radG[pix] = bgG * wbG;
        radB[pix] = bgB * wbB;
        continue;
      }

      const stuffVal: Stuff = stuffs[matIdx]?.s ?? {};
      const wx = wxBuf[pix]!;
      const wy = wyBuf[pix]!;
      const wz = wzBuf[pix]!;
      const normal = unit([nxBuf[pix]!, nyBuf[pix]!, nzBuf[pix]!]);
      const p1Amt = c0Buf[pix]!;
      const p2Amt = c1Buf[pix]!;
      const glowAmt = c2Buf[pix]!;
      const depthM = Math.max(0.05, -wz);
      const viewDir = unit([camera.eye[0] - wx, camera.eye[1] - wy, camera.eye[2] - wz]);
      const nDotView = Math.max(0.10, Math.abs(dot(normal, viewDir)));
      const rawSun = dot(normal, sunDir);
      const thin = stuffVal.thin ?? 0;
      const nDotSun = thin > 0.2 ? Math.max(0, rawSun) + 0.45 * thin * Math.max(0, -rawSun) : Math.max(0, rawSun);
      const ao = aoAt(px, py, distM);
      const bumpAmp = stuffVal.bump ?? 0.15;
      const fineFreq = Math.min(60, Math.max(4, (stuffVal.fine ?? 80) * 0.12));
      const microTex = bumpAmp > 0.05 ? 1 + 0.12 * bumpAmp * noise(wx * fineFreq, wy * fineFreq, wz * fineFreq, matIdx + 11) : 1;
      const caustic = dayScale > 0 && depthM < 18
        ? 1 + 0.26 * Math.exp(-depthM / 8) * Math.max(0, rawSun) * Math.max(0, 0.55 - Math.abs(noise(wx * 1.4, wy * 1.4, wz * 0.4, 71)))
        : 1;
      const lampAtten = 1 / (1 + 0.14 * distM * distM);

      const baseSpec = stuffVal.base ?? BASE.tissue;
      const p1Spec = stuffVal.p1 ?? PIG.none;
      const p2Spec = stuffVal.p2 ?? PIG.none;
      const mirror = stuffVal.mirror ?? 0;
      const thinFactor = (1 - 0.60 * thin) * (1 - 0.65 * mirror);
      const specGlint = mirror > 0.02
        ? mirror * Math.pow(Math.max(0, dot(normal, unit(add(sunDir, viewDir)))), 14) * 1.6
        : 0;

      if (infrared) {
        // source: Palmer & Williams 1974 pure water 800 nm absorption (~2.07/m); biological pigments largely transparent in NIR
        const irPath = Math.exp(-2.1 * distM);
        const irBase = Math.max(0.18, (baseSpec[BANDS - 1] ?? 0.65) * Math.exp(-0.08 * (p1Amt * (p1Spec[BANDS - 1] ?? 0))));
        const irVal = irBase * (35 * lampPower * irPath * lampAtten * (0.28 + 0.72 * nDotView) * ao) * irPath;
        radR[pix] = irVal;
        radG[pix] = irVal;
        radB[pix] = irVal;
        continue;
      }

      for (let b = 0; b < BANDS; b++) {
        const pathT = Math.exp(-kWater[b]! * distM);
        const dayDown = surfaceDayBand[b]! * Math.exp(-kWater[b]! * depthM * 0.72);
        const direct = dayDown * (0.24 * ao + 0.96 * nDotSun * caustic * (0.55 + 0.45 * ao));
        const lampHit = (lampBand[b]! + subLampBand[b]!) * pathT * lampAtten * (0.24 + 0.76 * nDotView);
        incidentBuf[b] = direct + lampHit;
      }

      const fluo = stuffVal.fluo;
      let fluoExcite = 0;
      if (fluo) {
        for (let b = 0; b < BANDS; b++) fluoExcite += incidentBuf[b]! * fluo.ex[b]!;
      }
      const fluoScale = fluoExcite * Math.max(0, glowAmt) * (blueLamp ? 4.5 : 1.2);
      const intrinsicGlow = stuffVal.glow;
      const rimBoost = isDrifterDark ? 0.55 + 1.45 * (1 - nDotView) ** 1.4 : 1.0;

      let r = 0;
      let g = 0;
      let bl = 0;
      let fR = 0;
      let fG = 0;
      let fB = 0;

      for (let b = 0; b < BANDS; b++) {
        const refl = baseSpec[b]! * Math.exp(-(p1Amt * p1Spec[b]! + p2Amt * p2Spec[b]!)) * thinFactor * microTex + specGlint * 0.4;
        const pathT = Math.exp(-kWater[b]! * distM);
        const waterVeil = surfaceDayBand[b]! * Math.exp(-kWater[b]! * depthM) * (waterScatterBand[b]! / (kWater[b]! + 0.035));
        const fluoVal = fluo ? fluo.em[b]! * fluoScale : 0;
        const bioVal = intrinsicGlow ? intrinsicGlow[b]! * Math.max(0.25, glowAmt) * rimBoost * 3.8 : 0;
        const exitance = (refl * incidentBuf[b]! + fluoVal + bioVal) * pathT + waterVeil * (1 - pathT);
        const filtered = exitance * filterByBand[b]!;
        r += filtered * bandToRgb[b]![0];
        g += filtered * bandToRgb[b]![1];
        bl += filtered * bandToRgb[b]![2];
        if (fluoVal > 0) {
          const fOut = fluoVal * pathT * filterByBand[b]!;
          fR += fOut * bandToRgb[b]![0];
          fG += fOut * bandToRgb[b]![1];
          fB += fOut * bandToRgb[b]![2];
        }
      }
      radR[pix] = r * wbR;
      radG[pix] = g * wbG;
      radB[pix] = bl * wbB;
      fluoLuma[pix] = rec709Luma([fR, fG, fB]);
    }
  }

  let smokeOpacitySum = 0;
  const smokeVols = packet.volumes.filter(v => v.kind === 'vent-smoke');
  if (smokeVols.length > 0) {
    for (let py = 0; py < height; py++) {
      const ny = (0.5 - (py + 0.5) / height) * 2 * tanHalfY;
      for (let px = 0; px < width; px++) {
        const nx = ((px + 0.5) / width - 0.5) * 2 * tanHalfX;
        const rayDir = unit(add(add(forward, scale(right, nx)), scale(up, ny)));
        const pix = py * width + px;
        const maxDist = Math.min(18, zBuf[pix]!);
        let tau = 0;
        const stepM = 0.14;
        for (let d = 0.3; d < maxDist; d += stepM) {
          const samplePos = mad(camera.eye, rayDir, d);
          for (const vol of smokeVols) {
            const dens = sampleSmokeDensity(vol, samplePos);
            if (dens > 0) tau += dens * vol.attenuationPerM * stepM;
          }
          if (tau > 5) break;
        }
        if (tau > 0.005) {
          const trans = Math.exp(-tau);
          const opacity = 1 - trans;
          smokeOpacitySum += opacity;
          const smokeGlow = 0.018 * opacity;
          radR[pix] = radR[pix]! * trans + smokeGlow;
          radG[pix] = radG[pix]! * trans + smokeGlow;
          radB[pix] = radB[pix]! * trans + smokeGlow;
        }
      }
    }
  }

  for (const pt of packet.points) {
    const proj = projectVertex(pt.positionM);
    if (proj[2] <= 0.12) continue;
    const cx = Math.round(proj[0]);
    const cy = Math.round(proj[1]);
    if (cx < 0 || cx >= width || cy < 0 || cy >= height) continue;
    const radPx = Math.max(1, Math.min(6, Math.round((pt.radiusM * height) / (2 * proj[2] * tanHalfY))));
    const emit = pt.emissionByBandWm2;
    let pr = 0;
    let pg = 0;
    let pb = 0;
    for (let b = 0; b < BANDS; b++) {
      const pathT = Math.exp(-kWater[b]! * proj[2]);
      const val = (emit[b]! * 1.4 + pt.reflectanceByBand[b]! * surfaceDayBand[b]! * Math.exp(-kWater[b]! * Math.max(0, -pt.positionM[2])) * 0.18) * pathT * filterByBand[b]!;
      pr += val * bandToRgb[b]![0];
      pg += val * bandToRgb[b]![1];
      pb += val * bandToRgb[b]![2];
    }
    for (let dy = -radPx; dy <= radPx; dy++) {
      const py = cy + dy;
      if (py < 0 || py >= height) continue;
      for (let dx = -radPx; dx <= radPx; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= width) continue;
        const r2 = (dx * dx + dy * dy) / (radPx * radPx + 0.5);
        if (r2 > 1) continue;
        const pix = py * width + px;
        if (proj[2] > zBuf[pix]! + 0.05) continue;
        const falloff = Math.exp(-2.4 * r2);
        radR[pix]! += pr * falloff;
        radG[pix]! += pg * falloff;
        radB[pix]! += pb * falloff;
      }
    }
  }

  const rgba = new Uint8ClampedArray(pixelCount * 4);
  const exposure = options.exposure ?? (blueLamp ? 2.6 : isVentDark ? 1.8 : isDrifterDark ? 1.9 : 1.15);
  let hits = 0;
  let sumLuma = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let maxLuma = 0;
  let sumFluo = 0;
  let sumDepth = 0;

  for (let i = 0; i < pixelCount; i++) {
    if (zBuf[i]! < 1e8) {
      hits++;
      sumDepth += zBuf[i]!;
    }
    const rLin = Math.max(0, radR[i]! * exposure);
    const gLin = Math.max(0, radG[i]! * exposure);
    const bLin = Math.max(0, radB[i]! * exposure);
    const rTone = rLin / (1 + rLin);
    const gTone = gLin / (1 + gLin);
    const bTone = bLin / (1 + bLin);
    const luma = rec709Luma([rTone, gTone, bTone]);
    sumLuma += luma;
    sumR += rTone;
    sumG += gTone;
    sumB += bTone;
    if (luma > maxLuma) maxLuma = luma;
    sumFluo += fluoLuma[i]!;
    rgba[4 * i] = Math.round(255 * linearToSrgbScalar(rTone));
    rgba[4 * i + 1] = Math.round(255 * linearToSrgbScalar(gTone));
    rgba[4 * i + 2] = Math.round(255 * linearToSrgbScalar(bTone));
    rgba[4 * i + 3] = 255;
  }

  const invPixels = 1 / pixelCount;
  const meanR = sumR * invPixels;
  const meanG = sumG * invPixels;
  const meanB = sumB * invPixels;
  return {
    width,
    height,
    rgba,
    metrics: {
      hitShare: hits * invPixels,
      meanLuma: sumLuma * invPixels,
      meanR,
      meanG,
      meanB,
      maxLuma,
      blueToRedRatio: meanB / Math.max(1e-5, meanR),
      greenToRedRatio: meanG / Math.max(1e-5, meanR),
      fluorescenceMeanLuma: sumFluo * invPixels,
      smokeOpacityMean: smokeOpacitySum * invPixels,
      meanDepthM: hits > 0 ? sumDepth / hits : 0,
      renderedTriangles,
    },
  };
}
