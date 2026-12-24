export const STAGE_MINUTES: Record<string, number>;
export function minutesFor(stage: string, asked?: number): number;
export function outerLimit(minutes: number, on: { close: () => unknown; exit?: (code: number) => void; say?: (s: string) => void; code?: number; graceMs?: number }): () => void;
