import type { Frame } from './coordinates';
import type { FlightFrames } from './flight';

export const samePlacement = (a: Frame, b: Frame): boolean =>
  a.id === b.id && a.unitPc === b.unitPc && a.cell.every((x, i) => x === b.cell[i]) &&
  a.offset.every((x, i) => x === b.offset[i]) && a.rotation.every((x, i) => x === b.rotation[i]);

export class Reframed {
  private readonly moved = new Map<Frame, Frame>();
  constructor(readonly scene: Frame) {}

  frame = (from: Frame): Frame => {
    if (from.id === this.scene.id) return this.scene;
    if (!from.parent) return from;
    const known = this.moved.get(from);
    if (known) return known;
    const parent = this.frame(from.parent);
    const frame = parent === from.parent ? from : { ...from, parent };
    this.moved.set(from, frame);
    return frame;
  };

  flight({ known, solid, near }: FlightFrames): FlightFrames {
    return { scene: this.scene, known: known.map(this.frame),
      ...solid && { solid: solid.map(s => ({ ...s, frame: this.frame(s.frame), ground: this.frame(s.ground) })) },
      ...near && { near: near.map(n => ({ ...n, frame: this.frame(n.frame) })) } };
  }
}
