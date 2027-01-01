import * as det from '../../../../core/math/det';
import { attemptAsync, failed, succeeded, type Result } from '../../../../core/result';
import { decodeCatalogueBytes, gunzip, type CatalogueFault, type Catalogue } from './decode';
import { galaxyAt, type RowFault } from './fields';
import header from './header.json';
import { type QueryFault, find, raDiff, randomOf, type GalaxyType } from './tools';
import { made } from './index';
import type { MappedGz2Scenario } from '../presets/from-votes-photometric';

export interface VotedGalaxy {
  objid: string;
  ra: number;
  dec: number;
  voters: number;
  made: MappedGz2Scenario;
}

export type Ask =
  | { do: 'random'; type: GalaxyType; draw: number }
  | { do: 'find'; text: string };

const KEPT_BACK_DEG: readonly (readonly [number, number])[] = [
  [24.174, 15.783], [49.92, -19.41], [35.639, 42.349], [160.99, 11.704],
  [185.729, 15.822], [114.214, 65.603], [228.974, 56.329], [211.257, 53.662],
  [191.54, 30.73], [210.802, 54.349], [148.968, 69.68], [148.888, 69.065],
  [198.955, 42.029], [192.721, 41.12], [204.254, -29.866], [189.998, -11.623],
];
export const keptBack = (ra: number, dec: number) => KEPT_BACK_DEG.some(([a, d]) => det.hypot(raDiff(a, ra) * det.cos(d * Math.PI / 180), d - dec) < .25);

export class VoteService {
  private cat: Promise<Result<Catalogue, CatalogueFault>> | null = null;
  constructor(private readonly url: string, private readonly told: (share: number) => void = () => {}, private readonly get: typeof fetch = (...a) => fetch(...a)) {}
  catalogue(): Promise<Result<Catalogue, CatalogueFault>> {
    return this.cat ??= this.load().then(result => {
      if (!result.ok) this.cat = null;
      return result;
    });
  }
  private async load(): Promise<Result<Catalogue, CatalogueFault>> {
    const lost = (cause: unknown): CatalogueFault => ({ kind: 'download', cause, message: 'Could not read the catalogue. ' + String(cause) });
    const response = await attemptAsync(() => this.get(this.url), lost);
    if (!response.ok) return response;
    const r = response.value;
    if (!r.ok || !r.body) return failed({ kind: 'http', status: r.status, message: `The catalogue did not load: ${r.status}` });
    const body = r.body;
    const downloaded = await attemptAsync(async () => {
      const all = 5481867, parts: Uint8Array[] = [], from = body.getReader(); let n = 0;
      for (;;) { const { done, value } = await from.read(); if (done) break; parts.push(value); n += value.length; this.told(Math.min(1, n / all)); }
      const file = new Uint8Array(n); let at = 0; for (const p of parts) { file.set(p, at); at += p.length; }
      return file;
    }, lost);
    if (!downloaded.ok) return downloaded;
    const file = downloaded.value;
    const bytes = file[0] === 0x1f && file[1] === 0x8b ? await gunzip(file) : downloaded;
    return bytes.ok ? decodeCatalogueBytes(bytes.value, header) : bytes;
  }
  async answer(q: Ask): Promise<Result<VotedGalaxy | null, CatalogueFault | QueryFault | RowFault>> {
    const loaded = await this.catalogue();
    if (!loaded.ok) return loaded;
    const cat = loaded.value;
    let i: number | null = null;
    if (q.do === 'find') { const f = find(cat, q.text); if (f.kind === 'galaxy') i = f.index; }
    else for (let k = 0; k < 8 && (i === null || keptBack(cat.ra[i]!, cat.dec[i]!)); k++) {
      const draw = randomOf(cat, q.type, () => (q.draw + k * .618034) % 1);
      if (!draw.ok) return draw;
      i = draw.value;
    }
    if (i === null || keptBack(cat.ra[i]!, cat.dec[i]!)) return succeeded(null);
    const row = galaxyAt(cat, i);
    if (!row.ok) return row;
    const g = row.value;
    return succeeded({ objid: g.objid, ra: g.ra, dec: g.dec, voters: g.n, made: made(g) });
  }
}
