import type { Frame } from '../../../core/physics/frames/coordinates';
import type { Waters } from '../../../makers/land/waters/gives';
import type { Answer } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { readFace, Readings } from '../../../universe/address/readings';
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
  const pages = new WeakMap<Waters, WeakMap<GroundSamples, Answer<BedSample[]>>>();
  const readings = new Readings<Waters>({ face: 'waters', wake: () => host.wake(), read: (asked, watch) => readFace(host.take('waters'), asked, watch) });
  const selected: Column[] = [];
  const seen = new Set<string>();
  const waiting = new Set<string>();
  const faults = new Set<string>();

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
      const waters = readings.at({ address, moment: eye.time });
      if (!waters) { waiting.add(address); return; }
      if (!waters.ok) { faults.add(address + ' ' + answerWords(waters.error)); return; }
      let sampled = pages.get(waters.value);
      if (!sampled) pages.set(waters.value, sampled = new WeakMap());
      let samples = sampled.get(page);
      if (!samples) sampled.set(page, samples = bedTransmission(page, waters.value));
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
      readings.begin(active === 'thickness');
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
