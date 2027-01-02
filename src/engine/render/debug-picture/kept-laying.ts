import type { HitsLack } from '../frame/hosts';

// source: OURS, before a standing eye a laying that has lost a part or pieces of it stands aside for the last better one so long, and then what is ready comes in without them
const PIECES_MS = 5000;

export interface ShownLaying { readonly view: string; readonly short: readonly HitsLack[] }

export const lostSince = (short: readonly HitsLack[], lack: readonly HitsLack[]): readonly HitsLack[] =>
  lack.filter(({ part, whole }) => !short.some(before => before.part === part && (before.whole || !whole)));

export function keepsShown(shown: ShownLaying, view: string, lack: readonly HitsLack[], keptMs: number): boolean {
  const lost = shown.view === view ? lostSince(shown.short, lack) : [];
  // source: OURS, ground that is shown never goes before another can be drawn, and no part goes while its programs are made; matter of the light comes in meanwhile by its own door
  return lost.some(({ part, whole, coming }) => whole && (coming || part === 'surface')) || lost.length > 0 && keptMs < PIECES_MS;
}
