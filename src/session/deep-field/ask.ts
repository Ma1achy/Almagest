import { askDeepField } from '../../engine/render/deep-field';
import { failed, succeeded, type Result } from '../../core/result';
import type { Moment } from '../../universe/time/clock';
import type { StarSystem } from '../../universe/systems/record';
import type { VerbFault } from '../plug/contract';

export function answerDeepField(args: readonly string[], system: StarSystem | undefined, now: Moment): Result<unknown, VerbFault> {
  const answer = askDeepField(args, {}, { system, nowMoment: now });
  if (answer.ok) return succeeded(answer.value);
  const fault = answer.error;
  switch (fault.kind) {
    case 'unknown-action': return failed({ kind: 'usage', say: `Choose one of ${fault.allowed.join(', ')}` });
    case 'unknown-target': return failed({ kind: 'usage', say: `No body ${fault.target} here. Use go star, or deep presets` });
    case 'bad-number': return failed({ kind: 'usage', say: `${fault.name} is a number, not ${fault.text}` });
    case 'inside-error':
    case 'field-error': return failed({ kind: 'usage', say: fault.say });
  }
}
