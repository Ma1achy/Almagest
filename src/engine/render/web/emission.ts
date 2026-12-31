import { jobKey, type Jobs } from '../../run/jobs/queue';
import { makeWebBands, webBandWork } from './band-work';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { UNIVERSE_CELL_PC } from '../../../core/physics/frames/coordinates';
import { parsecM } from '../../../core/physics/constants';
import { attemptAsync, succeeded } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { Answer } from '../../../universe/address/faces';
import { NONE, type Common } from '../../../universe/common';
import type { FlatScene, FlatSpace } from '../debug-picture/scene';
import type { WebSelection } from '../level/web';
import { FloatArena } from '../picture/arena';
import { FRAME_POINT_WORDS, WEB_POINT_FLAG, type WebLightUpdate } from '../picture/contract';
import type { LuminousSpace } from '../volume/scene/radiance';
import { mpcToMetres } from '../../simulate/web/entries';
import { webSamples, type WebSample } from './light';
import type { WebSea } from './sea';
import { WEB_BAND_STEPS, webForm, type WebBands } from './spectrum';
import type { WebTree } from './tree';

function* unopened(samples: Iterable<WebSample>, open: ReadonlySet<string>) {
  for (const sample of samples) if (!open.has(sample.address)) yield sample;
}

export const webLightOf = (scene: FlatScene) => scene.webLight;

const TABLE_WORD = 6;

interface PointBlock { key: string; rows: Float32Array<ArrayBuffer>; general: number }

export class WebEmission {
  private readonly points = new FloatArena();
  private table?: WebBands;
  private asked?: { key: string; promise: Promise<Answer<WebBands>>; answer?: Answer<WebBands> };
  constructor(private readonly crew?: { jobs: Pick<Jobs, 'request'>; wake(): void }) {}
  private bandsKey?: string;
  private geometryKey?: string;
  private readonly blocks = new WeakMap<object, PointBlock>();
  private readonly identities = new WeakMap<object, number>();
  private nextIdentity = 0;
  private previous = new Float32Array(0);
  private generalCandidates = 0;
  private revision = 0;
  private delivered = false;

  private identity(part: object) {
    const had = this.identities.get(part);
    if (had !== undefined) return had;
    const id = ++this.nextIdentity;
    this.identities.set(part, id);
    return id;
  }

  private block(part: object | undefined, key: string, fill: (out: FloatArena) => number): PointBlock {
    const had = part && this.blocks.get(part);
    if (had?.key === key) return had;
    const points = new FloatArena(), general = fill(points);
    const made = { key, rows: points.f32.slice(0, points.length), general };
    if (part) this.blocks.set(part, made);
    return made;
  }

  clear() {
    if (!this.delivered) return undefined;
    this.delivered = false;
    this.previous = new Float32Array(0);
    return null;
  }

  get waiting() { return !!this.asked && !this.asked.answer; }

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
    chosen: WebSelection, bands: Bands, how: Common = NONE): Answer<WebLightUpdate | undefined> {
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
    const geometryKey = JSON.stringify([frame, tree.originCell, [...open],
      chosen.chosenCells.map(cell => this.identity(cell)),
      sea && chosen.seaCells?.map(({ tile, octants }) =>
        [this.identity(tile.samples), this.identity(sea.standPopulation(tile.level)), octants]),
    ]);
    if (!bandsChanged && geometryKey === this.geometryKey) return succeeded(undefined);
    this.geometryKey = geometryKey;
    const [xMpc, yMpc, zMpc] = tree.originCell;
    const unitsPerMpc = UNIVERSE_CELL_PC / space.frame.unitPc;
    const unitM = space.frame.unitPc * parsecM;
    const { limitM } = table;
    const bandRows = table.rows.length / 4;
    const encode = (samples: Iterable<Omit<WebSample, 'address'>>) => (out: FloatArena) => {
      let general = 0;
      for (const { positionMpc, lightSun, spreadMpc, form } of samples) {
        if (!(lightSun > 0)) continue;
        const radiusM = mpcToMetres(spreadMpc);
        if (radiusM > 0) general++;
        out.push4((positionMpc[0] - xMpc) * unitsPerMpc, (positionMpc[1] - yMpc) * unitsPerMpc,
          (positionMpc[2] - zMpc) * unitsPerMpc, radiusM);
        out.push4Bits(lightSun, webForm(form) * (WEB_BAND_STEPS + 1), 0, 0, 12);
        out.push4Bits(unitM, frame, WEB_POINT_FLAG | 1, limitM, 6);
      }
      return general;
    };
    const points = this.points;
    points.reset();
    let generalCandidates = 0;
    const add = ({ rows, general }: PointBlock) => {
      const start = points.length;
      points.pushSlice(rows);
      for (let at = start; at < points.length; at += FRAME_POINT_WORDS) points.u32[at + TABLE_WORD] = bandRows + at / 4;
      generalCandidates += general;
    };
    const placing = JSON.stringify([frame, unitM, tree.originCell, limitM]);
    const openKey = placing + [...open].join();
    for (const cell of chosen.chosenCells) {
      add(this.block(cell, openKey, encode(unopened(webSamples(tree, [cell]), open))));
    }
    if (sea) for (const { tile, octants } of chosen.seaCells ?? []) {
      const key = placing + this.identity(sea.standPopulation(tile.level));
      for (const octant of octants) add(this.block(tile.samples[octant], key, encode(sea.standSamples(tile, octant))));
    }
    const current = points.u32.subarray(0, points.length);
    const before = new Uint32Array(this.previous.buffer);
    let changed = !this.delivered || current.length !== before.length;
    for (let i = 0; !changed && i < current.length; i++) changed = current[i] !== before[i];
    if (!changed && !bandsChanged) return succeeded(undefined);
    if (changed) {
      this.previous = points.f32.slice(0, points.length);
      this.generalCandidates = generalCandidates;
    }
    const rows = changed ? this.previous.slice() : undefined;
    this.delivered = true;
    return succeeded({
      revision: ++this.revision, generalCandidates: this.generalCandidates,
      ...rows && { rows, count: rows.length / FRAME_POINT_WORDS },
      ...bandsChanged && { bands: { rows: table.rows.slice(), limitM: table.limitM } },
    });
  }
}
