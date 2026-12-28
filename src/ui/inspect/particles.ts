import type { Result } from '../../core/result';
import { inspectBench, levelsOnBench, particleDesignNames, type ParticleBench } from '../../engine/simulate/particles/inspect';
import { describeParticleFault, type ParticleFault } from '../../makers/shared/particles/faults';
import type { Moment } from '../../universe/time/clock';
import { usage } from '../verbs.mjs';

const told = (answer: Result<ParticleBench, ParticleFault>) =>
  answer.ok ? answer.value : { fault: answer.error, text: describeParticleFault(answer.error) };

export function particlesOf([action, designId, number]: readonly string[], moment: Moment) {
  if (!action) return { designs: particleDesignNames() };
  if (!designId || !particleDesignNames().includes(designId)) usage('Use one of ' + particleDesignNames().join(', '));
  if (action === 'levels') return told(levelsOnBench(designId, moment, Number(number ?? 25)));
  return told(inspectBench(designId, moment, number === undefined ? undefined : BigInt(number)));
}
