import { jobKey, type Jobs } from '../../run/jobs/queue';
import { makeWebBands, webBandWork } from './band-work';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { UNIVERSE_CELL_PC } from '../../../core/physics/frames/coordinates';
import { parsecM } from '../../../core/physics/constants';
import { attemptAsync, succeeded } from '../../../core/result';
import { Going } from '../../../core/workers/going';
import { heard } from '../../../core/workers/spawn';
import type { Answer } from '../../../universe/address/faces';
import { NONE, type Common } from '../../../universe/common';
import type { FlatScene, FlatSpace } from '../debug-picture/scene';
import type { WebSelection } from '../level/web';
import { FloatArena } from '../picture/arena';
import { WEB_POINT_FLAG, type WebLightUpdate } from '../picture/contract';
import type { LuminousSpace } from '../volume/scene/radiance';
import { mpcToMetres } from '../../simulate/web/entries';
import { webSamples, type WebSample } from './light';
import { WebPassages } from './passages';
import type { WebSea } from './sea';
import { WebSlots, type PointBlock } from './slots';
import { WEB_BAND_STEPS, webForm, type WebBands } from './spectrum';
import type { WebTree } from './tree';

function* unopened(samples: Iterable<WebSample>, open: ReadonlySet<string>) {
  for (const sample of samples) if (!open.has(sample.address)) yield sample;
}

export const webLightOf = (scene: FlatScene) => scene.webLight;

// source: OURS, the share of one picture that goes to the points of stands that have come
const STANDS_MS = 3;

interface KeyedBlock extends PointBlock { readonly key: string }

export class WebEmission {
  private readonly slots = new WebSlots();
  private readonly passages = new WebPassages();
  private table?: WebBands;
  private asked?: { key: string; promise: Promise<Answer<WebBands>>; answer?: Answer<WebBands> };
  private readonly making: Going<void>;
  private lacksPoints = false;
  constructor(private readonly crew?: { jobs: Pick<Jobs, 'request'>; wake(): void }) { this.making = new Going(() => crew?.wake()); }
  private bandsKey?: string;
  private geometryKey?: string;
  private readonly blocks = new WeakMap<object, KeyedBlock>();
  private readonly identities = new WeakMap<object, number>();
  private nextIdentity = 0;
  private revision = 0;
  private delivered = false;

  private identity(part: object) {
    const had = this.identities.get(part);
    if (had !== undefined) return had;
    const id = ++this.nextIdentity;
    this.identities.set(part, id);
    return id;
  }

  private block(part: object | undefined, key: string, fill: (out: FloatArena) => number): KeyedBlock {
    const had = part && this.blocks.get(part);
    if (had?.key === key) return had;
    const points = new FloatArena(), general = fill(points);
    const made = { key, rows: points.f32.slice(0, points.length), general };
    if (part) this.blocks.set(part, made);
    return made;
  }

  private standsMade<S extends { readonly tile: { readonly samples: readonly (object | undefined)[] }; readonly octant: number; readonly key: string }>(stands: readonly S[], make: (stand: S) => void): boolean {
    const lacks = ({ tile, octant, key }: S) => { const part = tile.samples[octant]; return !!part && this.blocks.get(part)?.key !== key; };
    for (let ms = STANDS_MS; ; ms = 0) {
      const missing = stands.filter(lacks);
      this.lacksPoints = missing.length > 0;
      if (!this.lacksPoints) return true;
      if (!this.making.open) this.making.begin(function* () { for (const stand of missing) { if (lacks(stand)) make(stand); yield; } }());
      if (!this.making.go(ms)) return false;
    }
  }

  clear() {
    this.lacksPoints = false;
    if (!this.delivered) return undefined;
    this.delivered = false;
    this.slots.clear();
    return null;
  }

  get passing() { return this.passages.moving > 0; }
  get late(): string | undefined { return this.asked && !this.asked.answer ? 'web spectra' : this.lacksPoints ? 'points of the web' : undefined; }

