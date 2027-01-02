import { dot, len, sub, type Vector3 } from '../../../core/math/vec';
import { boltzmannJK, parsecM, planckJs, protonKg, solarMassKg } from '../../../core/physics/constants';
import { defaultCosmology } from '../../../core/physics/cosmology';
import { bandWidthHz } from '../../../core/physics/light/spectrum/bands';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { Cosmology } from '../../../universe/cosmology';
import { keyOf } from '../../../universe/rows';
import type { Channels } from '../picture/bands';
import type { LightScene } from '../picture/contract';
import { mpcToMetres } from '../../simulate/web/entries';
import type { WebCell, WebTree } from './tree';
import type { WebSea } from './sea';
import { nearestWebMpc, webBandLuminosityW, webLimitMpc } from './spectrum';

const MEGAPARSEC_M = parsecM * 1e6;
// source: Rybicki & Lightman (1979) thermal bremsstrahlung emissivity prefactor (W m^-3 Hz^-1 K^1/2 m^6) for Z=1 hydrogen-helium ICM.
const BREMS_PREFACTOR_SI = 6.8e-51;
// source: CODATA 2018 Thomson scattering cross-section sigma_T (m^2) and mean cosmic hydrogen number density n_H0 (m^-3) at Omega_b h^2 = 0.0224.
const THOMSON_M2 = 6.6524587e-29;
const MEAN_BARYON_PER_M3 = 0.25;
// source: Arnaud et al. (2010) A&A 517, A92 radial concentration of ICM density inside R_200: dense core (0.35 R_200) and outer halo (1.0 R_200).
const CLUSTER_SHELLS = [
  { radiusShare: 0.35, densityBoost: 4.5, tempScale: 1.15, tag: 'core' },
  { radiusShare: 1.0, densityBoost: 0.78, tempScale: 0.85, tag: 'halo' },
] as const;

export interface WebCameraBasis {
  readonly eyeMpc: Vector3;
  readonly right: Vector3;
  readonly down: Vector3;
  readonly back: Vector3;
}

export interface WebGasHalo {
  readonly address: string;
  readonly centreMpc: Vector3;
  readonly r200Mpc: number;
  readonly massSolar: number;
  readonly temperatureMk: number;
}

export interface WebGasFilament {
  readonly address: string;
  readonly centreMpc: Vector3;
  readonly radiusMpc: number;
  readonly overdensity: number;
  readonly temperatureK: number;
  readonly redshift?: number;
}

export interface WebLightOptions {
  readonly tree: WebTree;
  readonly chosen: readonly WebCell[];
  readonly sea?: WebSea;
  readonly basis: WebCameraBasis;
  readonly cosmology?: Cosmology;
  readonly openGalaxies?: ReadonlySet<string>;
  readonly gasHalos?: readonly WebGasHalo[];
  readonly gasFilaments?: readonly WebGasFilament[];
  readonly maxDistanceMpc?: number;
}

export interface WebLightInventory {
  readonly pointCount: number;
  readonly seaCount: number;
  readonly gasVolumeCount: number;
  readonly filamentVolumeCount: number;
  readonly skippedOpenCount: number;
  readonly totalLightSun: number;
  readonly totalIrradianceWm2: Vector3;
}

function addressKeyFromRow(row: Int32Array | undefined, fallback: string): string {
  if (!row || row.length < 7) return fallback;
  const path: number[] = [];
  for (let i = 4; i < 7; i++) {
    if (row[i]! >= 0) path.push(row[i]!);
  }
  return keyOf({ level: row[0]!, cell: [row[1]!, row[2]!, row[3]!], path });
}

export interface WebSample {
  readonly address: string;
  readonly positionMpc: Vector3;
  readonly lightSun: number;
  readonly form: number;
  readonly spreadMpc: number;
}

export function* webSamples(tree: WebTree, chosen: readonly WebCell[]): Generator<WebSample> {
  tree.ensureBuilt();
  const [ox, oy, oz] = tree.originCell;
  for (const cell of chosen) {
    const direct = tree.drawsEach(cell);
    for (const member of direct ? tree.galaxiesOf(cell) : cell.node.top) {
      yield {
        address: addressKeyFromRow(tree.addressOf(member), cell.address + '/' + member),
        positionMpc: [ox + tree.xMpc[member]!, oy + tree.yMpc[member]!, oz + tree.zMpc[member]!],
        lightSun: tree.lightSun[member]!,
        form: tree.form[member]!,
        spreadMpc: 0,
      };
    }
    if (direct) continue;
    for (const { subIdx, middleMpc, spreadMpc, summedLightSun } of tree.lightIn(cell)) {
      yield { address: cell.address + '/sub/' + subIdx, positionMpc: [ox + middleMpc[0], oy + middleMpc[1], oz + middleMpc[2]],
        lightSun: summedLightSun, form: 0, spreadMpc };
    }
  }
}

