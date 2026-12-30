import { dot, len, sub, type Vector3 } from '../../../core/math/vec';
import { boltzmannJK, lightSpeedUmS, parsecM, planckJs, protonKg, solarLuminosityW, solarMassKg } from '../../../core/physics/constants';
import { defaultCosmology } from '../../../core/physics/cosmology';
import { bandWidthHz } from '../../../core/physics/light/spectrum/bands';
import { planckHz } from '../../../core/physics/light/planck';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { Cosmology } from '../../../universe/common';
import { keyOf } from '../../../universe/rows';
import type { Channels } from '../picture/bands';
import type { LightScene } from '../picture/contract';
import { mpcToMetres } from '../../simulate/web/entries';
import type { WebCell, WebTree } from './tree';
import type { WebSea } from './sea';

// source: Fukugita et al. (1995) PASP 107, 945 effective temperatures (K) across morphological kinds in universe/census/galaxy.ts KINDS order.
const KIND_TEMP_K = [5600, 5200, 4400, 4100, 7400, 8200, 7800, 6800, 5900] as const;
// source: universe/sky/index.ts r-band solar luminosity share and reference r-band wavelength (um).
const SUN_R_SHARE = 0.71;
const REF_R_UM = 0.6166;
const REF_R_HZ = lightSpeedUmS / REF_R_UM;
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

function toCameraM(pointMpc: Vector3, basis: WebCameraBasis): Vector3 {
  const rel = sub(pointMpc, basis.eyeMpc);
  return [
    dot(rel, basis.right) * MEGAPARSEC_M,
    dot(rel, basis.down) * MEGAPARSEC_M,
    -dot(rel, basis.back) * MEGAPARSEC_M,
  ];
}

function bandLuminosityW(channels: Channels, lightSun: number, tempK: number, redshift: number): Vector3 {
  const refPlan = Math.max(1e-30, planckHz(REF_R_HZ, tempK));
  const unitWPerHz = (lightSun * SUN_R_SHARE * solarLuminosityW) / REF_R_HZ;
  const watts: Vector3 = [0, 0, 0];
  const onePlusZ = 1 + Math.max(0, redshift);
  for (const { band, weight, channel } of channels.windows) {
    const restNu = 0.5 * (band.nuLoHz + band.nuHiHz) * onePlusZ;
    const shape = planckHz(restNu, tempK) / refPlan;
    watts[channel]! += weight * unitWPerHz * shape * bandWidthHz(band) / onePlusZ;
  }
  return watts;
}

function addPointLight(
  scene: LightScene,
  address: string,
  worldMpc: Vector3,
  radiusM: number,
  lightSun: number,
  tempK: number,
  basis: WebCameraBasis,
  law: ReturnType<typeof defaultCosmology>,
  maxDistanceMpc: number,
  totalIrradiance: Vector3,
): boolean {
  if (!(lightSun > 0)) return false;
  const centreM = toCameraM(worldMpc, basis);
  if (!(centreM[2] > 0)) return false;
  const distMpc = len(sub(worldMpc, basis.eyeMpc));
  if (!(distMpc > 1e-6) || distMpc > maxDistanceMpc) return false;
  const z = law.redshiftAtComovingMpc(distMpc);
  const lumDistM = distMpc * (1 + z) * MEGAPARSEC_M;
  const watts = bandLuminosityW(scene.channels, lightSun, tempK, z);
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
  const maxDistanceMpc = options.maxDistanceMpc ?? law.comovingMpc(20);
  const [ox, oy, oz] = tree.originCell;
  const totalIrradiance: Vector3 = [0, 0, 0];
  let pointCount = 0;
  let seaCount = 0;
  let gasVolumeCount = 0;
  let filamentVolumeCount = 0;
  let skippedOpenCount = 0;
  let totalLightSun = 0;

  const emitTreeGalaxy = (g: number, fallbackAddr: string) => {
    const addr = addressKeyFromRow(tree.addressOf(g), fallbackAddr);
    if (openGalaxies?.has(addr)) {
      skippedOpenCount++;
      return;
    }
    const lightSun = tree.lightSun[g]!;
    const tempK = KIND_TEMP_K[tree.form[g]!] ?? KIND_TEMP_K[0];
    const worldMpc: Vector3 = [ox + tree.xMpc[g]!, oy + tree.yMpc[g]!, oz + tree.zMpc[g]!];
    totalLightSun += lightSun;
    if (addPointLight(scene, addr, worldMpc, 0, lightSun, tempK, basis, law, maxDistanceMpc, totalIrradiance)) {
      pointCount++;
    }
  };

  tree.ensureBuilt();
  for (const cell of chosen) {
    const { node } = cell;
    if (tree.drawsEach(cell)) {
      const members = tree.galaxiesOf(cell);
      for (let i = 0; i < members.length; i++) emitTreeGalaxy(members[i]!, `${cell.address}/${members[i]!}`);
      continue;
    }

    const built = tree.marksFor(cell, 0);
    for (let i = 0; i < node.top.length; i++) emitTreeGalaxy(node.top[i]!, `${cell.address}/top/${node.top[i]!}`);

    for (const summary of built.summaries) {
      const worldMpc: Vector3 = [
        ox + summary.middleMpc[0],
        oy + summary.middleMpc[1],
        oz + summary.middleMpc[2],
      ];
      const addr = `${cell.address}/sub/${summary.subIdx}`;
      totalLightSun += summary.summedLightSun;
      if (addPointLight(
        scene,
        addr,
        worldMpc,
        mpcToMetres(summary.spreadMpc),
        summary.summedLightSun,
        KIND_TEMP_K[0],
        basis,
        law,
        maxDistanceMpc,
        totalIrradiance,
      )) {
        pointCount++;
      }
    }
  }

  if (sea) {
    for (const tile of sea.shown) {
      for (let octant = 0; octant < 8; octant++) {
        if ((tile.covered >> octant) & 1) continue;
        const samples = sea.standSamples(tile, octant);
        for (let i = 0; i < samples.length; i++) {
          const sample = samples[i]!;
          const tempK = KIND_TEMP_K[sample.form] ?? KIND_TEMP_K[0];
          const addr = `sea/${tile.name}/${octant}/${i}`;
          totalLightSun += sample.lightSun;
          if (addPointLight(
            scene,
            addr,
            sample.positionMpc,
            mpcToMetres(sample.spreadMpc),
            sample.lightSun,
            tempK,
            basis,
            law,
            maxDistanceMpc,
            totalIrradiance,
          )) {
            seaCount++;
          }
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
