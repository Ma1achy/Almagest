import type { Tap } from './tap';

export async function framePair(tap: Tap, draw: () => Promise<void>) {
  const book = tap.inventory!;
  await tap.finish();
  try {
    for (let i = 0; i < 2; i++) {
      book.begin();
      tap.begin(i);
      await draw();
      tap.end();
    }
    const frames = await tap.finish();
    return book.report(frames.at(-1)!);
  } finally { book.active = false; }
}
