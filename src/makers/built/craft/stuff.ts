import { substance } from '../../../core/physics/matter/substances/index';
import { NONE, materialRow, type MaterialRow } from '../../../core/physics/matter/types';

export const STUFF = [
  'blanket', 'white', 'alu', 'steel', 'gold', 'foil', 'cell', 'amber',
  'cooler', 'hot', 'dark', 'rubber', 'glass', 'yellow', 'bell', 'niobium',
] as const;
export type Stuff = number;
export const STUFF_INDEX = Object.fromEntries(STUFF.map((s, i) => [s, i])) as Record<typeof STUFF[number], Stuff>;

const of = (rough: number, ...parts: readonly (readonly [string, number])[]): MaterialRow => {
  const partSub = (i: number) => (parts[i] ? substance(parts[i][0]) : NONE);
  const partShare = (i: number) => parts[i]?.[1] ?? 0;
  return materialRow({
    sub: [partSub(0), partSub(1), partSub(2), partSub(3)],
    share: [partShare(0), partShare(1), partShare(2), partShare(3)],
    rough,
  });
};

export const MATTER: Readonly<Record<typeof STUFF[number], MaterialRow>> = {
  blanket: of(0.6, ['glass cloth', 1]),
  white: of(0.45, ['zinc paint', 1]),
  alu: of(0.38, ['aluminium', 0.5], ['oxide coat', 0.5]),
  steel: of(0.3, ['steel', 1]),
  gold: of(0.26, ['gold', 1]),
  foil: of(0.24, ['aluminium', 1]),
  cell: of(0.06, ['solar cell', 1]),
  amber: of(0.3, ['amber film', 1]),
  cooler: of(0.35, ['zinc paint', 1]),
  hot: of(0.6, ['carbon', 1]),
  dark: of(0.5, ['carbon', 1]),
  rubber: of(0.6, ['grey rubber', 1]),
  glass: of(0.02, ['window glass', 1]),
  yellow: of(0.4, ['yellow paint', 1]),
  bell: of(0.3, ['steel', 0.7], ['carbon', 0.3]),
  niobium: of(0.42, ['steel', 0.2], ['carbon', 0.8]),
};

export const ROOM_K = 2700;
export const STUFF_ROW = Object.fromEntries(STUFF.map(s => [s, 'material'])) as Record<typeof STUFF[number], 'material'>;
export const stuffCode = (name: string) => `fn ${name}_stuff(r: ${name}_Row, k: u32) -> u32 {
  switch k {
${STUFF.slice(1).map((s, i) => `    case ${i + 1}u: { return r.${s}; }`).join('\n')}
    default: { return r.${STUFF[0]}; }
  }
}`;
export const STUFF_WORDS = STUFF.map((s, i) => `const CRAFT_${s.toUpperCase()} = ${i}u;`).join('\n');
