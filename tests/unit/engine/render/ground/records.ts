import { SUBSTANCES } from '../../../../../src/core/physics/matter/substances/index';
import { PAINT_UM } from '../../../../../src/core/physics/matter/substances/paint';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';

export type Rgb = readonly [number, number, number];

export type GroundDebugView =
  | 'full'
  | 'steps'
  | 'cone'
  | 'normal'
  | 'cover'
  | 'slope'
  | 'shadow'
  | 'stones';

export const GROUND_DEBUG_MODES: readonly GroundDebugView[] = [
  'full', 'steps', 'cone', 'normal', 'cover', 'slope', 'shadow', 'stones',
];

export interface GroundCamera {
  readonly eyeM: Vec3;
  readonly right: Vec3;
  readonly down: Vec3;
  readonly forward: Vec3;
  readonly focalPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly nearM?: number;
}

export interface GroundLightRecord {
  readonly sunDir: Vec3;
  readonly sunRadiusRad: number;
  readonly sunFlux: Rgb;
  readonly exposure: number;
  readonly skyZenith: Rgb;
  readonly skyHorizon: Rgb;
  readonly airScaleM: number;
  readonly hazeExtPerM: number;
  readonly hazeScaleM: number;
  readonly rayleighPerM: Rgb;
  readonly miePerM: Rgb;
  readonly mieG: number;
  readonly bounceTint: Rgb;
  readonly cirrus: number;
  readonly airlessHapke: boolean;
}

export interface GroundRockRecord {
  readonly bedThickM: number;
  readonly bedStepM: number;
  readonly dip: readonly [number, number];
  readonly jointSpanM: number;
  readonly jointDepthM: number;
  readonly scarShare: number;
  readonly overhangMaxM: number;
  readonly slopeStart: number;
  readonly slopeFull: number;
  readonly columnSpanM: number;
  readonly slotCut: number;
  readonly weatheredRgb: Rgb;
  readonly freshRgb: Rgb;
  readonly stainRgb: Rgb;
  readonly secondaryRgb: Rgb;
  readonly roughRock: number;
  readonly roughFresh: number;
  readonly rustShare: number;
  readonly lichenShare: number;
}

export interface GroundCoverRecord {
  readonly soilRgb: Rgb;
  readonly soilRough: number;
  readonly screeRgb: Rgb;
  readonly screeSlopeStart: number;
  readonly sandRgb: Rgb;
  readonly rippleAmpM: number;
  readonly rippleWaveM: number;
  readonly slipSlope: number;
  readonly duneShare: number;
  readonly sandRough: number;
  readonly snowRgb: Rgb;
  readonly snowCover: number;
  readonly snowlineM: number;
  readonly snowHollowBias: number;
  readonly sunCupM: number;
  readonly snowRough: number;
  readonly iceShare: number;
  readonly iceRgb: Rgb;
  readonly iceRough: number;
  readonly turfRgb: Rgb;
  readonly turfGreenRgb: Rgb;
  readonly turfCover: number;
  readonly tussockHeightM: number;
  readonly lavaCover: number;
  readonly lavaTempK: number;
  readonly crackSpanM: number;
  readonly ropeAmpM: number;
  readonly waterLevelM: number;
  readonly wetBandM: number;
  readonly flowSpeedMS: number;
  readonly waterRgb: Rgb;
  readonly waterRough: number;
}

export interface GroundStoneRecord {
  readonly density: number;
  readonly midSizeM: number;
  readonly roundness: number;
  readonly bankStrength: number;
  readonly colorA: Rgb;
  readonly colorB: Rgb;
  readonly sinkMean: number;
  readonly ochreShare: number;
}

export interface GroundWallRecord {
  readonly startM: readonly [number, number];
  readonly endM: readonly [number, number];
  readonly baseM: number;
  readonly heightM: number;
  readonly dip: number;
  readonly apron: number;
  readonly snowBias: number;
  readonly spurAmpM: number;
  readonly slopeLean: number;
  readonly seed: number;
}

export interface GroundWorldRecord {
  readonly seed: number;
  readonly radiusM: number;
  readonly gravityMS2: number;
  readonly globalLowM: number;
  readonly globalHighM: number;
  readonly maxSteep: number;
  readonly windDir: Vec3;
  readonly windSpeedMS: number;
  readonly gullyAmpM: number;
  readonly clodAmpM: number;
  readonly hapkeSurge: number;
  readonly hapkeWidth: number;
  readonly light: GroundLightRecord;
  readonly rock: GroundRockRecord;
  readonly cover: GroundCoverRecord;
  readonly stones: GroundStoneRecord;
  readonly walls?: readonly GroundWallRecord[];
}

