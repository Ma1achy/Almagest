export const RIBBON_SEG_WORDS = 12, CAPSULE_WORDS = 8;
export type AtlasName = 'dots' | 'pieces' | 'knots' | 'stars' | 'fgstars' | 'cores';
export interface Instance { x: number; y: number; layer: number; alpha: number; m: readonly [number, number, number, number] }
interface LayerBase { gain: number; svgLayer?: 'background' | 'drawings' | 'arms' | 'dust' | 'cores' | 'knots' | 'dots' | 'stars' }
export interface SpriteLayer extends LayerBase { kind: 'sprites'; atlas: AtlasName; instances: readonly Instance[] }
export interface RibbonLayer extends LayerBase { kind: 'ribbons'; atlas: 'strokes'; segs: Float32Array; segsU: Uint32Array; count: number }
export interface CapsuleLayer extends LayerBase { kind: 'capsules'; caps: Float32Array; count: number }

export const SVG_LAYERS = [
  'background',
  'drawings',
  'arms',
  'dust',
  'cores',
  'knots',
  'dots',
  'stars',
] as const;
export type SvgLayerName = (typeof SVG_LAYERS)[number];

export const SVG_LAYER_LABELS: Record<SvgLayerName, string> = {
  background: 'background: deep field and foreground stars',
  drawings: 'hand-drawn parts',
  arms: 'arm strokes',
  dust: 'dust lanes',
  cores: 'cores',
  knots: 'knots',
  dots: 'dots',
  stars: 'drawn stars',
};

export type ExportLayer =
  | SpriteLayer
  | RibbonLayer
  | (CapsuleLayer & {
      hatch: number;
      roles?: Uint8Array;
    });

export interface SvgOptions {
  seed: number;
  dotSize: ArrayLike<number>;
  strokes?: { thick: ArrayLike<number>; h: number };
}

export interface SvgResult {
  svg: string;
  counts: Record<SvgLayerName, number>;
}

const INK = '#1d1b19';
const f = (v: number): number => Math.round(v * 100) / 100;
const inside = (x: number, y: number): boolean => x > -20 && x < 820 && y > -20 && y < 820;

export interface Path {
  pts: [number, number][];
  w: number;
  group: number;
}

export function chain(
  n: number,
  seg: (i: number) => [number, number, number, number, number],
  eps = 0.02,
  group: (i: number) => number = () => 0,
): Path[] {
  const out: Path[] = [];
  let cur: Path | null = null;
  let wsum = 0;
  const close = () => {
    if (cur) cur.w = wsum / Math.max(1, cur.pts.length - 1);
    cur = null;
    wsum = 0;
  };
  let px = NaN;
  let py = NaN;
  for (let i = 0; i < n; i++) {
    const [ax, ay, bx, by, w] = seg(i);
    if (![ax, ay, bx, by].every(Number.isFinite)) {
      close();
      px = py = NaN;
      continue;
    }
    if (!cur || Math.abs(ax - px) > eps || Math.abs(ay - py) > eps || group(i) !== cur.group) {
      close();
      cur = { pts: [[ax, ay]], w: 0, group: group(i) };
      out.push(cur);
    }
    cur.pts.push([bx, by]);
    wsum += w;
    px = bx;
    py = by;
  }
  close();
  return out;
}

export function ribbonPaths(l: RibbonLayer, strokes?: SvgOptions['strokes']): Path[] {
  const s = l.segs;
  return chain(l.count, (i) => {
    const o = i * RIBBON_SEG_WORDS;
    const g = (k: number) => s[o + k] ?? 0;
    const quad = (Math.hypot(g(0) - g(2), g(1) - g(3)) + Math.hypot(g(4) - g(6), g(5) - g(7))) / 2;
    const thick = strokes ? (strokes.thick[l.segsU[o + 10] ?? 0] ?? strokes.h) : 1;
    const width = strokes ? (quad * thick) / strokes.h : quad;
    return [(g(0) + g(2)) / 2, (g(1) + g(3)) / 2, (g(4) + g(6)) / 2, (g(5) + g(7)) / 2, width];
  });
}

export function capsulePaths(
  caps: Float32Array,
  from: number,
  to: number,
  roles?: Uint8Array,
): Path[] {
  return chain(
    to - from,
    (i) => {
      const o = (from + i) * CAPSULE_WORDS;
      const g = (k: number) => caps[o + k] ?? 0;
      return [g(0), g(1), g(2), g(3), g(4) * 2];
    },
    0.02,
    (i) => roles?.[from + i] ?? 1,
  );
}

const rays = (x: number, y: number, a: number, ang: number, n: number, frac: number): string => {
  let d = '';
  for (let k = 0; k < n; k++) {
    const t = ang + ((k * Math.PI) / n) * 2;
    const L = a * (k % 2 && frac ? frac : 1);
    d += `M${String(f(x))} ${String(f(y))} L${String(f(x + Math.cos(t) * L))} ${String(f(y + Math.sin(t) * L))} `;
  }
  return d;
};

