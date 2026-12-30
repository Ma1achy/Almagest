import { BoundedMap } from '../../../core/memory/cache';
import { KEPT_SPANS } from '../../../engine/run/profile/span-log.dev';

export interface QuestionTime {
  readonly command: string;
  readonly asked: string;
  readonly maker: string | null;
  readonly address: string | null;
  readonly startMs: number;
  readonly elapsedMs: number;
  readonly synchronousStartMs: number | null;
  readonly synchronousMs: number | null;
  readonly requestBytes: number;
  readonly answerBytes: number;
  readonly state: 'answered' | 'failed';
}

export interface QuestionTrace {
  start(maker: string, address: string | null): void;
  end(): void;
  finish(wire: string, state: QuestionTime['state']): void;
}

const utf8 = new TextEncoder();
export class QuestionLog {
  private readonly held = new BoundedMap<number, QuestionTime>(KEPT_SPANS);
  private serial = 0;
  private finished = 0;
  active = true;

  constructor(readonly fromSpan: number, readonly fromFrame: number, private readonly nowMs: () => number) {}

  start(command: string, words: readonly string[]): QuestionTrace {
    const id = this.serial++, startMs = this.nowMs(), asked = words.join(' ');
    const requestBytes = utf8.encode(JSON.stringify(words)).byteLength;
    let maker: string | null = null, address: string | null = null;
    let synchronousStartMs: number | null = null, synchronousMs: number | null = null;
    return {
      start: (source, at) => { maker = source; address = at; synchronousStartMs = this.nowMs(); },
      end: () => { if (synchronousStartMs !== null) synchronousMs = this.nowMs() - synchronousStartMs; },
      finish: (wire, state) => {
        const endedMs = this.nowMs();
        if (synchronousStartMs !== null && synchronousMs === null) synchronousMs = endedMs - synchronousStartMs;
        this.finished++;
        this.held.set(id, { command, asked, maker, address, startMs, elapsedMs: endedMs - startMs, synchronousStartMs, synchronousMs,
          requestBytes, answerBytes: utf8.encode(wire).byteLength, state });
      },
    };
  }

  readings() {
    return { questions: [...this.held.values()], omitted: this.finished - this.held.size, pending: this.serial - this.finished };
  }
}

export const questionLogs = new WeakMap<object, QuestionLog>();