export interface GroundTraceOptions {
  readonly useConeStart: boolean;
  readonly useSubBlocks: boolean;
  readonly debugView: GroundDebugView;
  readonly pageCount: number;
  readonly blockSide: number;
  readonly domainOriginM?: readonly [number, number];
  readonly domainSpanM?: number;
}

const MAX_WALLS = 8;
export const GROUND_UNIFORM_VEC4S = 36 + MAX_WALLS * 4;
export const GROUND_UNIFORM_FLOATS = GROUND_UNIFORM_VEC4S * 4;
export const GROUND_UNIFORM_BYTES = GROUND_UNIFORM_FLOATS * 4;

function sampleCurve(um: readonly number[], values: readonly number[], targetUm: number): number {
  if (targetUm <= um[0]!) return values[0]!;
  const last = um.length - 1;
  if (targetUm >= um[last]!) return values[last]!;
  for (let i = 1; i <= last; i++) {
    if (targetUm <= um[i]!) {
      const span = um[i]! - um[i - 1]!;
      const frac = span > 0 ? (targetUm - um[i - 1]!) / span : 0;
      return values[i - 1]! + frac * (values[i]! - values[i - 1]!);
    }
  }
  return values[last]!;
}

export function substanceRgb(id: string, fallback: Rgb = [0.25, 0.23, 0.20]): Rgb {
  const found = SUBSTANCES.find(item => item.id === id);
  if (!found) return fallback;
  return [
    sampleCurve(found.um, found.sent, PAINT_UM[0]),
    sampleCurve(found.um, found.sent, PAINT_UM[1]),
    sampleCurve(found.um, found.sent, PAINT_UM[2]),
  ];
}

