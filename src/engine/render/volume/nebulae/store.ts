import type { NebulaGiver } from './contract';

type Words = Uint32Array<ArrayBuffer>;
const NONE: Words = new Uint32Array(2);

export class NebulaStore {
  words: Words = NONE;
  private held = new Map<Words, number>();

  hold(givers: readonly NebulaGiver[]): void {
    const wanted = new Set<Words>();
    for (const { map, stir } of givers) if (map) {
      wanted.add(map.texels);
      if (stir) wanted.add(stir);
    }
    if (wanted.size === this.held.size && [...wanted].every(part => this.held.has(part))) return;
    this.held = new Map();
    let length = 0;
    for (const part of wanted) {
      this.held.set(part, length);
      length += part.length;
    }
    this.words = length ? new Uint32Array(length) : NONE;
    for (const [part, at] of this.held) this.words.set(part, at);
  }

  at(part: Words | undefined): number | undefined {
    const word = part && this.held.get(part);
    return word === undefined ? undefined : word / 2;
  }
}
