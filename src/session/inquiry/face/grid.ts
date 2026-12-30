import type { Value } from './leaves';

export interface Scale {
  readonly kind: 'ramp' | 'difference' | 'names';
  readonly unit: string;
  readonly least?: number;
  readonly most?: number;
  readonly legend: readonly { readonly colour: string; readonly means: string }[];
}
export interface Drawn { readonly rgba: Uint8Array<ArrayBuffer>; readonly width: number; readonly height: number; readonly scale: Scale }

type Rgb = readonly [number, number, number];
// source: OURS, dark blue to yellow keeps its order in grey and for the common colour blindnesses
const RAMP: readonly Rgb[] = [[20, 24, 82], [42, 92, 142], [33, 145, 140], [122, 209, 81], [253, 231, 37]];
// source: OURS, blue below no change, pale at no change, red above
const CHANGE: readonly Rgb[] = [[33, 82, 170], [130, 170, 220], [235, 235, 235], [230, 140, 120], [178, 34, 34]];
const NAMES: readonly Rgb[] = [[31, 119, 180], [255, 127, 14], [44, 160, 44], [214, 39, 40], [148, 103, 189], [140, 86, 75], [227, 119, 194], [188, 189, 34], [23, 190, 207], [160, 160, 160]];
const EMPTY: Rgb = [60, 0, 60];
const PIXELS_PER_SAMPLE = 8;

const hex = (c: Rgb) => '#' + c.map(x => x.toString(16).padStart(2, '0')).join('');
function along(stops: readonly Rgb[], share: number): Rgb {
  const at = Math.min(1, Math.max(0, share)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(at)), t = at - i;
  const mixed = (c: 0 | 1 | 2) => Math.round(stops[i]![c] * (1 - t) + stops[i + 1]![c] * t);
  return [mixed(0), mixed(1), mixed(2)];
}

export function drawGrid(values: readonly (Value | undefined)[], across: number, unit: string, change = false): Drawn {
  const numbers = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  let colour: (v: Value | undefined) => Rgb, scale: Scale;
  if (numbers.length) {
    let least = Infinity, most = -Infinity;
    for (const n of numbers) { least = Math.min(least, n); most = Math.max(most, n); }
    if (change) { most = Math.max(Math.abs(least), Math.abs(most)); least = -most; }
    const stops = change ? CHANGE : RAMP, span = most - least;
    colour = v => typeof v === 'number' && Number.isFinite(v) ? along(stops, span ? (v - least) / span : .5) : EMPTY;
    scale = { kind: change ? 'difference' : 'ramp', unit, least, most, legend: [0, .25, .5, .75, 1].map(share => ({ colour: hex(along(stops, share)), means: `${least + share * span} ${unit}`.trim() })) };
  } else {
    const names = [...new Set(values.filter(v => v !== undefined).map(String))].sort();
    colour = v => v === undefined ? EMPTY : NAMES[names.indexOf(String(v)) % NAMES.length]!;
    scale = { kind: 'names', unit, legend: names.map(name => ({ colour: hex(colour(name)), means: name })) };
  }
  const down = values.length / across, width = across * PIXELS_PER_SAMPLE, height = down * PIXELS_PER_SAMPLE;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = colour(values[Math.floor(y / PIXELS_PER_SAMPLE) * across + Math.floor(x / PIXELS_PER_SAMPLE)]);
    rgba.set([c[0], c[1], c[2], 255], (y * width + x) * 4);
  }
  return { rgba, width, height, scale };
}