const pathD = (pts: [number, number][]): string =>
  'M' + pts.map((p) => `${String(f(p[0]))} ${String(f(p[1]))}`).join(' L');

export function spriteLayerOf(l: SpriteLayer): SvgLayerName | null {
  if (l.svgLayer) return l.svgLayer;
  const by: Partial<Record<AtlasName, SvgLayerName>> = {
    dots: 'dots',
    pieces: 'arms',
    knots: 'knots',
    stars: 'stars',
    fgstars: 'background',
    cores: 'cores',
  };
  return by[l.atlas] ?? null;
}

export function buildSvg(layers: readonly ExportLayer[], opts: SvgOptions): SvgResult {
  const out: Record<SvgLayerName, string[]> = {
    background: [],
    drawings: [],
    arms: [],
    dust: [],
    cores: [],
    knots: [],
    dots: [],
    stars: [],
  };
  const addPaths = (layer: SvgLayerName, paths: Path[]) => {
    for (const p of paths) {
      const pts = p.pts.filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]));
      if (pts.length < 2 || !pts.some((q) => inside(q[0], q[1]))) continue;
      out[layer].push(`<path d="${pathD(pts)}" stroke-width="${String(f(p.w))}"/>`);
    }
  };
  for (const l of layers) {
    if (l.kind === 'ribbons')
      addPaths(
        l.svgLayer ?? 'arms',
        ribbonPaths(l, opts.strokes).map((p) => ({ ...p, w: Math.max(0.8, p.w) })),
      );
    else if (l.kind === 'capsules' && l.svgLayer)
      addPaths(l.svgLayer, capsulePaths(l.caps, 0, l.count).map(minWidth));
    else if (l.kind === 'capsules') {
      const h = Math.min(l.hatch, l.count);
      addPaths('dust', capsulePaths(l.caps, 0, h).map(minWidth));
      for (const p of capsulePaths(l.caps, h, l.count, l.roles))
        addPaths(SVG_LAYERS[p.group] ?? 'drawings', [minWidth(p)]);
    }
  }
  for (const l of layers) {
    if (l.kind !== 'sprites') continue;
    const layer = spriteLayerOf(l);
    if (!layer) continue;
    for (const s of l.instances) sprite(out, layer, l.atlas, s, opts);
  }
  const counts = Object.fromEntries(SVG_LAYERS.map((k) => [k, out[k].length])) as Record<
    SvgLayerName,
    number
  >;
  const svg = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="0 0 800 800" width="200mm" height="200mm">',
    `<title>A galaxy, drawn by hand · Almagest · seed ${String(opts.seed)}</title>`,
    `<g fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">`,
    ...SVG_LAYERS.filter((k) => out[k].length).map(
      (k) =>
        `<g id="${k}" inkscape:groupmode="layer" inkscape:label="${SVG_LAYER_LABELS[k]}">${out[k].join('')}</g>`,
    ),
    '</g></svg>',
  ].join('\n');
  return { svg, counts };
}

const minWidth = (p: Path): Path => ({ ...p, w: Math.max(0.6, p.w) });

function sprite(
  out: Record<SvgLayerName, string[]>,
  layer: SvgLayerName,
  atlas: AtlasName,
  s: Instance,
  opts: SvgOptions,
): void {
  const { x, y, layer: tile, m } = s;
  if (!inside(x, y)) return;
  const sx = Math.hypot(m[0], m[1]);
  const sy = Math.hypot(m[2], m[3]);
  const ang = Math.atan2(m[1], m[0]);
  const circle = (r: number) =>
    `<circle cx="${String(f(x))}" cy="${String(f(y))}" r="${String(f(r))}" fill="${INK}" stroke="none"/>`;
  if (atlas === 'dots') {
    const size = opts.dotSize[tile] || 8;
    out[layer].push(circle(Math.max(0.35, (sx * size) / 80)));
  } else if (atlas === 'pieces') out[layer].push(circle(Math.max(0.35, sx * 0.14)));
  else if (atlas === 'knots') out[layer].push(circle(Math.max(0.5, sx * 0.24)));
  else if (atlas === 'stars')
    out[layer].push(`<path d="${rays(x, y, sx * 0.42, ang, 4, 0)}" stroke-width="0.9"/>`);
  else if (atlas === 'fgstars')
    out[layer].push(`<path d="${rays(x, y, sx * 0.46, ang, 8, 0.5)}" stroke-width="0.9"/>`);
  else if (atlas === 'cores') {
    const rx = sx * 0.3;
    const ry = sy * 0.3;
    let g = `<g transform="translate(${String(f(x))} ${String(f(y))}) rotate(${String(f((ang * 180) / Math.PI))})">`;
    const rmax = Math.max(rx, ry);
    for (let k = 1; k <= Math.ceil(rmax / 0.9); k++) {
      const fr = (k * 0.9) / rmax;
      g += `<ellipse rx="${String(f(rx * fr))}" ry="${String(f(ry * fr))}" stroke-width="0.9"/>`;
    }
    out[layer].push(g + '</g>');
  }
}
