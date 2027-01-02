// source: OURS, `live` marches the galaxies for every ray, `sky` reads them from the tiles, `dark` lays none
export type SkyWay = 'live' | 'sky' | 'dark';

export interface SkyMoment {
  readonly inSystem: boolean;
  // source: OURS, the eye has come here by no flight, so nothing of the last picture stands in this one
  readonly leaps: boolean;
  readonly galaxyShown: boolean;
  readonly program: boolean;
  readonly whole: boolean;
}

// source: OURS, a galaxy that stands in the picture never goes out: an eye that flies into a system sees it marched as before until the sky's program and a tile for every direction stand. Where none was shown, at an opening or after a jump, no ray marches one for want of them
export class SkyPassage {
  private stood = false;
  private reads = false;

  next({ inSystem, leaps, galaxyShown, program, whole }: SkyMoment): SkyWay {
    if (leaps) this.stood = this.reads = false;
    if (!inSystem) {
      this.stood ||= this.reads || galaxyShown;
      this.reads = false;
      return 'live';
    }
    this.reads ||= program && (whole || !this.stood);
    if (this.reads) return 'sky';
    return this.stood ? 'live' : 'dark';
  }
}