function addSample(scene: LightScene, sample: WebSample, basis: WebCameraBasis, law: Cosmology, limitMpc: number, total: Vector3) {
  const { address, positionMpc, spreadMpc, form, lightSun } = sample;
  return addPointLight(scene, address, positionMpc, mpcToMetres(spreadMpc), lightSun, form, basis, law, limitMpc, total);
}

function toCameraM(pointMpc: Vector3, basis: WebCameraBasis): Vector3 {
  const rel = sub(pointMpc, basis.eyeMpc);
  return [
    dot(rel, basis.right) * MEGAPARSEC_M,
    dot(rel, basis.down) * MEGAPARSEC_M,
    -dot(rel, basis.back) * MEGAPARSEC_M,
  ];
}

function addPointLight(
  scene: LightScene,
  address: string,
  worldMpc: Vector3,
  radiusM: number,
  lightSun: number,
  form: number,
  basis: WebCameraBasis,
  law: ReturnType<typeof defaultCosmology>,
  maxDistanceMpc: number,
  totalIrradiance: Vector3,
): boolean {
  if (!(lightSun > 0)) return false;
  const centreM = toCameraM(worldMpc, basis);
  if (!(centreM[2] > 0)) return false;
  const distMpc = len(sub(worldMpc, basis.eyeMpc));
  if (!(distMpc > nearestWebMpc) || distMpc > maxDistanceMpc) return false;
  const z = law.redshiftAtComovingMpc(distMpc);
  const lumDistM = distMpc * (1 + z) * MEGAPARSEC_M;
  const watts = webBandLuminosityW(scene.channels, lightSun, form, z);
  const irr: Vector3 = [
    irradianceWm2(watts[0], lumDistM),
    irradianceWm2(watts[1], lumDistM),
    irradianceWm2(watts[2], lumDistM),
  ];
  if (irr[0] <= 0 && irr[1] <= 0 && irr[2] <= 0) return false;
  scene.add({
    kind: 'point',
    address,
    emitterId: scene.emitterId(address),
    centreM,
    radiusM,
    irradianceWm2: [irr[0], irr[1], irr[2]],
    transparent: true,
  });
  totalIrradiance[0] += irr[0];
  totalIrradiance[1] += irr[1];
  totalIrradiance[2] += irr[2];
  return true;
}

function thermalPlasmaEmissionWm3Sr(
  channels: Channels,
  nePerM3: number,
  tempK: number,
  redshift: number,
): Vector3 {
  const gaunt = 1.2;
  const onePlusZ = 1 + Math.max(0, redshift);
  const tolman = 1 / (4 * Math.PI * onePlusZ ** 4);
  const emission: Vector3 = [0, 0, 0];
  for (const { band, weight, channel } of channels.windows) {
    const restNu = 0.5 * (band.nuLoHz + band.nuHiHz) * onePlusZ;
    const x = (planckJs * restNu) / (boltzmannJK * tempK);
    if (x > 600) continue;
    const jNu = BREMS_PREFACTOR_SI * gaunt * nePerM3 * nePerM3 * Math.exp(-x) / Math.sqrt(tempK);
    emission[channel]! += weight * jNu * bandWidthHz(band) * tolman / onePlusZ;
  }
  return emission;
}

function addGasSphereVolume(
  scene: LightScene,
  address: string,
  centreM: Vector3,
  radiusM: number,
  nePerM3: number,
  tempK: number,
  redshift: number,
): boolean {
  const emission = thermalPlasmaEmissionWm3Sr(scene.channels, nePerM3, tempK, redshift);
  const sigmaT = nePerM3 * THOMSON_M2;
  if (emission[0] <= 0 && emission[1] <= 0 && emission[2] <= 0 && !(sigmaT > 0)) return false;
  scene.add({
    kind: 'volume',
    address,
    emitterId: scene.emitterId(address),
    shape: { type: 'sphere', centreM, radiusM },
    emissionWm3Sr: [emission[0], emission[1], emission[2]],
    extinctionPerM: [sigmaT, sigmaT, sigmaT],
    scatteringWm3Sr: [0, 0, 0],
    scatteringPerM: [sigmaT, sigmaT, sigmaT],
    asymmetryG: 0,
  });
  return true;
}

