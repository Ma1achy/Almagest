import { SCREEN, Shape, type FlatPoint, type FlatScene } from '../../engine/debug-picture/scene';
import { measure, plain } from './screen';

/** Lines and marks lie behind boxes and letters, and a ground behind them all: how far back, 0 to 1. */
const MIDDLE = .5, BACK = 1;

/** Writes on the picture's own plane, in the interface's dots from its upper left corner. */
export class FlatPen {
  constructor(private readonly out: FlatScene, readonly w: number, readonly h: number, private readonly dotPx: number) {}
  private at(x: number, y: number, back: number): FlatPoint { return [x * this.dotPx, y * this.dotPx, back]; }

  rect(x: number, y: number, w: number, h: number, colour: number, back = 0) {
    x = Math.round(x); y = Math.round(y);
    const a = this.at(x, y, back), b = this.at(x + w, y, back), c = this.at(x, y + h, back), d = this.at(x + w, y + h, back);
    this.out.triangle(SCREEN, a, b, c, colour);
    this.out.triangle(SCREEN, b, d, c, colour);
  }
  ground(colour: number) { this.rect(0, 0, this.w, this.h, colour, BACK); }

  line(x0: number, y0: number, x1: number, y1: number, colour: number) {
    this.out.line(SCREEN, this.at(x0, y0, MIDDLE), this.at(x1, y1, MIDDLE), colour);
  }
  dot(x: number, y: number, colour: number) {
    this.out.mark(SCREEN, x * this.dotPx, y * this.dotPx, MIDDLE, colour, this.dotPx, 1, Shape.square);
  }
  ring(x: number, y: number, r: number, colour: number) {
    // source: sagitta, a chord of n leaves its circle by r (1 - cos(pi / n)); under a quarter of a dot here
    const n = Math.max(12, Math.ceil(Math.PI * Math.sqrt(2 * r)));
    const on = (i: number) => [x + r * Math.cos(i / n * 2 * Math.PI), y + r * Math.sin(i / n * 2 * Math.PI)] as const;
    for (let i = 0; i < n; i++) this.line(...on(i), ...on(i + 1), colour);
  }

  /** `y` is the top of the capitals. */
  text(text: string, x: number, y: number, colour: number) {
    this.out.text(SCREEN, this.at(Math.round(x), Math.round(y), 0), plain(text), colour, 0, 0, this.dotPx);
  }
  textEnd(text: string, x: number, y: number, colour: number) { this.text(text, x - measure(text), y, colour); }
}
