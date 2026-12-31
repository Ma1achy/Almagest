import type { GalaxyStructureContext } from '../../../makers/cosmos/galaxy/subsystems/galaxy-field';

export interface StructurePiece { readonly address: string; readonly part: Partial<GalaxyStructureContext>; readonly left: number }

export function* structurePieces(address: string, structure: GalaxyStructureContext): Generator<StructurePiece> {
  const parts = Object.entries(structure);
  for (const [i, [name, value]] of parts.entries()) yield { address, part: { [name]: value }, left: parts.length - 1 - i };
}

export class StructureJoin {
  private address = '';
  private parts: Partial<GalaxyStructureContext> = {};

  add({ address, part, left }: StructurePiece): GalaxyStructureContext | undefined {
    if (address !== this.address) this.parts = {};
    this.address = address;
    Object.assign(this.parts, part);
    if (left) return undefined;
    const whole = this.parts as GalaxyStructureContext;
    this.address = '';
    this.parts = {};
    return whole;
  }
}
