import type { Icon } from './dots';
import type { Digicam } from './digicam';
import { room, type Frame, type Laid, type Zone } from './paint';
import { GREEN, GREY, WHITE, measure, type Box, type Dots } from './screen';
import type { MapKind } from '../session/system-map';

export const MAP_KINDS: readonly MapKind[] = ['star', 'planet', 'moon', 'dwarf', 'comet', 'ship'];
export const KIND_ICON: Record<MapKind, Icon> = {
  star: 'kind-star',
  planet: 'kind-planet',
  moon: 'kind-moon',
  dwarf: 'kind-dwarf',
  comet: 'kind-comet',
  ship: 'kind-ship',
};
export const KIND_LABEL: Record<MapKind, string> = {
  star: 'Star',
  planet: 'Planet',
  moon: 'Moon',
  dwarf: 'Dwarf world',
  comet: 'Comet',
  ship: 'Ship',
};
export function drawKindIcon(d: Dots, kind: MapKind, x: number, y: number, c = WHITE) {
  const ox = kind === 'star' || kind === 'comet' ? 4 : 3, oy = kind === 'star' ? 4 : 3;
  d.icon(KIND_ICON[kind], Math.round(x) - ox, Math.round(y) - oy, c);
}

export function drawLegend(d: Dots, m: Digicam, f: Frame, taken: Box[], laid?: Laid) {
  if (!m.awake || m.journey?.list || m.page || m.measure) return;
  const lx = f.narrow ? 8 : 24, ly = 18, bw = measure('Legend') + 10;
  d.frame(lx, ly, bw, 13, m.mapLegend ? GREEN : GREY);
  d.text('Legend', lx + 5, ly + 3, m.mapLegend ? GREEN : WHITE);
  const btn: Zone = { id: 'map-legend', label: 'Legend', x: lx - 2, y: ly - 2, w: bw + 4, h: 17, on: m.mapLegend, act: () => { m.mapLegend = !m.mapLegend; m.sound('detent'); m.touch(); } };
  laid?.zones.push(btn); laid?.areas.push(room(btn));
  taken.push({ x: lx - 2, y: ly - 2, w: bw + 4, h: 17 });
  let x = lx + bw + 5;
  for (const [id, label] of [['find', 'Find'], ['places', 'Places'], ['measure', 'Measure']] as const) {
    const w = measure(label) + 10;
    d.text(label, x + 5, ly + 3, WHITE);
    const zone = { id: 'map-' + id + '-tool', label, x, y: ly - 6, w, h: 25, act: () => m.act(id) };
    taken.push(zone);
    laid?.zones.push(zone);
    laid?.areas.push(room(zone));
    x += w;
  }
  if (!m.mapLegend) return;
  const py = ly + 16, pw = 88, ph = MAP_KINDS.length * 13 + 8;
  d.frame(lx, py, pw, ph, GREY);
  MAP_KINDS.forEach((k, i) => {
    const ry = py + 5 + i * 13, col = WHITE;
    drawKindIcon(d, k, lx + 8, ry + 3, col);
    d.text(KIND_LABEL[k], lx + 19, ry, col);
  });
  const box = { x: lx, y: py, w: pw, h: ph };
  taken.push(box); laid?.areas.push(room(box));
  return room(box);
}

