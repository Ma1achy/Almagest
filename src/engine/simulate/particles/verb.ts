import type { Result } from '../../../core/result';
import { describeParticleFault, type ParticleFault } from '../../../makers/shared/particles/faults';
import { moment as atMoment, steps, type Moment } from '../../../universe/time/clock';
import { inspectBench, levelsOnBench, particleDesignNames, type ParticleBench } from './inspect';

const told = (answer: Result<ParticleBench, ParticleFault>) =>
  answer.ok ? answer.value : { fault: answer.error, text: describeParticleFault(answer.error) };

export function particlesAsked({ args: [action, designId, number], flags, moment }: {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly moment: Moment;
}): Result<unknown, { readonly kind: 'usage'; readonly say: string }> {
  const at = flags.at ? atMoment(steps(+flags.at)) : moment;
  if (!action) return { ok: true, value: { designs: particleDesignNames() } };
  if (!designId || !particleDesignNames().includes(designId)) return { ok: false, error: { kind: 'usage', say: 'Use one of ' + particleDesignNames().join(', ') } };
  return { ok: true, value: told(action === 'levels' ? levelsOnBench(designId, at, Number(number ?? 25)) : inspectBench(designId, at, number === undefined ? undefined : BigInt(number))) };
}
