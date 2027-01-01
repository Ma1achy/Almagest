import type { SolidStage } from '../../ground/stages';
import { cameraViewKey } from '../../camera/flight/state';
import type { LitGround } from './sunlight';
import type { GroundSamples } from '../gives';
import { add, scale, unit } from '../../../../core/math/vec';
import { PC_PER_KM, positionAt, separationPc } from '../../../../core/physics/frames/coordinates';
import { heard } from '../../../../core/workers/spawn';
import { attemptAsync, failed, succeeded } from '../../../../core/result';
import type { Answer, AnswerFault, PlaceAsked } from '../../../../universe/address/faces';
import { placeKey, placeParts, touches } from '../../../../universe/address/place-key';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { FlatFrame } from '../../frame/hosts';
import { vertexAt } from './vertex';
import { spaceAt } from '../../debug-picture/scene';
import { atPlace, type SurfaceFaces, type SurfacePoint } from './answers';

export interface SurfaceRange { first: number; count: number }
interface Ready extends SurfaceRange { points: SurfacePoint[] }
type Opened = Awaited<ReturnType<typeof atPlace>>;
interface Entry { moment: PlaceAsked['moment']; mode: 'full' | 'deposits' | 'packed'; opened?: Opened }
type Reading = NonNullable<FlatFrame['reading']>;

interface PatchSample {
  readonly opened: Opened;
  readonly cellM: number;
  readonly page: GroundSamples | undefined;
  readonly patch: Ready;
}

function patchPoints(frame: FlatFrame, range: SurfaceRange, cellM: number, bands: Bands, sample: Extract<Opened, { ok: true }>['value']['sample'], page?: GroundSamples): Answer<Ready> {
  const { floats, words, stride } = frame.scene.patches;
  const point = (i: number) => vertexAt(floats, i * stride);
  const points: SurfacePoint[] = [];
  for (let i = range.first; i < range.first + range.count; i += 3) {
    const index = spaceAt(words[i * stride + 7]!), space = frame.scene.spaces[index];
    if (!space) return failed({ kind: 'part-not-in-yet', what: 'surface coordinate frame' });
    const centre = scale(add(add(point(i), point(i + 1)), point(i + 2)), 1 / 3);
    const origin = positionAt(space.frame, [0, 0, 0]);
    const centrePc = separationPc(origin, positionAt(space.frame, centre, space.cell));
    const eye = page && frame.surface?.view?.eye(index);
    const eyeM = eye && scale(separationPc(origin, positionAt(space.frame, eye, space.cell)), 1000 / PC_PER_KM);
    const answer = sample({ direction: unit(centrePc), cellM }, bands, page, eyeM);
    if (!answer.ok) return answer;
    points.push(answer.value);
  }
  return succeeded({ ...range, points });
}

export class SurfacePatches {
  readonly soil: LitGround[] = [];
  lit: ReadonlySet<string> = new Set();
  coming: ReadonlySet<string> = new Set();
  waiting = false;
  covered: SurfaceRange[] = [];
  private samples = new Map<string, PatchSample>();
  private selection?: Reading | number;
  private scene?: FlatFrame['scene'];
  private bands?: Bands;
  private view?: NonNullable<FlatFrame['surface']>['view'];
  private sampleKey = '';
  private readonly places = new Map<string, Partial<Record<Entry['mode'], Entry>>>();
  private readonly stops: (() => void)[] = [];
  constructor(private readonly faces: SurfaceFaces, private readonly wake: () => void) {
    for (const face of [faces.picture, faces.light, faces.substances]) {
      const stop = face?.moved?.(moved => {
        let changed = false;
        for (const address of this.places.keys()) if (touches(moved, address)) {
          this.places.delete(address);
          changed = true;
        }
        if (changed) this.wake();
      });
      if (stop) this.stops.push(stop);
    }
  }

  private ask(asked: PlaceAsked, mode: 'full' | 'deposits' | 'packed' = 'full') {
    const { address, moment } = asked, modes = this.places.get(address) ?? {}, known = modes[mode];
    if (known?.moment === moment) return known.opened;
    const entry: Entry = { moment, mode };
    modes[mode] = entry;
    this.places.set(address, modes);
    heard(this.open(asked, entry), 'Could not open the surface at ' + address);
  }

  private async open(asked: PlaceAsked, entry: Entry) {
    const answer = await attemptAsync(() => atPlace(this.faces, asked, entry.mode),
      cause => ({ kind: 'not-loaded', face: 'surface', why: String(cause) } as const));
    if (this.places.get(asked.address)?.[entry.mode] !== entry) return;
    entry.opened = answer.ok ? answer.value : answer;
    this.wake();
  }

