import { failed, succeeded } from '../../../core/result';
import { evaluateCivilisationAt } from '../../../makers/built/settlements/people/evaluate';
import type { Answer, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { Common } from '../../../universe/common';
import { atPlace } from '../../run/fields/addressed';
import { answerWords } from './face-fault';
import { runSettlementsVerb, type SettlementsVerbAction } from './verb';

export interface BuiltVerbAsk {
  readonly address: string | null;
  readonly moment: Moment;
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly take: Take;
  readonly how: Common;
}

export async function settlementsAsked(ask: BuiltVerbAsk): Promise<Answer<unknown>> {
  const address = ask.flags.address ?? ask.address;
  if (!address) return failed({ kind: 'outside-law', law: 'settlements', says: 'Give a world address with --address.' });
  const [action = 'summary', input] = ask.args;
  if (action === 'native') {
    const native = await atPlace(ask.take, 'native-peoples', { address, moment: ask.moment });
    if (!native.ok) return native;
    const { stage, alive, elapsedYears, populationCount, reasons } = evaluateCivilisationAt(native.value, ask.moment);
    const { originMoment, milestones, fall } = native.value;
    return succeeded({ address, originMoment, lineage: native.value.lineage, stage, alive, elapsedYears, populationCount, reasons, milestones, fall });
  }
  const actions: readonly string[] = ['summary', 'sites', 'land', 'town', 'routes', 'why'];
  if (!actions.includes(action)) return failed({ kind: 'outside-law', law: 'settlements', says: 'Choose summary, sites, land, town, routes or why.' });
  const regional = action === 'sites' || action === 'routes' || action === 'land';
  const regionIndex = regional && input !== undefined ? Number(input) : undefined;
  if (regionIndex !== undefined && (!Number.isSafeInteger(regionIndex) || regionIndex < 0)) {
    return failed({ kind: 'outside-law', law: 'settlements', says: 'Give a nonnegative whole region number.' });
  }
  const found = await atPlace(ask.take, 'peoples', { address, moment: ask.moment });
  if (!found.ok) return found;
  const opened = await found.value.world?.(action === 'town' ? { town: input } : undefined);
  if (!opened) return failed({ kind: 'part-not-in-yet', what: 'dated settlement plans' });
  if (!opened.ok) return opened;
  const answer = runSettlementsVerb({ action: action as SettlementsVerbAction, address: regional ? undefined : input, regionIndex }, opened.value);
  return answer.ok ? succeeded(answer) : failed({ kind: 'nothing-there', address, what: answer.why.join('. ') });
}

export async function settlementsDoctor({ address, moment }: Pick<BuiltVerbAsk, 'address' | 'moment'>, take?: Take) {
  const of = 'settlements', next = 'settlements summary';
  if (!address || !take) return { of, state: 'late' as const, says: 'Choose a world for settlements.', next };
  const found = await atPlace(take, 'peoples', { address, moment });
  if (!found.ok) return { of, state: 'late' as const, says: answerWords(found.error), next };
  const plan = await found.value.world?.();
  if (!plan) return { of, state: 'late' as const, says: 'Dated settlement plans are not in yet.', next };
  return plan.ok ? { of, state: 'healthy' as const, says: 'Dated settlement plans are ready.', next }
    : { of, state: 'late' as const, says: answerWords(plan.error), next };
}
