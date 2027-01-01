import type { Answer } from '../agent-tools/answer';
import type { VerbAsk } from '../plug/contract';

export interface Measurements {
  bench(ask: VerbAsk): Answer;
  gate(ask: VerbAsk): Answer;
  proof(ask: VerbAsk): Answer;
  record(ask: VerbAsk): Answer;
  stamp(): Answer;
  watch(ask: VerbAsk): Answer;
}

export interface MeasureRequest extends VerbAsk {
  measure?(): Promise<Measurements>;
}
