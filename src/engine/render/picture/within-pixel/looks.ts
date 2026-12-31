// source: OURS, looks that follow one another frame by frame when the eye comes to rest: an edge is then within a quarter of its cover, and most within a fifteenth
const AT_ONCE = 8;
// source: OURS, all looks of a standing eye, a power of two: an edge within a twelfth of its cover
export const LOOKS = 32;
// source: OURS, a look lays the solids as a frame in motion does; the looks after the first few come in one frame of these, so that a standing eye asks less of the chip than a moving one
const REST_FRAMES = 4;

export interface LooksAsked { readonly round: number; readonly settled: boolean }

export class Looks {
  count = 0;
  private round = 0;
  private turn = 0;
  private frames = 0;
  private hurries = true;

  next(): number { return this.turn++; }
  frame(): void { this.frames++; }
  // source: OURS, pages of ground that come before a standing eye begin the looks anew one after another; the picture before is carried on meanwhile, so that they need not hurry and take the time in which the rest of the world comes
  begin(stands = false): void { this.count = 1; this.round = this.frames = 0; this.hurries = !stands; }
  took(round: number): void { this.count++; this.round = round; this.frames = 0; }
  forget(): void { this.count = 0; }

  owes({ round, settled }: LooksAsked): boolean {
    return this.count > 0 && this.count < LOOKS && (this.count < AT_ONCE || settled || round > this.round);
  }
  asks(asked: LooksAsked): boolean { return this.owes(asked) && (this.hurries && this.count < AT_ONCE || this.frames >= REST_FRAMES); }
  get early(): boolean { return this.count > 0 && this.count < AT_ONCE; }
}