export function packGroundUniform(
  world: GroundWorldRecord,
  camera: GroundCamera,
  options: GroundTraceOptions,
): Uint32Array<ArrayBuffer> {
  const words = new Uint32Array(GROUND_UNIFORM_FLOATS);
  const floats = new Float32Array(words.buffer);
  const put4 = (slot: number, x: number, y: number, z: number, w: number) => {
    const o = slot * 4;
    floats[o] = x; floats[o + 1] = y; floats[o + 2] = z; floats[o + 3] = w;
  };
  const putU4 = (slot: number, x: number, y: number, z: number, w: number) => {
    const o = slot * 4;
    words[o] = x >>> 0; words[o + 1] = y >>> 0; words[o + 2] = z >>> 0; words[o + 3] = w >>> 0;
  };

  const { light, rock, cover, stones } = world;
  const debugIndex = Math.max(0, GROUND_DEBUG_MODES.indexOf(options.debugView));
  const modeFlags =
    (options.useConeStart ? 1 : 0) |
    (options.useSubBlocks ? 2 : 0) |
    (light.airlessHapke ? 4 : 0) |
    ((debugIndex & 15) << 4);

  put4(0, camera.eyeM[0], camera.eyeM[1], camera.eyeM[2], world.radiusM);
  put4(1, camera.right[0], camera.right[1], camera.right[2], camera.focalPx);
  put4(2, camera.down[0], camera.down[1], camera.down[2], camera.widthPx);
  put4(3, camera.forward[0], camera.forward[1], camera.forward[2], camera.heightPx);
  put4(4, 0, 0, 0, camera.nearM ?? 0.05);

  put4(5, light.sunDir[0], light.sunDir[1], light.sunDir[2], light.sunRadiusRad);
  put4(6, light.sunFlux[0], light.sunFlux[1], light.sunFlux[2], light.exposure);
  put4(7, light.skyZenith[0], light.skyZenith[1], light.skyZenith[2], light.airScaleM);
  put4(8, light.skyHorizon[0], light.skyHorizon[1], light.skyHorizon[2], light.hazeExtPerM);
  put4(9, light.rayleighPerM[0], light.rayleighPerM[1], light.rayleighPerM[2], light.mieG);
  put4(10, light.miePerM[0], light.miePerM[1], light.miePerM[2], light.hazeScaleM);
  put4(11, light.bounceTint[0], light.bounceTint[1], light.bounceTint[2], light.cirrus);

  putU4(12, options.pageCount, options.blockSide, modeFlags, world.seed);
  put4(13, world.globalLowM, world.globalHighM, world.maxSteep, world.gravityMS2);
  put4(14, world.windDir[0], world.windDir[1], world.windDir[2], world.windSpeedMS);
  put4(15, cover.waterLevelM, cover.wetBandM, cover.flowSpeedMS, cover.snowlineM);

  put4(16, rock.bedThickM, rock.bedStepM, rock.dip[0], rock.dip[1]);
  put4(17, rock.jointSpanM, rock.jointDepthM, rock.scarShare, rock.overhangMaxM);
  put4(18, rock.slopeStart, rock.slopeFull, rock.columnSpanM, rock.slotCut);
  put4(19, rock.weatheredRgb[0], rock.weatheredRgb[1], rock.weatheredRgb[2], rock.roughRock);
  put4(20, rock.freshRgb[0], rock.freshRgb[1], rock.freshRgb[2], rock.roughFresh);
  put4(21, rock.stainRgb[0], rock.stainRgb[1], rock.stainRgb[2], rock.rustShare);
  put4(22, rock.secondaryRgb[0], rock.secondaryRgb[1], rock.secondaryRgb[2], rock.lichenShare);

  put4(23, cover.soilRgb[0], cover.soilRgb[1], cover.soilRgb[2], cover.soilRough);
  put4(24, cover.screeRgb[0], cover.screeRgb[1], cover.screeRgb[2], cover.screeSlopeStart);
  put4(25, cover.sandRgb[0], cover.sandRgb[1], cover.sandRgb[2], cover.rippleAmpM);
  put4(26, cover.rippleWaveM, cover.slipSlope, cover.duneShare, cover.sandRough);
  put4(27, cover.snowRgb[0], cover.snowRgb[1], cover.snowRgb[2], cover.snowCover);
  put4(28, cover.snowHollowBias, cover.sunCupM, cover.snowRough, cover.iceShare);
  put4(29, cover.iceRgb[0], cover.iceRgb[1], cover.iceRgb[2], cover.iceRough);
  put4(30, cover.turfRgb[0], cover.turfRgb[1], cover.turfRgb[2], cover.turfCover);
  put4(31, cover.turfGreenRgb[0], cover.turfGreenRgb[1], cover.turfGreenRgb[2], cover.tussockHeightM);
  put4(32, cover.lavaCover, cover.lavaTempK, cover.crackSpanM, cover.ropeAmpM);
  put4(33, cover.waterRgb[0], cover.waterRgb[1], cover.waterRgb[2], cover.waterRough);

  put4(34, stones.density, stones.midSizeM, stones.roundness, stones.bankStrength);
  const walls = world.walls ?? [];
  const wallCount = Math.min(walls.length, MAX_WALLS);
  const origin = options.domainOriginM ?? [0, 0];
  put4(35, origin[0], origin[1], options.domainSpanM ?? 0, wallCount);

  for (let i = 0; i < MAX_WALLS; i++) {
    const slot = 36 + i * 4;
    if (i < wallCount) {
      const wall = walls[i]!;
      put4(slot, wall.startM[0], wall.startM[1], wall.endM[0], wall.endM[1]);
      put4(slot + 1, wall.baseM, wall.heightM, wall.dip, wall.apron);
      put4(slot + 2, wall.snowBias, wall.spurAmpM, wall.slopeLean, wall.seed);
      put4(slot + 3, stones.colorA[0], stones.colorA[1], stones.colorA[2], stones.sinkMean);
    } else if (i === MAX_WALLS - 1) {
      put4(slot, stones.colorA[0], stones.colorA[1], stones.colorA[2], stones.sinkMean);
      put4(slot + 1, stones.colorB[0], stones.colorB[1], stones.colorB[2], stones.ochreShare);
      put4(slot + 2, world.gullyAmpM, world.clodAmpM, world.hapkeSurge, world.hapkeWidth);
      put4(slot + 3, 0, 0, 0, 0);
    }
  }
  const tailSlot = 36 + (MAX_WALLS - 1) * 4;
  if (wallCount === MAX_WALLS) {
    put4(tailSlot + 3, stones.colorA[0], stones.colorA[1], stones.colorA[2], stones.sinkMean);
  }
  return words;
}
