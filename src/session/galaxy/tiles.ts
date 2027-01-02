import { attemptAsync } from '../../core/result';
import { noteFault } from '../../core/workers/spawn';
import type { WorkShelf } from '../../engine/run/memory/shelf';
import type { Pool } from '../../universe/web/pool';

const tileKey = (buildKey: string, seed: number, i: number, size: number) =>
  `${buildKey}|universe|${seed}|${i} of ${size}`;

export async function restorePoolTiles(
  pool: Pool, shelf: WorkShelf, buildKey: string, seed: number, stopped: () => boolean,
): Promise<void> {
  await Promise.all(Array.from({ length: pool.size }, async (_, i) => {
    const saved = await shelf.take(tileKey(buildKey, seed, i, pool.size)) as { tiles: Uint8Array<ArrayBuffer> } | undefined;
    if (!saved || stopped()) return;
    const reply = await attemptAsync(() => pool.to(i).load(saved.tiles.buffer), cause => ({ kind: 'worker', cause }));
    if (!reply.ok) noteFault('Could not restore saved galaxies', String(reply.error.cause));
    else if (!reply.value.ok) noteFault(reply.value.error.message);
  }));
}

export async function savePoolTiles(
  pool: Pool, shelf: WorkShelf, buildKey: string, seed: number, stopped: () => boolean,
): Promise<void> {
  for (let i = 0; i < pool.size && !stopped(); i++) {
    shelf.give(tileKey(buildKey, seed, i, pool.size), { tiles: new Uint8Array(await pool.to(i).save()) });
  }
}
