import { attempt, failed } from '../../../core/result';
import { packedAir, solveAirSteps, type AirPackInput } from '../../../engine/render/light/sky/solve';
import { atOnce } from '../../../makers/cosmos/galaxy/slices';
import type { Answer } from '../../../universe/address/faces';
import type { AirView } from '../../../universe/systems/air/gives';
import { weatherCore, type Core } from './core';

export function packAirWithCore(core: Core, input: AirPackInput): Answer<Float32Array> {
  const solved = atOnce(solveAirSteps(core, input));
  return solved.ok ? packedAir(core, solved.value.index) : solved;
}

export async function packAirTables(input: AirPackInput): Promise<Answer<Float32Array>> {
  const ready = await weatherCore.soon();
  if (!ready.ok) return failed({ kind: 'not-loaded', face: 'air', why: ready.error.message });
  const instance = attempt(() => weatherCore.own(), why => ({ kind: 'not-loaded' as const, face: 'air', why: String(why) }));
  if (!instance.ok) return instance;
  return packAirWithCore(instance.value, input);
}

export async function packAirView(view: AirView, options?: { readonly radiusUm?: number; readonly refractiveIndex?: number }): Promise<Answer<Float32Array>> {
  if (!options && view.pack) return view.pack();
  const { opticalProfile } = view.volume;
  if (!opticalProfile) return failed({ kind: 'part-not-in-yet', what: 'optical profile of the air' });
  return packAirTables({
    opticalProfile,
    lamps: view.lamps,
    nightWm2SrUm: view.emission.nightWm2SrUm,
    radiusUm: options?.radiusUm,
    refractiveIndex: options?.refractiveIndex,
  });
}
