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

export const webLightOf = (scene: FlatScene) => scene.webLight;

export class WebEmission {
  private readonly points = new FloatArena();
  private table?: WebBands;
  private asked?: { key: string; promise: Promise<Answer<WebBands>>; answer?: Answer<WebBands> };
  constructor(private readonly crew?: { jobs: Pick<Jobs, 'request'>; wake(): void }) {}
  private bandsKey?: string;
  private geometryKey?: string;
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
    const points = this.points;
    points.reset();
    let generalCandidates = 0;
    const { limitM } = table;
    const bandRows = table.rows.length / 4;
    const add = ({ positionMpc, lightSun, spreadMpc, form }: Omit<WebSample, 'address'>) => {
      if (!(lightSun > 0)) return;
      const radiusM = mpcToMetres(spreadMpc);
      if (radiusM > 0) generalCandidates++;
      const distanceToTable = bandRows + points.vec4Count;
      points.push4((positionMpc[0] - xMpc) * unitsPerMpc, (positionMpc[1] - yMpc) * unitsPerMpc,
        (positionMpc[2] - zMpc) * unitsPerMpc, radiusM);
      points.push4Bits(lightSun, webForm(form) * (WEB_BAND_STEPS + 1), distanceToTable, 0, 12);
      points.push4Bits(unitM, frame, WEB_POINT_FLAG | 1, limitM, 6);
    };
    for (const sample of webSamples(tree, chosen.chosenCells)) if (!open.has(sample.address)) add(sample);
    if (sea) for (const { tile, octants } of chosen.seaCells ?? []) for (const octant of octants) {
      for (const sample of sea.standSamples(tile, octant)) add(sample);
    }
    const current = points.f32.subarray(0, points.length);
    const changed = !this.delivered || current.length !== this.previous.length || current.some((value, i) => value !== this.previous[i]);
    if (!changed && !bandsChanged) return succeeded(undefined);
    if (changed) {
      this.previous = current.slice();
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
