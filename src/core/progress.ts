export type Step = 'load' | 'make' | 'prepare';
export interface Progress {
  step: Step; done: number; of: number;
  megabytes?: [number, number];
  failed?: { file: string; retry: () => void };
}
