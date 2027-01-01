import type { VerbAsk } from '../plug/contract';

export interface AgentVisit {
  state(): object;
  status(): object;
  page(): object;
  history(): { lines: number; text: string };
  copyHistory(): Promise<{ copied: number }>;
  clearHistory(): { cleared: number };
  read(path?: string): unknown;
  check(condition: string): unknown;
  set(path: string, value: string): Promise<unknown>;
}

export interface AgentRequest extends VerbAsk {
  readonly agent?: AgentVisit;
}
