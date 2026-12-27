import { spawn } from '../core/spawn';
import { phase, rate } from '../universe/clock';
import { phaseOf } from '../universe/systems/orbit';
import type { PageEngine as Engine } from './page-engine';
import type { MapPick } from './map-targets';
import { mapColours } from './map-colours';
import { projectPortrait, type Portrait, type PortraitJob, type SceneJob, type PortraitSize } from './map-portrait';
import { WHITE, type Dots } from './screen';
import { add, dot } from './travel';

interface Book {
  system: object;
  faces: Map<string, Portrait>;
  asked: Set<string>;
  worker?: Worker;
}

const books = new WeakMap<Engine, Book>();
function bookOf(e: Engine, system: object) {
  let book = books.get(e);
  if (book?.system !== system) {
    book?.worker?.terminate();
    books.set(e, book = { system, faces: new Map(), asked: new Set() });
  }
  return book;
}

export function keepPortrait(e: Engine, id: string, face: Portrait) {
  bookOf(e, (e.record ?? e.shownSystem)!).faces.set(id, face);
}

function portrait(e: Engine, p: MapPick, colour: number) {
  const system = e.record ?? e.shownSystem, id = p.id ?? p.ship?.id;
  if (!system || !id) return;
  const book = bookOf(e, system);
  if (!book.faces.has(id) && !book.asked.has(id) && typeof Worker !== 'undefined') {
    if (!book.worker) {
      const worker = book.worker = spawn('map portraits', () => new Worker(new URL('./map-portrait-worker.ts', import.meta.url), {type: 'module'}), () => {
        worker.terminate();
        book.worker = undefined;
        book.asked.clear();
      });
      worker.onmessage = ({data}: MessageEvent<{id: string; face: Portrait}>) => {
        if (system !== (e.record ?? e.shownSystem)) return;
        keepPortrait(e, data.id, data.face);
        e.onChange();
      };
    }
    const b = e.drawnSphere(id);
    if (e.record) book.worker.postMessage({system: e.record, id, ship: p.ship, colour} satisfies PortraitJob);
    else if (b) {
      const {radiusM, temperatureK, land, spin, planet, albedo, reflects, ring} = b;
      book.worker.postMessage({id, colour, sphere: {id, radiusM, temperatureK, land, spin, planet, albedo, reflects, ring}} satisfies SceneJob);
    }
    book.asked.add(id);
  }
  return book.faces.get(id);
}

function lightDirection(e: Engine, p: MapPick) {
  const at = e.pickPoint(p);
  if (!at) return 0;
  let angle = 0, brightest = 0;
  for (const sun of e.shownSystem?.spheres ?? []) {
    if (sun.albedo !== undefined || sun.id === p.id) continue;
    // source: Stefan-Boltzmann luminosity and inverse square illumination, common factors cancelled
    const to = add(sun.position, at, -1), flux = sun.radiusM ** 2 * sun.temperatureK ** 4 / dot(to, to);
    if (flux > brightest) {
      const axes = e.axes();
      brightest = flux;
      angle = Math.atan2(dot(to, axes[1]), dot(to, axes[0]));
    }
  }
  return (Math.round(angle * 8 / Math.PI) + 16) % 16;
}

const previews = new WeakMap<Portrait, { key: number; dots: Uint32Array }>();
export function portraitPixels(face: Portrait, size: PortraitSize, direction: number, turn: number) {
  const tiles = face.tiles.get(size);
  if (tiles) return tiles[direction % tiles.length]!;
  const step = Math.round(turn * 128), key = step * 16 + direction;
  const last = previews.get(face);
  if (last?.key === key) return last.dots;
  const dots = projectPortrait(face, size, direction, step / 128);
  previews.set(face, {key, dots});
  return dots;
}

export function drawPortrait(d: Dots, e: Engine, p: MapPick, x: number, y: number, size: PortraitSize) {
  const colour = mapColours(e).get(p.id ?? p.ship?.id ?? '') ?? WHITE;
  const face = portrait(e, p, colour);
  if (!face) {
    const radius = Math.floor(size / 3);
    for (let j = -radius; j <= radius; j++) {
      const half = Math.floor(Math.sqrt(radius ** 2 - j ** 2));
      d.rect(x - half, y + j, 2 * half + 1, 1, colour);
    }
    return;
  }
  const b = face.body, now = e.session.shownTime ?? e.session.clock.now;
  const turn = size !== 64 || !b ? 0 : b.locked && b.orbit ? phaseOf(e.record!, b.id, b.orbit, now) + .5
    : b.turn + (b.day ? phase(now, rate(b.day)) : 0);
  const pixels = portraitPixels(face, size, b && b.kind !== 'star' ? lightDirection(e, p) : 0, turn);
  const left = Math.round(x) - (size >> 1), top = Math.round(y) - (size >> 1);
  for (let i = 0; i < pixels.length; i++) if (pixels[i]) d.dot(left + i % size, top + Math.floor(i / size), pixels[i]!);
}
