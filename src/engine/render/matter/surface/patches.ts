import { add, scale, unit } from '../../../../core/math/vec';
import { positionAt, separationPc } from '../../../../core/physics/frames/coordinates';
import { heard } from '../../../../core/workers/spawn';
import { attemptAsync, failed, succeeded } from '../../../../core/result';
import type { Answer, AnswerFault, PlaceAsked } from '../../../../universe/address/faces';
import { placeKey, placeParts, touches } from '../../../../universe/address/place-key';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { FlatFrame } from '../../frame/hosts';
import { vertexAt } from './vertex';
import { atPlace, type SurfaceFaces, type SurfacePoint } from './answers';

export interface SurfaceRange { first: number; count: number }
interface Ready extends SurfaceRange { points: SurfacePoint[] }
type Opened = Awaited<ReturnType<typeof atPlace>>;
interface Entry { moment: PlaceAsked['moment']; opened?: Opened }

function patchPoints(frame: FlatFrame, range: SurfaceRange, cellM: number, bands: Bands, sample: Extract<Opened, { ok: true }>['value']): Answer<Ready> {
  const { floats, words, stride } = frame.scene.patches;
  const point = (i: number) => vertexAt(floats, i * stride);
  const points: SurfacePoint[] = [];
  for (let i = range.first; i < range.first + range.count; i += 3) {
    const space = frame.scene.spaces[words[i * stride + 7]!];
    if (!space) return failed({ kind: 'part-not-in-yet', what: 'surface coordinate frame' });
    const centre = scale(add(add(point(i), point(i + 1)), point(i + 2)), 1 / 3);
    const origin = positionAt(space.frame, [0, 0, 0]);
    const centrePc = separationPc(origin, positionAt(space.frame, centre, space.cell));
    const answer = sample({ direction: unit(centrePc), cellM }, bands);
    if (!answer.ok) return answer;
    points.push(answer.value);
  }
  return succeeded({ ...range, points });
}

export class SurfacePatches {
  private readonly places = new Map<string, Entry>();
  private readonly stops: (() => void)[] = [];
  constructor(private readonly faces: SurfaceFaces, private readonly wake: () => void) {
    for (const face of Object.values(faces)) {
      const stop = face.moved?.(moved => {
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

  private ask(asked: PlaceAsked) {
    const { address, moment } = asked, known = this.places.get(address);
    if (known?.moment === moment) return known.opened;
    const entry: Entry = { moment };
    this.places.set(address, entry);
    heard(this.open(asked, entry), 'Could not open the surface at ' + address);
  }

  private async open(asked: PlaceAsked, entry: Entry) {
    const answer = await attemptAsync(() => atPlace(this.faces, asked),
      cause => ({ kind: 'not-loaded', face: 'surface', why: String(cause) } as const));
    if (this.places.get(asked.address) !== entry) return;
    entry.opened = answer.ok ? answer.value : answer;
    this.wake();
  }

  collect(frame: FlatFrame, bands: Bands, tell: (address: string, error: AnswerFault) => void) {
    const reading = frame.reading, wanted = new Set<string>(), ready: Ready[] = [];
    let first = 0;
    if (reading) for (const [i, item] of (reading.made ?? []).entries()) {
      const end = item.ends[0]!, range = { first, count: end - first };
      first = end;
      if (!range.count) continue;
      const parts = placeParts(item.address);
      if (!parts.ok || !parts.value.body) {
        if (item.level === 'ground') tell(item.address, { kind: 'part-not-in-yet', what: 'ground place key' });
        continue;
      }
      const address = placeKey(parts.value);
      wanted.add(address);
      const opened = this.ask({ address, moment: reading.eye.time });
      if (!opened) continue;
      if (!opened.ok) { tell(address, opened.error); continue; }
      const cellM = reading.choices[i]!.distanceM / reading.eye.focalPx;
      const patch = patchPoints(frame, range, cellM, bands, opened.value);
      if (patch.ok) ready.push(patch.value);
      else tell(address, patch.error);
    }
    for (const address of this.places.keys()) if (!wanted.has(address)) this.places.delete(address);
    return ready;
  }

  destroy() {
    this.places.clear();
    for (const stop of this.stops) stop();
  }
}
