import type { EnvironmentSpec, CompiledBody, WingChainRecord } from '../../../makers/shared/motion/record';
import { type WindField, makeWindField } from '../../../makers/shared/motion/wind';
import type { WaySample } from '../../../makers/shared/motion/way';
import { type Moment, phase, rate } from '../../../universe/time/clock';
import { wingBeatHz } from '../../../makers/shared/motion/law.twin';

const windsOf = new WeakMap<EnvironmentSpec, WeakMap<CompiledBody, WindField>>();

export function windOver(env: EnvironmentSpec, body: CompiledBody): WindField {
  let bodies = windsOf.get(env);
  if (!bodies) windsOf.set(env, bodies = new WeakMap());
  let wind = bodies.get(body);
  if (!wind) {
    bodies.set(body, wind = makeWindField({
      speedMps: env.windSpeedMps ?? 0,
      yawRad: env.windYawRad,
      roughness: env.windRoughness,
      canopyHeightM: env.canopyHeightM ?? Math.max(1, body.heightM),
      seed: env.seed ?? 1,
    }));
  }
  return wind;
}

export const IDLE_BEAT_S = 2.5;

export function sharedPhase(body: CompiledBody, env: EnvironmentSpec, gravityMps2: number, wind: WindField, way: WaySample, t: Moment): number {
  const { chains } = body.record;
  if (body.legs.length || chains.some(c => c.role === 'swim')) return way.stride.phase;
  const wing = chains.find(c => c.role === 'wing');
  if (wing) return phase(t, wingRate(body, env, gravityMps2, wing));
  const windWave = wind.waves[0];
  return windWave ? phase(t, windWave.turnRate) : 0;
}

export const wingRate = (body: CompiledBody, env: EnvironmentSpec, gravityMps2: number, wing: WingChainRecord) =>
  rate(1 / Math.max(0.2, wingBeatHz(body.totalMassKg, gravityMps2, wing.spanM, wing.areaM2, env.airDensityKgM3 ?? 1.225)));
