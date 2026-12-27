/** What made things are of: a number for each, as the corners carry it and the shader reads it, and the material it stands for. */
import { substance } from '../../engine/matter/surface/substances';
import { NONE, materialRow, type MaterialRow } from '../../core/matter/types';

/** Names of the materials, in the order of their numbers. Some have a pattern of their own in craft.wgsl. */
export const STUFF = ['blanket', 'white', 'alu', 'steel', 'gold', 'foil', 'cell', 'amber', 'cooler', 'hot', 'dark', 'rubber', 'glass', 'yellow', 'bell', 'niobium'] as const;
export type Stuff = number;
export const K = Object.fromEntries(STUFF.map((s, i) => [s, i])) as Record<typeof STUFF[number], Stuff>;

const of = (rough: number, ...parts: readonly (readonly [string, number])[]): MaterialRow => materialRow({
  sub: [0, 1, 2, 3].map(i => parts[i] ? substance(parts[i][0]) : NONE) as unknown as MaterialRow['sub'], share: [0, 1, 2, 3].map(i => parts[i]?.[1] ?? 0) as unknown as MaterialRow['share'], rough });
/** Roughness and shares are those of the makers (space-builders/src/mats.rs, spacecraft/src/mats.rs), told in the engine's substances. */
export const MATTER: Readonly<Record<typeof STUFF[number], MaterialRow>> = {
  blanket: of(0.6, ['glass cloth', 1]), white: of(0.45, ['zinc paint', 1]),
  // Its hard coat is clear and dull: half of the light goes back from the metal, half from the coat.
  alu: of(0.38, ['aluminium', 0.5], ['oxide coat', 0.5]), steel: of(0.3, ['steel', 1]), gold: of(0.26, ['gold', 1]), foil: of(0.24, ['aluminium', 1]),
  cell: of(0.06, ['solar cell', 1]), amber: of(0.3, ['amber film', 1]), cooler: of(0.35, ['zinc paint', 1]), hot: of(0.6, ['carbon', 1]), dark: of(0.5, ['carbon', 1]), rubber: of(0.6, ['grey rubber', 1]),
  glass: of(0.02, ['window glass', 1]), yellow: of(0.4, ['yellow paint', 1]), bell: of(0.3, ['steel', 0.7], ['carbon', 0.3]), niobium: of(0.42, ['steel', 0.2], ['carbon', 0.8]),
};
/** Lamps in rooms where people live, K. */
export const ROOM_K = 2700;
/** For a kind's row: a field for each material, and what goes into them. */
export const STUFF_ROW = Object.fromEntries(STUFF.map(s => [s, 'material'])) as Record<typeof STUFF[number], 'material'>;
/** `K_stuff(row, number)`: the material of a number. `name`: the kind's name in the shader. */
export const stuffCode = (name: string) => `fn ${name}_stuff(r: ${name}_Row, k: u32) -> u32 {
  switch k {
${STUFF.slice(1).map((s, i) => `    case ${i + 1}u: { return r.${s}; }`).join('\n')}
    default: { return r.${STUFF[0]}; }
  }
}`;
/** The numbers as the shader's own words. */
export const STUFF_WORDS = STUFF.map((s, i) => `const CRAFT_${s.toUpperCase()} = ${i}u;`).join('\n');
