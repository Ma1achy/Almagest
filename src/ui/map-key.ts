import type { Icon } from './dots';
import type { Digicam } from './digicam';
import { room, type Frame, type Laid, type Zone } from './paint';
import { BLACK, GREEN, GREY, WHITE, ink, measure, type Box, type Dots } from './screen';
import type { MapKind } from '../session/system-map';

export const MAP_KINDS: readonly MapKind[] = ['star', 'planet', 'moon', 'dwarf', 'comet', 'ship'];
export const KIND_HEX: Record<MapKind, string> = {
  star: '#ffc94a',
  planet: '#7fe0ff',
  moon: '#c3cbc8',
  dwarf: '#c9a6ff',
  comet: '#ff8a5c',
  ship: '#ffffff',
};
export const KIND_COLOR: Record<MapKind, number> = {
  star: ink(KIND_HEX.star),
  planet: ink(KIND_HEX.planet),
  moon: ink(KIND_HEX.moon),
  dwarf: ink(KIND_HEX.dwarf),
  comet: ink(KIND_HEX.comet),
  ship: WHITE,
};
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
/** Eight opacity steps from oldest past (0.24 at antipode) up to 1.0 right behind the body. */
const FADE_STEPS = 8;
export const KIND_FADE: Record<MapKind, readonly number[]> = Object.fromEntries(
  MAP_KINDS.map(k => [k, Array.from({ length: FADE_STEPS }, (_, i) => ink(KIND_HEX[k], .24 + .76 * (i / (FADE_STEPS - 1))))]),
) as unknown as Record<MapKind, readonly number[]>;

export function drawKindIcon(d: Dots, kind: MapKind, x: number, y: number, c = KIND_COLOR[kind]) {
  const ox = kind === 'star' || kind === 'comet' ? 4 : 3, oy = kind === 'star' ? 4 : 3;
  d.icon(KIND_ICON[kind], Math.round(x) - ox, Math.round(y) - oy, c);
}

export function drawLegend(d: Dots, m: Digicam, f: Frame, taken: Box[], laid?: Laid) {
  if (!m.awake || m.journey?.list) return;
  const lx = f.narrow ? 8 : 24, ly = 18, bw = measure('Legend') + 10;
  d.rect(lx, ly, bw, 13, BLACK);
  d.frame(lx, ly, bw, 13, m.mapLegend ? GREEN : GREY);
  d.text('Legend', lx + 5, ly + 3, m.mapLegend ? GREEN : WHITE);
  const btn: Zone = { id: 'map-legend', label: 'Legend', x: lx - 2, y: ly - 2, w: bw + 4, h: 17, on: m.mapLegend, act: () => { m.mapLegend = !m.mapLegend; m.sound('detent'); m.touch(); } };
  laid?.zones.push(btn); laid?.areas.push(room(btn));
  taken.push({ x: lx - 2, y: ly - 2, w: bw + 4, h: 17 });
  if (!m.mapLegend) return;
  const py = ly + 16, pw = 114, ph = MAP_KINDS.length * 13 + 8;
  d.rect(lx, py, pw, ph, BLACK);
  d.frame(lx, py, pw, ph, GREY);
  MAP_KINDS.forEach((k, i) => {
    const ry = py + 5 + i * 13, col = KIND_COLOR[k];
    drawKindIcon(d, k, lx + 8, ry + 3, col);
    d.line(lx + 16, ry + 3, lx + 23, ry + 3, col);
    d.dot(lx + 26, ry + 3, col);
    d.dot(lx + 29, ry + 3, col);
    d.text(KIND_LABEL[k], lx + 35, ry, col);
  });
  const box = { x: lx, y: py, w: pw, h: ph };
  taken.push(box); laid?.areas.push(room(box));
  return room(box);
}

