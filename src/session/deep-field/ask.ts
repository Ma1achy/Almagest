import { askDeepField } from '../../engine/render/deep-field';
import { failed, succeeded, unhandled, type Result } from '../../core/result';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { environmentAsked } from './subject';

export async function answerDeepField({ args, take, address, moment }: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const action = args[0]?.toLowerCase();
  const visited = action === undefined || action === 'presets'
    ? succeeded(undefined)
    : await environmentAsked({ take, address, moment }, args[1], action === 'star' ? 'star' : 'body');
  if (!visited.ok) return visited;
  const answer = askDeepField(args, {}, { visited: visited.value, nowMoment: moment });
  if (answer.ok) return succeeded(answer.value);
  const fault = answer.error;
  switch (fault.kind) {
    case 'no-target': return failed({ kind: 'usage', say: 'Visit a world first, or name one of deep presets' });
    case 'unknown-action': return failed({ kind: 'usage', say: `Choose one of ${fault.allowed.join(', ')}` });
    case 'unknown-target': return failed({ kind: 'usage', say: `No body ${fault.target} here. Use go star, or deep presets` });
    case 'not-a-star': return failed({ kind: 'usage', say: `${fault.target} is no star. Use deep star without a name for the star of this world` });
    case 'bad-number': return failed({ kind: 'usage', say: `${fault.name} is a number, not ${fault.text}` });
    case 'inside-error':
    case 'field-error': return failed({ kind: 'usage', say: fault.say });
    default: return unhandled(fault);
  }
}