  private spectrum(key: string, ask: Parameters<typeof makeWebBands>[0]): Answer<WebBands> | undefined {
    const crew = this.crew;
    if (!crew) return makeWebBands(ask);
    if (this.asked?.key !== key) {
      const promise = attemptAsync(() => crew.jobs.request<Answer<WebBands>>(webBandWork, 'integrate', ask, 'frame', undefined, () => 1), why =>
        ({ kind: 'not-loaded', face: 'web spectra', why: String(why) } as const)).then(found => found.ok ? found.value : found);
      const asked = this.asked = { key, promise, answer: undefined as Answer<WebBands> | undefined };
      heard(promise.then(answer => {
        asked.answer = answer;
        if (this.asked === asked) crew.wake();
      }), 'The colours of the far web');
    }
    return this.asked.answer;
  }

  choose(out: FlatScene, { tree, sea, space }: { tree: WebTree; sea?: WebSea; space: FlatSpace },
    chosen: WebSelection, bands: Bands, how: Common = NONE, nowS?: number): Answer<WebLightUpdate | undefined> {
    const ask = { bands, how }, key = jobKey(webBandWork, 'integrate', ask);
    let table = this.table, bandsChanged = !this.delivered;
    if (!table || key !== this.bandsKey) {
      const checked = this.spectrum(key, ask);
      if (!checked) return succeeded(undefined);
      if (!checked.ok) return checked;
      this.table = table = checked.value;
      this.bandsKey = key;
      bandsChanged = true;
    }
    const frame = out.space(space.frame, space.cell);
    const open = new Set<string>();
    for (const place of out.spaces as LuminousSpace[]) if (place.light) open.add(place.light.address);
    const shares = this.passages.take(chosen.chosenCells, tree.built, nowS);
    const geometryKey = JSON.stringify([frame, tree.originCell, [...open],
      Array.from(shares, ([cell, share]) => [this.identity(cell), share]),
      sea && chosen.seaCells?.map(({ tile, octants }) =>
        [this.identity(tile.samples), this.identity(sea.standPopulation(tile.level)), octants]),
    ]);
    if (!bandsChanged && geometryKey === this.geometryKey) return succeeded(undefined);
    const [xMpc, yMpc, zMpc] = tree.originCell;
    const unitsPerMpc = UNIVERSE_CELL_PC / space.frame.unitPc;
    const unitM = space.frame.unitPc * parsecM;
    const { limitM } = table;
    const bandRows = table.rows.length / 4;
    const encode = (samples: Iterable<Omit<WebSample, 'address'>>, share = 1) => (out: FloatArena) => {
      let general = 0;
      for (const { positionMpc, lightSun, spreadMpc, form } of samples) {
        if (!(lightSun > 0)) continue;
        const radiusM = mpcToMetres(spreadMpc);
        if (radiusM > 0) general++;
        out.push4((positionMpc[0] - xMpc) * unitsPerMpc, (positionMpc[1] - yMpc) * unitsPerMpc,
          (positionMpc[2] - zMpc) * unitsPerMpc, radiusM);
        out.push4Bits(lightSun * share, webForm(form) * (WEB_BAND_STEPS + 1), 0, 0, 12);
        out.push4Bits(unitM, frame, WEB_POINT_FLAG | 1, limitM, 6);
      }
      return general;
    };
    const placing = JSON.stringify([frame, unitM, tree.originCell, limitM]);
    const stands = sea ? (chosen.seaCells ?? []).flatMap(({ tile, octants }) => {
      const key = placing + this.identity(sea.standPopulation(tile.level));
      return octants.map(octant => ({ tile, octant, key }));
    }) : [];
    const standBlock = ({ tile, octant, key }: typeof stands[number]) => this.block(tile.samples[octant], key, encode(sea!.standSamples(tile, octant)));
    if (this.crew && !this.standsMade(stands, standBlock)) return succeeded(undefined);
    this.geometryKey = geometryKey;
    const blocks: PointBlock[] = [];
    const openKey = placing + [...open].join();
    for (const [cell, share] of shares) if (share > 0) {
      blocks.push(this.block(cell, openKey + share, encode(unopened(webSamples(tree, [cell]), open), share)));
    }
    for (const stand of stands) blocks.push(standBlock(stand));
    const news = this.slots.take(blocks, bandRows, !this.delivered);
    if (!news && !bandsChanged) return succeeded(undefined);
    this.delivered = true;
    return succeeded({
      revision: ++this.revision, generalCandidates: blocks.reduce((sum, { general }) => sum + general, 0),
      ...news && { ...news, count: this.slots.count },
      ...bandsChanged && { bands: { rows: table.rows.slice(), limitM: table.limitM } },
    });
  }
}
