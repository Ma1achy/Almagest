import { placeKey, placeParts } from '../../universe/address/place-key';
import type { StarPlace } from '../../universe/address';
import { catalogueAddress } from '../galaxy/scene';
import { designNamed, designSystem } from '../worlds/design';

export function pictureAddress(raw: string, scenes: ReadonlyMap<string, { scene: { of?: StarPlace } }>, thing?: string): string | undefined {
  const parsed = placeParts(raw);
  if (parsed.ok && placeKey(parsed.value) === raw) {
    const { galaxy, star, ground } = parsed.value;
    const designed = star ? designSystem(placeKey({ galaxy, star })) : designNamed(galaxy);
    if (designed || catalogueAddress(galaxy).ok) return placeKey({ ...parsed.value, thing: ground ? thing ?? parsed.value.thing : undefined });
  }
  const split = raw.indexOf('/system-');
  if (split < 0) return catalogueAddress(raw).ok ? placeKey({ galaxy: raw }) : undefined;
  const galaxy = raw.slice(0, split);
  if (!catalogueAddress(galaxy).ok) return;
  const [system, body, ...tile] = raw.slice(split + 1).split('/');
  const star = scenes.get(system!)?.scene.of;
  if (!star) return;
  const [face, level, i, j] = tile.map(Number);
  const ground = tile.length === 4 && [face, level, i, j].every(Number.isSafeInteger)
    ? { face: face!, level: level!, i: i!, j: j! } : undefined;
  return placeKey({ galaxy, star, body, ground, thing: ground ? thing : undefined });
}
