import { SCENE_RD } from '../../core/physics/dynamics/units';
import { stellarBudget } from '../../makers/cosmos/galaxy/physics/galaxy-model';
import { galaxyScale } from '../../makers/cosmos/galaxy/scene/units';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { drawnSeed } from '../../universe/address';
import { KINDS, type Galaxy } from '../../universe/census/galaxy';
import type { GalaxyRecord, Place, Vec3 } from '../../universe/interface';
import { axesOf, ballShare, keyOf, plainLight, type Seen } from '../../universe/sky';
import { defaultCosmology } from '../../core/physics/cosmology';
import type { GalaxyChanges } from '../galaxy/changes';
import { galaxyScene } from '../galaxy/scene';
import type { SkyEpoch } from './epoch';
import type { Axes } from './motion';

export interface Stage {
  record?: GalaxyRecord;
  key: string;
  place: Place;
  axes: Axes;
  params: ProceduralGalaxyParams;
  seen: Seen;
  own: boolean;
}

export interface Change {
  sky: SkyEpoch;
  stage?: Stage;
  kept: Map<string, Stage>;
  failed?: boolean;
}

export function guestSeen(key: string, p: ProceduralGalaxyParams, r?: GalaxyRecord): Seen {
  const base = { key, row: -1, name: [0, 0] as [number, number], at: [0, 0, 0] as Vec3, fade: 1, satellite: false, z: 0 };
  if (r) {
    const g = r.galaxy as Galaxy, light = Float32Array.from(Object.values(g.seen)), old = g.byAge;
    const ball = old[28]! * g.bulge / Math.max(1e-9, g.light.r);
    const recent = (old[4]! + old[12]! + old[20]!) / Math.max(1e-9, g.light.r);
    return {
      ...base, name: [g.name.hi, g.name.lo], axis: r.axis, turn: r.turn, eta: r.eta, z: defaultCosmology().redshiftAtEtaMpc(r.eta),
      kind: Math.max(0, KINDS.indexOf(g.kind)), light, ball: ballShare(ball, recent),
      ballKpc: g.bulgeRadius, discKpc: 1.678 * g.discScale, flat: Math.min(1, 1.2 * g.thickness),
      round: g.spheroidAxis, dustPower: r.dustPower, dustK: r.dustTemperature, radio: r.radio, xray: r.xray,
    };
  }
  const b = stellarBudget(p), k = galaxyScale(p);
  return {
    ...base, axis: [0, 0, 1], turn: 0, kind: p.bulge > 0.7 ? 3 : p.bar > 0.3 ? 1 : 0,
    light: plainLight(p.intrinsicLum1e6LsunR * 1e6, b.recentLight), ball: ballShare(b.bulgeLight, b.recentLight),
    ballKpc: p.bulgeSize * k, discKpc: 1.678 * SCENE_RD * k, flat: 0.15, round: p.bulgeFlat,
    dustPower: 0, dustK: 20, radio: 0, xray: 0,
  };
}

export function stageOfRecord(r: GalaxyRecord, key: string, params: ProceduralGalaxyParams): Stage {
  return { record: r, key, place: r.place, axes: axesOf(r.axis, r.turn), params, own: false, seen: guestSeen(key, params, r) };
}

export function stageFromRecord(
  r: GalaxyRecord, seed: number, qualityTier: ProceduralGalaxyParams['qualityTier'], galaxy?: GalaxyChanges,
): Stage {
  const params = galaxyScene(r.galaxy as Galaxy, drawnSeed(seed, r.address), qualityTier, r.eta);
  galaxy?.remember(r.address, params);
  const changed = !!galaxy?.lay(params, r.address);
  const stage = stageOfRecord(r, keyOf(r.address), params);
  return changed ? { ...stage, own: true, seen: guestSeen(stage.key, params) } : stage;
}

export function replaceParams(params: ProceduralGalaxyParams, to: ProceduralGalaxyParams): void {
  for (const k of Object.keys(params) as (keyof ProceduralGalaxyParams)[]) delete params[k];
  Object.assign(params, structuredClone(to));
}

export function restageWith(stage: Stage, record: GalaxyRecord | undefined, hostParams: ProceduralGalaxyParams): Stage {
  return {
    ...stage,
    record,
    params: structuredClone(hostParams),
    seen: { ...guestSeen(stage.key, hostParams), at: stage.seen.at },
    own: true,
  };
}
