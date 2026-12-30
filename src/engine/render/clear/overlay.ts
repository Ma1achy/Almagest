import type { Frame } from '../../../core/physics/frames/coordinates';
import { attemptAsync } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { Waters } from '../../../makers/land/waters/gives';
import type { Answer, AnswerFault, PlaceAsked } from '../../../universe/address/faces';
import { placeKey, placeParts, touches } from '../../../universe/address/place-key';
import { answerWords } from '../../simulate/settlements/face-fault';
import type { GroundSamples } from '../matter/gives';
import { bedTransmission, type BedSample } from './thickness';
import type { OpenWorld, WorldHost } from '../level/open-world';
import type { Cell, Extent, WorldLevel } from '../level/world';
import type { ClearViewMode } from './contract';

export type ClearDebugView = Exclude<ClearViewMode, 'light'>;

export function clearViewMode(system: string | undefined): ClearDebugView | undefined {
  const [prefix, name] = system?.split('/') ?? [];
  if (prefix !== 'clear') return;
  switch (name) {
    case 'order':
    case 'refraction':
    case 'thickness':
    case 'work':
      return name;
    default:
      return;
  }
}

interface Visit {
  asked: PlaceAsked;
  waters?: Answer<Waters>;
  pages: WeakMap<GroundSamples, Answer<BedSample[]>>;
}

interface Ground extends Cell {
  frame?: Frame;
  patch?: Extent;
}

interface Column extends Cell {
  frame: Frame;
  patch: Extent;
  samples: BedSample[];
}

export function openClearOverlay(host: WorldHost): OpenWorld {
  let active: ClearDebugView | undefined;
  const visits = new Map<string, Visit>();
  const selected: Column[] = [];
  const seen = new Set<string>();
  const waiting = new Set<string>();
  const faults = new Set<string>();
  let stop: (() => void) | undefined;

  async function read(visit: Visit) {
    const { address } = visit.asked;
    const result = await attemptAsync(async () => {
      const face = await host.take('waters');
      if (!face.ok) return face;
      if (!stop && visits.get(address) === visit) {
        stop = face.value.moved?.(moved => {
          for (const key of visits.keys()) if (touches(moved, key)) visits.delete(key);
          host.wake();
        });
      }
      return face.value.of(visit.asked);
    }, (why): AnswerFault => ({ kind: 'not-loaded', face: 'waters', why: String(why) }));
    if (visits.get(address) !== visit) return;
    visit.waters = result.ok ? result.value : result;
    host.wake();
  }

  const level: WorldLevel<Column, Ground> = {
    steady: true,
    *here(parent, eye) {
      if (active !== 'thickness') return;
      const page = parent.picturePage?.();
      const { frame, patch, pictureKey } = parent;
      if (!page || !frame || !patch || !pictureKey) return;
      const place = placeParts(pictureKey);
      if (!place.ok) { faults.add('Invalid ground address ' + place.error.key); return; }
      const { galaxy, star, body } = place.value;
      if (!body) return;
      const address = placeKey({ galaxy, star, body });
      seen.add(address);
      let visit = visits.get(address);
      if (!visit) {
        visit = { asked: { address, moment: eye.time }, pages: new WeakMap() };
        visits.set(address, visit);
        heard(read(visit), 'Read water column at ' + address);
      }
      if (!visit.waters) { waiting.add(address); return; }
      if (!visit.waters.ok) { faults.add(address + ' ' + answerWords(visit.waters.error)); return; }
      let samples = visit.pages.get(page);
      if (!samples) {
        samples = bedTransmission(page, visit.waters.value);
        visit.pages.set(page, samples);
      }
      if (!samples.ok) { faults.add(pictureKey + ' ' + answerWords(samples.error)); return; }
      if (samples.value.length) yield { address: placeKey({ ...place.value, thing: 'clear' }), frame, patch, samples: samples.value };
    },
    size: item => item.patch,
    children: () => [],
    flat: item => { selected.push(item); },
  };

  return {
    roots: ['clear'],
    begin(request) {
      active = clearViewMode(request.debug.system);
      for (const [address, visit] of visits) {
        if (active !== 'thickness' || request.time !== visit.asked.moment || !seen.has(address)) visits.delete(address);
      }
      if (active !== 'thickness') { stop?.(); stop = undefined; }
      seen.clear();
      selected.length = 0;
      waiting.clear();
      faults.clear();
      if (active && active !== 'thickness') faults.add('Clear ' + active + ' view is not in yet.');
    },
    levels: (): Readonly<Record<string, WorldLevel<Cell>>> => active ? { clear: level } : {},
    get faults() { return [...faults]; },
    get late() { return [...waiting]; },
    drawView(out, view) {
      if (view !== 'thickness') return;
      const previous = out.by;
      for (const { address, frame, samples } of selected) {
        out.by = address;
        const space = out.space(frame);
        for (const { pointM, colour, cellM } of samples) out.mark(space, ...pointM, colour, 1, 1, undefined, cellM);
      }
      out.by = previous;
    },
  };
}
