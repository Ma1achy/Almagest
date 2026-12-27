/** Galaxies of Galaxy Zoo 2: 239,695 of them, loaded when one is first asked for. A plain class, which worker.ts runs off the page's thread. */
import { decodeCatalogueBytes, gunzip, type Catalogue } from './decode';
import { galaxyAt } from './fields';
import header from './header.json';
import { GALAXY_TYPE_NAMES, find, raDiff, randomOf, type GalaxyType } from './tools';
import { made } from './index';
import type { MappedGz2Scenario } from '../galaxy/presets/from-votes-photometric';

export interface VotedGalaxy { objid: string; ra: number; dec: number; /** How many volunteers answered; 255 stands for more. */ voters: number; made: MappedGz2Scenario }
export type Ask = { do: 'random'; type: GalaxyType; /** 0 to 1. */ draw: number } | { do: 'find'; text: string };
/** Places in the sky, degrees, that are kept back: what is made is measured against them, so they are never shown. */
const KEPT_BACK: readonly (readonly [number, number])[] = [[24.174, 15.783], [49.92, -19.41], [35.639, 42.349], [160.99, 11.704], [185.729, 15.822], [114.214, 65.603], [228.974, 56.329], [211.257, 53.662], [191.54, 30.73], [210.802, 54.349], [148.968, 69.68], [148.888, 69.065], [198.955, 42.029], [192.721, 41.12], [204.254, -29.866], [189.998, -11.623]];
export const keptBack = (ra: number, dec: number) => KEPT_BACK.some(([a, d]) => Math.hypot(raDiff(a, ra) * Math.cos(d * Math.PI / 180), d - dec) < .25);

export class VoteService {
  private cat: Promise<Catalogue> | null = null;
  constructor(private readonly url: string, private readonly told: (share: number) => void = () => {}, private readonly get: typeof fetch = (...a) => fetch(...a)) {}
  /** Loaded once; a load that failed is forgotten, so the next one tries again. */
  catalogue(): Promise<Catalogue> { return this.cat ??= this.load().catch((e: unknown) => { this.cat = null; throw e; }); }
  private async load(): Promise<Catalogue> {
    const r = await this.get(this.url); if (!r.ok || !r.body) throw new Error(`The catalogue did not load: ${r.status}`);
    const all = 5481867, parts: Uint8Array[] = [], from = r.body.getReader(); let n = 0;
    for (;;) { const { done, value } = await from.read(); if (done) break; parts.push(value); n += value.length; this.told(Math.min(1, n / all)); }
    const file = new Uint8Array(n); let at = 0; for (const p of parts) { file.set(p, at); at += p.length; }
    // A server may have unpacked it on the way.
    return decodeCatalogueBytes(file[0] === 0x1f && file[1] === 0x8b ? await gunzip(file) : file, header);
  }
  async answer(q: Ask): Promise<VotedGalaxy | null> {
    const cat = await this.catalogue(); let i: number | null = null;
    if (q.do === 'find') { const f = find(cat, q.text); if (f.kind === 'galaxy') i = f.index; }
    else { if (!GALAXY_TYPE_NAMES.includes(q.type)) throw new RangeError('Not a kind of galaxy'); for (let k = 0; k < 8 && (i === null || keptBack(cat.ra[i]!, cat.dec[i]!)); k++) i = randomOf(cat, q.type, () => (q.draw + k * .618034) % 1); }
    if (i === null || keptBack(cat.ra[i]!, cat.dec[i]!)) return null;
    const g = galaxyAt(cat, i); return { objid: g.objid, ra: g.ra, dec: g.dec, voters: g.n, made: made(g) };
  }
}