  collect(frame: FlatFrame, bands: Bands, tell: (address: string, error: AnswerFault) => void) {
    this.waiting = false;
    const reading = frame.reading, wanted = new Set<string>(), ready: Ready[] = [];
    const above = new Map<string, string>(), lit = new Set<string>(), coming = new Set<string>();
    this.lit = lit;
    this.coming = coming;
    const grounds: { address: string; range: SurfaceRange }[] = [];
    let first = 0;
    this.soil.length = 0;
    this.covered = [];
    const selection = reading?.selectionId ?? reading;
    const view = frame.surface?.view;
    const sampleKey = [reading?.eye.time, frame.scene.patches.pass, frame.scene.patches.count, view && cameraViewKey(frame.camera)].join('/');
    if (this.selection !== selection || this.scene !== frame.scene || this.bands !== bands || this.view !== view || this.sampleKey !== sampleKey) {
      this.samples.clear();
      this.selection = selection;
      this.scene = frame.scene;
      this.bands = bands;
      this.view = view;
      this.sampleKey = sampleKey;
    }
    if (reading?.soil) for (const [index, batch] of reading.soil.batches.entries()) {
      const { address } = batch;
      wanted.add(address);
      const opened = this.ask({ address, moment: reading.eye.time }, 'packed');
      if (!opened) { this.waiting = true; coming.add(address); continue; }
      if (!opened.ok) { tell(address, opened.error); continue; }
      const { daylight, palette } = opened.value;
      if (!daylight || !palette || !batch.names.length) {
        tell(address, { kind: 'part-not-in-yet', what: !daylight ? 'daylight' : 'keyed ground materials' });
        continue;
      }
      if (batch.missing) tell(address, { kind: 'part-not-in-yet', what: batch.missing });
      const sky = daylight(bands);
      if (!sky.ok) { tell(address, sky.error); continue; }
      const recipes = palette(batch.names);
      if (!recipes.ok) { tell(address, recipes.error); continue; }
      const deposits = opened.value.deposits?.(frame.scene.soil, batch, sky.value.radiusM, this.wake);
      if (deposits && !deposits.ok) tell(address, deposits.error);
      else if (deposits?.value) { this.waiting = true; coming.add(address); }
      const solids = new Map<number, SolidStage>();
      if (frame.surface?.hits && opened.value.rocks?.(frame.scene.soil, batch, this.wake, error => tell(address, error), solids)) this.waiting = true;
      this.soil.push({ index, batch, solids, sky: sky.value, ...recipes.value });
      this.covered.push(...batch.ranges);
    }
    if (reading && (!reading.soil || reading.soil.other)) for (const [i, item] of (reading.made ?? []).entries()) {
      const end = item.ends[0]!, range = { first, count: end - first };
      first = end;
      if (!range.count || item.level !== 'ground' || item.pendingGround || item.packed) continue;
      const parts = placeParts(item.address);
      if (!parts.ok || !parts.value.body) {
        if (item.level === 'ground') tell(item.address, { kind: 'part-not-in-yet', what: 'ground place key' });
        continue;
      }
      grounds.push({ address: item.address, range });
      const parent = item.page?.above;
      if (parent && parts.value.ground && parent.level < parts.value.ground.level)
        above.set(item.address, placeKey({ ...parts.value, ground: parent }));
      const address = placeKey(item.page ? { ...parts.value, ground: undefined } : parts.value);
      wanted.add(address);
      const opened = this.ask({ address, moment: reading.eye.time }, 'deposits');
      if (!opened) { this.waiting = true; coming.add(address); continue; }
      if (!opened.ok) { tell(address, opened.error); continue; }
      const cellM = reading.choices[i]!.distanceM / reading.eye.focalPx;
      const known = this.samples.get(item.address);
      if (known?.opened === opened && known.cellM === cellM && known.page === item.page &&
        known.patch.first === range.first && known.patch.count === range.count) {
        ready.push(known.patch);
        lit.add(item.address);
        continue;
      }
      const patch = patchPoints(frame, range, cellM, bands, opened.value.sample, item.page);
      if (patch.ok) {
        this.samples.set(item.address, { opened, cellM, page: item.page, patch: patch.value });
        ready.push(patch.value);
        lit.add(item.address);
      } else tell(item.address, patch.error);
    }
    for (const { address, range } of grounds) {
      let key: string | undefined = address;
      while (key && !lit.has(key)) key = above.get(key);
      if (key) this.covered.push(range);
    }
    if (this.soil.length > 0) this.covered.sort((a, b) => a.first - b.first);
    for (const address of this.places.keys()) if (!wanted.has(address)) this.places.delete(address);
    return ready;
  }

  destroy() {
    this.places.clear();
    this.samples.clear();
    for (const stop of this.stops) stop();
  }
}
