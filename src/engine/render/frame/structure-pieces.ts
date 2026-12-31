import type { GalaxyStructureContext } from '../../../makers/cosmos/galaxy/subsystems/galaxy-field';

export interface StructurePiece { readonly address: string; readonly path: readonly string[]; readonly value: unknown; readonly goesOn: boolean; readonly left: number }

// source: OURS, some 200 to 600 kilobytes of a list of clusters or stars
const ROWS_A_PIECE = 2000;
const DEEPEST = 2;
type Fields = Record<string, unknown>;
const isPlain = (value: unknown): value is Fields => !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

function* cut(path: readonly string[], value: unknown): Generator<Pick<StructurePiece, 'path' | 'value' | 'goesOn'>> {
  if (Array.isArray(value) && value.length > ROWS_A_PIECE) {
    for (let from = 0; from < value.length; from += ROWS_A_PIECE) yield { path, value: value.slice(from, from + ROWS_A_PIECE), goesOn: from > 0 };
  } else if (isPlain(value) && path.length < DEEPEST && Object.keys(value).length) {
    for (const [name, part] of Object.entries(value)) yield* cut([...path, name], part);
  } else yield { path, value, goesOn: false };
}

export function structurePieces(address: string, structure: GalaxyStructureContext): StructurePiece[] {
  const pieces = Object.entries(structure).flatMap(([name, value]) => [...cut([name], value)]);
  return pieces.map((piece, i) => ({ ...piece, address, left: pieces.length - 1 - i }));
}

export class StructureJoin {
  private address = '';
  private parts: Partial<GalaxyStructureContext> = {};

  add({ address, path, value, goesOn, left }: StructurePiece): GalaxyStructureContext | undefined {
    if (address !== this.address) this.parts = {};
    this.address = address;
    let into = this.parts as Fields;
    for (const name of path.slice(0, -1)) into = (into[name] ??= {}) as Fields;
    const last = path.at(-1)!, had = into[last];
    if (goesOn && Array.isArray(had) && Array.isArray(value)) for (const row of value as unknown[]) had.push(row);
    else into[last] = value;
    if (left) return undefined;
    const whole = this.parts as GalaxyStructureContext;
    this.address = '';
    this.parts = {};
    return whole;
  }
}
