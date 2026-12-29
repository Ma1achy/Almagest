import { placeParts, WITHIN } from '../../../universe/address/place-key';
import type { Choice, FrameReading } from '../level/world';

export type ItemValue = 'surface-level' | 'level' | 'error' | 'size' | 'corners' | 'shown' | 'world';
export interface ItemTable { readonly count: number; readonly words: Uint32Array<ArrayBuffer>; readonly names: readonly string[] }
export type ShownSince = ReadonlyMap<string, number>;

// source: shaders/look-paint.wgsl Item
const ITEM_WORDS = 8;

// source: the addresses given by session/bodies.ts (body, face, level, i, j) and engine/render/star-life/level.ts (galaxy, level, x, y, z)
const LEVEL_FROM_END: Readonly<Record<string, number>> = { ground: 3, stars: 4 };
export function cellLevel({ level, address }: Pick<Choice, 'level' | 'address'>): number | undefined {
  if (level === 'ground' && address.includes(WITHIN)) {
    const parts = placeParts(address);
    return parts.ok ? parts.value.ground?.level : undefined;
  }
  const back = LEVEL_FROM_END[level], word = back && address.split('/').at(-back);
  return word && /^-?\d+$/.test(word) ? Number(word) : undefined;
}

export function valueOf(what: ItemValue, choice: Choice & { readonly detailLevel?: number }, corners: number, since: ShownSince, nowS: number, names: readonly string[]): number | undefined {
  switch (what) {
    case 'surface-level':
      if (!corners) return;
      return choice.detailLevel ?? (choice.level === 'ground' ? cellLevel(choice) : undefined);
    case 'level': return cellLevel(choice);
    case 'error': return choice.errorPx;
    case 'size': return choice.radiusPx;
    case 'corners': return corners || undefined;
    case 'shown': return nowS - (since.get(choice.level + ' ' + choice.address) ?? nowS);
    case 'world': return names.indexOf(choice.level);
  }
}

export function itemTable({ made = [], choices, chosen }: Pick<FrameReading, 'made' | 'choices' | 'chosen'>, what: ItemValue, since: ShownSince, nowS: number): ItemTable {
  const names = Object.keys(chosen).sort(), count = Math.min(made.length, choices.length);
  const words = new Uint32Array(Math.max(1, count) * ITEM_WORDS), floats = new Float32Array(words.buffer);
  for (let i = 0; i < count; i++) {
    const { ends } = made[i]!, corners = ends[0]! - (i ? made[i - 1]!.ends[0]! : 0);
    words.set(ends, i * ITEM_WORDS);
    const value = valueOf(what, choices[i]!, corners, since, nowS, names);
    if (value === undefined) continue;
    floats[i * ITEM_WORDS + 4] = value;
    words[i * ITEM_WORDS + 5] = 1;
  }
  return { count, words, names };
}

export function keepSince(kept: Map<string, number>, choices: readonly Choice[], nowS: number) {
  const here = new Set(choices.map(c => c.level + ' ' + c.address));
  for (const key of kept.keys()) if (!here.has(key)) kept.delete(key);
  for (const key of here) if (!kept.has(key)) kept.set(key, nowS);
}
