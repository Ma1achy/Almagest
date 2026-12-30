import { add, scale, sub, type Vector3 } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import { HYDROGEN } from '../../../core/physics/light/emission/lines';
import { narrowLineShare, WATTS_PER_ERG_S } from '../../../core/physics/light/spectrum/bands';
import { nuOfUm } from '../../../core/physics/light/spectrum/domain';
import { failed, succeeded } from '../../../core/result';
import type { NebulaNear } from '../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer } from '../../../universe/address/faces';
import type { GalaxyColours, Observed } from '../volume/galaxies/part-colour';
import { GALAXY_HOOK } from '../volume/galaxies/part';
import type { GalaxyLight } from '../volume/scene/radiance';
import type { Channels } from './bands';
import type { LightScene, PackedFramePointBatch } from './contract';
import type { VolumeShelf } from './volume-shelf';

export interface Inventory {
  watts: Vector3;
  diffuseW: Vector3;
  regionsW: Vector3;
  pointsW: Vector3;
}

export interface PackedRegions {
  readonly batch: PackedFramePointBatch;
  readonly regionsW: Vector3;
}

export function galaxyHydrogenShare(channels: Channels): Vector3 {
  const share: Vector3 = [0, 0, 0];
  for (const { channel, weight, band } of channels.windows) {
    for (const [um, relative] of HYDROGEN) share[channel]! += weight * relative * narrowLineShare(band, nuOfUm(um), 0);
  }
  return share;
}

export function packGalaxyRegions(
  regions: readonly NebulaNear[],
  channels: Channels,
  unitPc: number,
  galaxyFrameIndex: number,
): PackedRegions {
  const lines = galaxyHydrogenShare(channels);
  // source: isotropic volume emissivity per steradian and Tolman surface brightness dimming.
  const perSr = 1 / (4 * Math.PI * (1 + channels.bands.z) ** 4);
  const unitM = unitPc * parsecM;
  const invUnitPc = 1 / unitPc;
  const count = regions.length;
  const data = new Float32Array(count * 12);
  const words = new Uint32Array(data.buffer);
  const frameWord = galaxyFrameIndex & 0x3fffffff;
  const flagsWord = 1 | 2;
  let totalErg = 0;
  for (let i = 0; i < count; i++) {
    const child = regions[i]!;
    const hAlpha = child.hAlphaErgPerS!;
    totalErg += hAlpha;
    const pScale = hAlpha * WATTS_PER_ERG_S;
    const o = i * 12;
    data[o] = child.atPc[0]! * invUnitPc;
    data[o + 1] = child.atPc[1]! * invUnitPc;
    data[o + 2] = child.atPc[2]! * invUnitPc;
    data[o + 3] = child.radiusPc * parsecM;
    data[o + 4] = lines[0]! * pScale;
    data[o + 5] = lines[1]! * pScale;
    data[o + 6] = lines[2]! * pScale;
    words[o + 7] = 0;
    data[o + 8] = unitM;
    words[o + 9] = frameWord;
    words[o + 10] = flagsWord;
    data[o + 11] = perSr;
  }
  const regionsW = scale(lines, totalErg * WATTS_PER_ERG_S);
  return {
    regionsW,
    batch: { count, data, hasOpaque: false, generalCandidates: count },
  };
}

const FALLBACK_RADIUS = 0.5;

export interface MarchFrom {
  readonly observed: Observed;
  readonly colours: GalaxyColours;
  readonly shelf: VolumeShelf;
  readonly dark?: boolean;
}

function giveMarch(scene: LightScene, field: GalaxyLight, resolvedW: Vector3, perSr: number, { observed, colours, shelf, dark }: MarchFrom): number {
  const { address, parts, watts } = field, whole = parts.reduce((sum, part) => sum + part.lum, 0);
  let given = 0;
  for (const part of parts) {
    const { frame, unitPc, radius } = part, unitM = unitPc * parsecM, matter = shelf.get(part.matter), tree = shelf.get(part.tree);
    if (!matter || !tree) continue;
    given++;
    const share = perSr * (whole > 0 ? part.lum / whole : 0) / unitM / unitM;
    scene.add({
      kind: 'custom-volume', address, emitterId: scene.emitterId(address), frame, unitM, hookId: GALAXY_HOOK,
      least: [-radius, -radius, -radius], edge: 2 * radius,
      params: [...scale(watts, share), dark ? 1 : 0], more: [...scale(resolvedW, share), 0],
      blocks: [matter, colours.of(part, observed), tree],
    });
  }
  return given;
}

export function galaxyScene(
  scene: LightScene,
  field: GalaxyLight,
  unitPc: number,
  galaxyFrameIndex: number,
  pointsW: Vector3,
  march: MarchFrom,
  packedRegions = packGalaxyRegions(field.regions, scene.channels, unitPc, galaxyFrameIndex),
): Answer<Inventory> {
  const { channels } = scene, { address, watts, regions } = field, { regionsW } = packedRegions;
  const diffuseW = sub(sub(watts, pointsW), regionsW);
  if (diffuseW.some(w => w < 0)) return failed({ kind: 'outside-law', law: 'light',
    says: 'Reconcile the point and line power with the parent spectrum at ' + address });
  // source: isotropic volume emissivity per steradian and Tolman surface brightness dimming.
  const perSr = 1 / (4 * Math.PI * (1 + channels.bands.z) ** 4);
  if (!giveMarch(scene, field, add(pointsW, regionsW), perSr, march) && diffuseW.some(w => w > 0)) {
    const unitM = unitPc * parsecM;
    scene.add({
      kind: 'frame-point', address, emitterId: scene.emitterId(address), frame: galaxyFrameIndex, position: [0, 0, 0],
      unitM, radiusM: FALLBACK_RADIUS * unitM, powerW: diffuseW, perSr, transparent: true, volumeWhenResolved: true,
    });
  }
  if (regions.length > 0) scene.addFramePointBatch(packedRegions.batch);
  return succeeded({ watts, diffuseW, regionsW, pointsW });
}
