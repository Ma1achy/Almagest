import { Table } from '../../../../core/memory/table';
import { GAS_TABLE } from '../../../../makers/cosmos/galaxy/physics/dust/gas/rows';

export const GALAXY_LIGHT_GROUPS = 8;
export const GALAXY_POPULATIONS = 8;
export const GALAXY_DUST_IR_ROWS = 64;
export const GALAXY_ESCAPE_HANDS = 64;
export const GALAXY_THREAD_LUT_N = 64;
export const GALAXY_THREAD_LUT_BANDS = 4;
export const GALAXY_SHADOW = { nx: 32, ny: 32, nz: 15 } as const;

export const GALAXY_STYLE_ACCEPTED = 1;
export const GALAXY_STYLE_LENS = 2;

export const GalaxyHead = new Table('GALAXY_HEAD', {
  place: ['radiusLimit', 'halfZ', 'dustOn', 'style:u32'],
  gasGeom: ['rMin', 'lnSpan', 'nR', 'nPhi'],
  gasMisc: ['liftedHeight', 'digHeight', 'dustRise', 'clouds:u32'],
  maps: ['gasMap:u32', 'gasAux:u32', 'starMap:u32', 'layerMap:u32'],
  mapSizes: ['gasMips:u32', 'starSize:u32', 'starMips:u32', 'layerSize:u32'],
  mapExtents: ['starHalf', 'layerHalf', 'calmBase', 'calmLoss'],
  parts: ['threads:u32', 'shadow:u32', 'clouds:u32', 'groups:u32'],
  shadowDims: ['nx:u32', 'ny:u32', 'nz:u32', 'halfXy'],
  shadowExt: ['halfZ', 'haloMass', 'haloRadius', 'haloPlaneZ'],
  haloDust: ['haloHeight', 'haloExtentZ', 'haloStrength', 'haloFreq'],
  bubble0: ['cx', 'cy', 'cz', 'radius'],
  bubble1: ['north', 'south', 'shell', 'on'],
  solar0: ['ampH2', 'ampCold', 'ampWarm', 'ampLifted'],
  solar1: ['planeZ', 'hH2', 'hCold', 'hWarm'],
  solar2: ['wallScale', 'blendRadius', 'winding', 'shearMaxR'],
  gamerScale: ['topPeriod', 'ratio', 'shear', 'vertical'],
  gamerShape: ['strengthOn', 'coreRadius', 'driveFull', 'driveSmall'],
  gamerPhase: ['phaseX', 'phaseY', 'phaseZ', 'flatMode'],
  gamerAmp: 4,
  gamerMeta: ['alpha', 'octaveRms', 'decay', 'filamentBands'],
  shearTurn: 4,
  stellarBar: ['cosBar', 'sinBar', 'barLen', 'barMinor'],
  stellarBulge: ['bulgeRe', 'bulgeFlat', 'sersicN', 'bpPseudobulge'],
  stellarDisc: ['height', 'warpStrength', 'warpAngleRad'],
  bulgeFit: ['bn', 'slope', 'norm', 'floorNorm'],
  haloGeom: ['haloRe', 'haloFlat', 'haloN'],
  haloFit: ['bn', 'slope', 'norm', 'floorNorm'],
  lensParams: ['lensRadius', 'lensShare'],
  groups: GALAXY_LIGHT_GROUPS,
  gasRows: 2 * GAS_TABLE,
} as const);

export const GalaxyColour = new Table('GALAXY_COLOUR', {
  extinction: ['r', 'g', 'b', 'most'],
  albedo: ['r', 'g', 'b', 'scattered'],
  phase: ['r', 'g', 'b', 'qPah'],
  warm: ['absBolOverV', 'fluxScale', 'on'],
  populations: GALAXY_POPULATIONS,
  hii: ['r', 'g', 'b'],
  dig: ['r', 'g', 'b'],
  groups: GALAXY_LIGHT_GROUPS,
  dustIr: GALAXY_DUST_IR_ROWS,
  escape: ['r', 'g', 'b', 'known'],
  measured: ['r', 'g', 'b'],
  escapeParts: 2 * GALAXY_ESCAPE_HANDS,
} as const);
