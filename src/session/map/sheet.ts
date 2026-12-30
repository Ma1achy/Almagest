import { succeeded, type Result } from '../../core/result';
import type { Vector3 } from '../../core/physics/light/sunlight';
import { arrows, coloursOf, flat, lay, marks, pointOf, valueAt } from '../../kinds/land/planet/maps/projection';
import type { WorldMap } from '../../kinds/land/planet/maps/record';
import type { FaceRoom, VerbFault } from '../plug/contract';

// source: Almagest map brief, 960 by at least 600 pixels with a key and labels.
const WIDTH = 960, MAP_HEIGHT = WIDTH / 2, HEIGHT = 624;
const INK = 0xfffbf9f1;
const BOUNDARIES = [0xff38d6ff, 0xff4040ed, 0xffff9f45, 0xff82e4ff, 0xff6a9eff, 0xff62e5ff];
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const number = (value: number) => Number(value.toPrecision(4)).toString();
const colour = (value: readonly number[]) => '#' + value.map(channel => Math.round(channel * 255).toString(16).padStart(2, '0')).join('');

export interface MapPin { readonly latitudeDeg: number; readonly longitudeDeg: number; readonly label: string }

export async function mapSheet(room: Pick<FaceRoom, 'png'>, map: WorldMap, options: {
  readonly title: string;
  readonly coast?: (direction: Vector3) => boolean;
  readonly overlay?: WorldMap;
  readonly pin?: MapPin;
  readonly before?: WorldMap;
}): Promise<Result<{ readonly width: number; readonly height: number; readonly svg: string }, VerbFault>> {
  const { title, coast, overlay, pin, before } = options;
  const panels = before ? [map, before] : [map];
  const panelWidth = WIDTH / panels.length, panelHeight = MAP_HEIGHT / panels.length;
  const layers: string[] = [];
  for (const [i, panel] of panels.entries()) {
    const raster = flat(panel, panelWidth, panelHeight, panel === map ? coast : undefined);
    if (panel === map && overlay?.courses) lay(overlay, panelWidth, panelHeight, raster, INK);
    marks(panel, panel.along?.first ?? 0, 0, BOUNDARIES, 0xff1a1410, panelWidth, panelHeight,
      (x, y, value) => { raster[y * panelWidth + x] = value; });
    const rgba = new Uint8Array(raster.length * 4);
    for (const [index, pixel] of raster.entries()) {
      for (let channel = 0; channel < 4; channel++) rgba[4 * index + channel] = pixel >>> (8 * channel) & 255;
    }
    const png = await room.png(panelWidth, panelHeight, rgba);
    if (!png.ok) return png;
    const left = i * panelWidth;
    layers.push(`<image x="${left}" y="64" width="${panelWidth}" height="${panelHeight}" href="data:image/png;base64,${png.value}"/>`);
    const arrowMaps = panel === map && overlay?.way ? [panel, overlay] : [panel];
    for (const data of arrowMaps) for (const { from, to } of arrows(data, 30, 0.026)) {
      layers.push(`<line x1="${left + from[0] * panelWidth}" y1="${64 + from[1] * panelHeight}" x2="${left + to[0] * panelWidth}" y2="${64 + to[1] * panelHeight}" stroke="#fff" marker-end="url(#tip)"/>`);
    }
    if (before) layers.push(`<text x="${left + 24}" y="54">${esc(panel === map ? 'Now' : panel.name)}</text>`);
  }
  if (pin) {
    const [x, y] = pointOf(pin.latitudeDeg, pin.longitudeDeg);
    layers.push(`<circle cx="${x * panelWidth}" cy="${64 + y * panelHeight}" r="5" stroke="white" stroke-width="2" fill="#111"/>`);
    layers.push(`<text x="24" y="${88 + panelHeight}">${esc(pin.label)}</text>`);
  }
  if (map.annulus) {
    const { innerM, outerM } = map.annulus;
    layers.push(`<text x="24" y="54">Radius from ${number(outerM)} m at the top to ${number(innerM)} m at the bottom</text>`);
    layers.push(`<text x="24" y="${88 + panelHeight}">Angle −180°</text><text x="936" y="${88 + panelHeight}" text-anchor="end">180°</text>`);
  }
  const { scale } = map;
  const colours = coloursOf(scale);
  const keyY = 108 + panelHeight;
  if (scale.of === 'kinds') {
    for (const [i, name] of scale.names.entries()) {
      const x = 24 + i % 4 * 228, y = keyY + Math.floor(i / 4) * 22;
      layers.push(`<rect x="${x}" y="${y}" width="14" height="14" fill="${colour(colours[i]!)}"/>`);
      layers.push(`<text x="${x + 20}" y="${y + 12}">${esc(name)}</text>`);
    }
  } else if (colours.length) {
    const span = WIDTH - 48;
    colours.forEach((c, i) => layers.push(`<rect x="${24 + i * span / colours.length}" y="${keyY}" width="${span / colours.length + 0.5}" height="12" fill="${colour(c)}"/>`));
    if (scale.of !== 'regions') for (const [i, share] of [0, 0.5, 1].entries()) {
      layers.push(`<text x="${24 + share * span}" y="${keyY + 30}" text-anchor="${['start', 'middle', 'end'][i]}">${esc(`${number(valueAt(scale, share))} ${map.unit}`)}</text>`);
    }
  }
  const height = scale.of === 'kinds' ? Math.max(HEIGHT, keyY + Math.ceil(scale.names.length / 4) * 22 + 16) : HEIGHT + 4;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="sans-serif" font-size="14" fill="#f9f9f9"><defs><marker id="tip" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0 0L5 2.5L0 5Z" fill="white"/></marker></defs><rect width="100%" height="100%" fill="#171c25"/><text x="24" y="34" font-size="22">${esc(title)}</text>${layers.join('')}</svg>`;
  return succeeded({ width: WIDTH, height, svg });
}
