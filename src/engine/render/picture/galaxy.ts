import { each } from '../../../core/math/geometry/components';
import { len, scale, sub, type Vector3 } from '../../../core/math/vec';
import { parsecCm, parsecM } from '../../../core/physics/constants';
import { SOLAR_OH } from '../../../core/physics/light/spectrum/abundances';
import { TAU_PER_H } from '../../../makers/cosmos/galaxy/physics/dust/gas/grid/map-parts';
import { HYDROGEN } from '../../../core/physics/light/emission/lines';
import { mean3 } from '../../../core/physics/light/emission/bands';
import { narrowLineShare, WATTS_PER_ERG_S } from '../../../core/physics/light/spectrum/bands';
import { nuOfUm } from '../../../core/physics/light/spectrum/domain';
import { dustOptics } from '../../../core/physics/light/spectrum/opacity';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { failed, succeeded } from '../../../core/result';
import { KAPPA_D } from '../../../makers/cosmos/galaxy/physics/gas/light/metallicity';
import type { Answer } from '../../../universe/address/faces';
import type { GalaxyLight } from '../volume/scene/radiance';
import type { GasPower } from '../volume/nebulae/contract';
import { gasColours } from '../volume/nebulae/colours';
import { NebulaMaps } from '../volume/nebulae/maps';
import { sheetPhase } from '../volume/nebulae/sheet-job';
import type { Channels } from './bands';
import { LightScene } from './contract';
import { addSceneToPicture } from './reference';
import type { Sight } from './projection';
import type { Picture } from './target';

export interface Inventory {
  watts: Vector3;
  diffuseW: Vector3;
  regionsW: Vector3;
  gasW: Vector3;
  pointsW: Vector3;
  dustMsun: number;
}

function hydrogen(channels: Channels): Vector3 {
  const share: Vector3 = [0, 0, 0];
  for (const { channel, weight, band } of channels.windows) {
    for (const [um, relative] of HYDROGEN) share[channel]! += weight * relative * narrowLineShare(band, nuOfUm(um), 0);
  }
  return share;
}

// source: makers/cosmos/galaxy/physics/dust/gas/grid/map-parts.ts, depth at V of one hydrogen atom a square centimetre
const DEPTH_PER_H = TAU_PER_H / parsecCm;
const powerSr = ([high, hydrogen, low, last, hot, wind]: GasPower, perSr: number): GasPower =>
  [scale(high, perSr), scale(hydrogen, perSr), scale(low, perSr), scale(last, perSr), scale(hot, perSr), scale(wind, perSr)];

