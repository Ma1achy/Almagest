import { failed, type Result } from '../../core/result';
import type { ThingHere } from '../../engine/run/things/gives';
import type { VerbAsk, VerbFault } from '../plug/contract';

export async function nearbyVerb({ args, take, moment }: VerbAsk): Promise<Result<readonly ThingHere[], VerbFault>> {
  const [address, ...words] = args;
  const [x, y, z, radiusM, cellM, most] = words.map(Number);
  if (!address || words.length !== 6 || words.some(word => !word.trim() || !Number.isFinite(Number(word))))
    return failed({ kind: 'usage', say: 'Give an address, three direction components, a radius, metres per pixel, and a count.' });
  const things = await take('things');
  if (!things.ok) return things;
  const opened = await things.value.of({ address, moment });
  if (!opened.ok) return opened;
  return opened.value.near({ direction: [x!, y!, z!], cellM: cellM! }, radiusM!, most!);
}
