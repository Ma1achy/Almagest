import type { HitsLack } from '../frame/hosts';

// source: OURS, before a standing eye a laying that has lost only pieces stands aside for the last better one so long
const PIECES_MS = 5000;

export interface ShownLaying { readonly view: string; readonly short: readonly HitsLack[] }

export const lostSince = (short: readonly HitsLack[], lack: readonly HitsLack[]): readonly HitsLack[] =>
  lack.filter(({ part, whole }) => !short.some(before => before.part === part && (before.whole || !whole)));

export function keepsShown(shown: ShownLaying, view: string, lack: readonly HitsLack[], keptMs: number): boolean {
  const lost = shown.view === view ? lostSince(shown.short, lack) : [];
  return lost.some(({ whole }) => whole) || lost.length > 0 && keptMs < PIECES_MS;
}