export function galaxyScene(
  scene: LightScene,
  field: GalaxyLight,
  axes: Sight,
  unitPc: number,
  frame: (index: number) => Sight,
  pointsW: Vector3,
): Answer<Inventory> {
  const { channels } = scene;
  const { address, watts, cells, regions } = field;
  const lines = hydrogen(channels);
  const regionsW = scale(lines, regions.reduce((sum, child) => sum + (child.hAlphaErgPerS ?? 0), 0) * WATTS_PER_ERG_S);
  const diffuseW = sub(sub(watts, pointsW), regionsW);
  if (diffuseW.some(w => w < 0)) return failed({ kind: 'outside-law', law: 'light',
    says: 'Reconcile the point and line power with the parent spectrum at ' + address });
  const lightLsun = cells.reduce((sum, cell) => sum + cell.lightLsun, 0);
  const attenuation = mean3(channels.bands, um => dustOptics(nuOfUm(um)).k);
  const albedo = mean3(channels.bands, um => dustOptics(nuOfUm(um)).albedo);
  const asymmetry = mean3(channels.bands, um => dustOptics(nuOfUm(um)).g);
  const asymmetryG = (asymmetry[0]! + asymmetry[1]! + asymmetry[2]!) / 3;
  // source: isotropic volume emissivity per steradian and Tolman surface brightness dimming.
  const perSr = 1 / (4 * Math.PI * (1 + channels.bands.z) ** 4);
  const galaxyEmitter = scene.emitterId(address);
  let dustMsun = 0;
  for (const cell of cells) {
    const part = frame(cell.frame), least = sub(cell.least, part.eye);
    const most: Vector3 = each(k => cell.least[k]! + cell.edge - part.eye[k]!);
    const widthM = cell.widthPc * parsecM, unitM = widthM / cell.edge;
    const mass = cell.largeDustMsun + cell.smallDustMsun + cell.verySmallDustMsun;
    dustMsun += mass;
    const extinctionPerM = scale(attenuation, KAPPA_D * mass / cell.widthPc ** 2 / widthM);
    const scatteringPerM = each(c => extinctionPerM[c]! * albedo[c]!);
    const share = lightLsun ? cell.lightLsun / lightLsun : 0;
    const emissionWm3Sr = scale(diffuseW, perSr * share / widthM ** 3);
    scene.add({
      kind: 'volume',
      address,
      emitterId: galaxyEmitter,
      shape: { type: 'box', frame: cell.frame, least, most, edge: cell.edge, unitM },
      emissionWm3Sr,
      extinctionPerM,
      scatteringWm3Sr: [0, 0, 0],
      scatteringPerM,
      asymmetryG,
    });
  }
  const eyePc = scale(axes.eye, unitPc);
  if (!lightLsun && diffuseW.some(w => w > 0)) {
    const centreM = axes.camera(scale(eyePc, -parsecM)), distanceM = len(centreM);
    if (!distanceM) return failed({ kind: 'part-not-in-yet', what: 'galaxy volume at ' + address });
    scene.add({
      kind: 'point',
      address,
      emitterId: galaxyEmitter,
      centreM,
      radiusM: 0,
      irradianceWm2: each(i => irradianceWm2(diffuseW[i]!, distanceM)),
    });
  }
  const colours = gasColours(channels), gasW: Vector3 = [0, 0, 0];
  for (const child of regions) {
    const shape = field.shapes?.of(child), groups = colours.groups(child, shape?.helium);
    const power = each(c => groups.reduce((sum, group) => sum + group[c]!, 0));
    for (let c = 0; c < 3; c++) gasW[c]! += power[c]!;
    const centrePc = sub(child.atPc, eyePc), distancePc = len(centrePc);
    const { radiusPc } = child, emitterId = scene.emitterId(child.address);
    const centreM = axes.camera(scale(centrePc, parsecM));
    if (radiusPc * scene.view.focalPx < distancePc / 2 && radiusPc < distancePc) {
      scene.add({
        kind: 'point',
        address: child.address,
        emitterId,
        centreM,
        transparent: true,
        radiusM: radiusPc * parsecM,
        irradianceWm2: each(i => irradianceWm2(power[i]!, distancePc * parsecM)),
      });
      continue;
    }
    scene.add({
      kind: 'nebula',
      address: child.address,
      emitterId,
      frame: field.frame ?? 0,
      centreM,
      radiusM: radiusPc * parsecM,
      phase: child.shell ? sheetPhase(child.shell.key) : NebulaMaps.phase(child.seed),
      groupsWSr: powerSr(groups, perSr),
      map: shape?.map,
      sheet: shape?.sheet,
      stir: shape?.stir,
      grains: { depthPerColumn: scale(attenuation, DEPTH_PER_H * 10 ** ((child.oxygenOh12 ?? SOLAR_OH) - SOLAR_OH)), albedo, asymmetryG },
    });
  }
  return succeeded({ watts, diffuseW, regionsW, gasW, pointsW, dustMsun });
}

export function galaxy(picture: Picture, channels: Channels, field: GalaxyLight, axes: Sight, unitPc: number,
  frame: (index: number) => Sight, pointsW: Vector3): Answer<Inventory> {
  const scene = new LightScene(picture.view, channels.bands, channels);
  const inventory = galaxyScene(scene, field, axes, unitPc, frame, pointsW);
  if (!inventory.ok) return inventory;
  addSceneToPicture(picture, scene, frame);
  return inventory;
}
