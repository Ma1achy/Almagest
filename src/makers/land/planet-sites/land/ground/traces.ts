import type { LandformHere } from '../../../terrain/landforms/gives';
import type { Skin } from './skin';

export class Traces {
  readonly forms: LandformHere[] = [];
  looseM = 0;

  constructor(readonly index: number) {}

  observe(skin: Skin, weight: number) {
    const seed = skin.rock.seed;
    return {
      depth: (thickM: number) => { this.looseM += weight * thickM; },
      form: (id: string, why: string) => {
        if (!this.forms.some(f => f.id === id && f.seed === seed)) this.forms.push({ id, why, seed, share: weight });
      },
    };
  }

  finish(total: number, part: number) {
    this.looseM /= total;
    for (const [i, f] of this.forms.entries()) this.forms[i] = { ...f, share: f.share * part / total };
    this.forms.sort((a, b) => b.share - a.share);
  }
}
