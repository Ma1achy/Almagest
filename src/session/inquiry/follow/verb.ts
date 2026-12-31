import { succeeded } from '../../../core/result';
import type { VerbAsk, VerbCard } from '../../plug/contract';
import { factsVerb } from '../facts/verb';

const whole = (word: string | undefined) => word !== undefined && /^\d+$/.test(word);

export async function whyAsked(ask: VerbAsk): ReturnType<VerbCard['answer']> {
  const { args, visit } = ask, [first, second] = args, tools = visit?.tools;
  if (whole(first) && whole(second)) return tools ? tools.follow({ at: [Number(first), Number(second)] }) : { ok: false, error: { kind: 'usage', say: 'Open a visit first' } };
  if (!first || second !== undefined || !tools) return factsVerb(ask, true);
  const picture = await tools.follow({ name: first }), causes = await factsVerb(ask, true);
  if (!picture.ok) return causes;
  return succeeded({ ...causes.ok ? causes.value : { causes: causes.error }, picture: picture.value });
}