function addGasHaloVolume(
  scene: LightScene,
  halo: WebGasHalo,
  basis: WebCameraBasis,
  law: Cosmology,
): number {
  const centreM = toCameraM(halo.centreMpc, basis);
  const r200M = Math.max(1e19, halo.r200Mpc * MEGAPARSEC_M);
  if (centreM[2] + r200M <= 0) return 0;
  const distMpc = Math.max(1e-3, len(sub(halo.centreMpc, basis.eyeMpc)));
  const z = law.redshiftAtComovingMpc(distMpc);
  const baseTempK = Math.max(1e4, halo.temperatureMk * 1e6);
  const baryonMassKg = 0.12 * halo.massSolar * solarMassKg;
  const volumeM3 = (4 / 3) * Math.PI * r200M ** 3;
  const meanNePerM3 = (baryonMassKg / (1.17 * protonKg)) / Math.max(1, volumeM3);
  let added = 0;
  for (const shell of CLUSTER_SHELLS) {
    const radiusM = r200M * shell.radiusShare;
    if (centreM[2] + radiusM <= 0) continue;
    const nePerM3 = meanNePerM3 * shell.densityBoost;
    const tempK = baseTempK * shell.tempScale;
    if (addGasSphereVolume(scene, `web-gas/${halo.address}/${shell.tag}`, centreM, radiusM, nePerM3, tempK, z)) {
      added++;
    }
  }
  return added;
}

function addGasFilamentVolume(
  scene: LightScene,
  filament: WebGasFilament,
  basis: WebCameraBasis,
  law: Cosmology,
): boolean {
  const centreM = toCameraM(filament.centreMpc, basis);
  const radiusM = Math.max(1e19, filament.radiusMpc * MEGAPARSEC_M);
  if (centreM[2] + radiusM <= 0) return false;
  const distMpc = Math.max(1e-3, len(sub(filament.centreMpc, basis.eyeMpc)));
  const z = filament.redshift ?? law.redshiftAtComovingMpc(distMpc);
  const tempK = Math.max(8e3, filament.temperatureK);
  const nePerM3 = Math.max(1e-6, filament.overdensity) * MEAN_BARYON_PER_M3 * (1 + z) ** 3;
  return addGasSphereVolume(scene, `web-filament/${filament.address}`, centreM, radiusM, nePerM3, tempK, z);
}

export function addWebGasToLightScene(
  scene: LightScene,
  gasHalos: readonly WebGasHalo[],
  basis: WebCameraBasis,
  gasFilaments: readonly WebGasFilament[] = [],
  cosmology: Cosmology = defaultCosmology(),
): Answer<number> {
  let gasVolumeCount = 0;
  for (const halo of gasHalos) {
    gasVolumeCount += addGasHaloVolume(scene, halo, basis, cosmology);
  }
  for (const filament of gasFilaments) {
    if (addGasFilamentVolume(scene, filament, basis, cosmology)) gasVolumeCount++;
  }
  return succeeded(gasVolumeCount);
}

export function addWebToLightScene(scene: LightScene, options: WebLightOptions): Answer<WebLightInventory> {
  const { tree, chosen, sea, basis, openGalaxies, gasHalos, gasFilaments } = options;
  const law = options.cosmology ?? defaultCosmology();
  const maxDistanceMpc = options.maxDistanceMpc ?? webLimitMpc(law);
  const totalIrradiance: Vector3 = [0, 0, 0];
  let pointCount = 0;
  let seaCount = 0;
  let gasVolumeCount = 0;
  let filamentVolumeCount = 0;
  let skippedOpenCount = 0;
  let totalLightSun = 0;

  for (const sample of webSamples(tree, chosen)) {
    if (openGalaxies?.has(sample.address)) {
      skippedOpenCount++;
      continue;
    }
    totalLightSun += sample.lightSun;
    if (addSample(scene, sample, basis, law, maxDistanceMpc, totalIrradiance)) pointCount++;
  }

  if (sea) {
    for (const tile of sea.shown) {
      for (let octant = 0; octant < 8; octant++) {
        if ((tile.covered >> octant) & 1) continue;
        let index = 0;
        for (const sample of sea.standSamples(tile, octant)) {
          const addr = `sea/${tile.name}/${octant}/${index++}`;
          totalLightSun += sample.lightSun;
          if (addSample(scene, { ...sample, address: addr }, basis, law, maxDistanceMpc, totalIrradiance)) seaCount++;
        }
      }
    }
  }

  if (gasHalos) {
    for (const halo of gasHalos) {
      gasVolumeCount += addGasHaloVolume(scene, halo, basis, law);
    }
  }

  if (gasFilaments) {
    for (const filament of gasFilaments) {
      if (addGasFilamentVolume(scene, filament, basis, law)) {
        filamentVolumeCount++;
      }
    }
  }

  return succeeded({
    pointCount,
    seaCount,
    gasVolumeCount,
    filamentVolumeCount,
    skippedOpenCount,
    totalLightSun,
    totalIrradianceWm2: totalIrradiance,
  });
}
