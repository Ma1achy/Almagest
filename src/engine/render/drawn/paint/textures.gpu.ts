import { dotSheet } from './dots';
import type { drawings } from './resources';
import { succeeded } from '../../../../core/result';
import type { HandData } from '../placement/grow';
import type { Stamp } from '../lines/galaxy/placed';
import type { FirstSheets } from '../lines/galaxy/scene';
import { firstDots } from '../lines/dots';
import { toothOf } from '../marks/paper';
import { DRAWN } from '../records';

interface SheetMeta { w: number; h: number; cols: number; n: number }
type Pictures = Extract<Awaited<ReturnType<typeof drawings>>, { ok: true }>['value'];

export interface Art {
  dots: GPUTexture;
  stars: GPUTexture;
  paper: GPUTexture;
  strokes?: GPUTexture;
  pieces?: GPUTexture;
  stamps?: Record<Exclude<Stamp['sheet'], 'pieces'>, GPUTexture>;
  sheets: FirstSheets;
  fill: number[];
  hand: HandData;
  count: [number, number];
}

function textureArray(device: GPUDevice, img: ImageData, m: SheetMeta, most: number, deep = Math.floor(Math.log2(Math.min(m.w, m.h)))) {
  const n = Math.min(m.n, most),
    levels = deep,
    t = device.createTexture({ label: 'drawn marks', size: [m.w, m.h, n], format: 'r8unorm', mipLevelCount: levels, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  for (let i = 0; i < n; i++) {
    let w = m.w, h = m.h, a = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = img.data[4 * ((Math.floor(i / m.cols) * h + y) * img.width + i % m.cols * w + x)]!;
    for (let l = 0; l < levels; l++) {
      device.queue.writeTexture({ texture: t, mipLevel: l, origin: [0, 0, i] }, a, { bytesPerRow: w }, [w, h, 1]);
      const W = w >> 1, H = h >> 1, b = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = 2 * y * w + 2 * x;
      b[y * W + x] = (a[o]! + a[o + 1]! + a[o + w]! + a[o + w + 1]! + 2) >> 2; }
      a = b;
      w = W;
      h = H;
    }
  }
  return [t, n] as const;
}

export function uploadStrokes(device: GPUDevice, a: Art, images: ImageData[]) {
  const [img, beads, dots, knots, cores, sparks] = images as [ImageData, ImageData, ImageData, ImageData, ImageData, ImageData];
  const m = a.sheets.strokes;
  a.strokes = textureArray(device, img, { w: m.w, h: m.h, cols: 1, n: m.kind.length }, m.kind.length)[0];
  const whole = (p: ImageData) => textureArray(device, p, { w: p.width, h: p.height, cols: 1, n: 1 }, 1, 5)[0];
  a.pieces = whole(beads);
  a.stamps = { dots: whole(dots), knots: whole(knots), cores: whole(cores), sparks: whole(sparks) };
}

export function uploadArt(device: GPUDevice, pictures: Pictures) {
  const [dots, stars, paper] = pictures.images as [ImageData, ImageData, ImageData];
  const [metadata, sm, lm, pens, cores, sketches, hand] = pictures.data;
  const dotsInfo = dotSheet(metadata);
  if (!dotsInfo.ok) return dotsInfo;
  const dm = dotsInfo.value;
  const array = (img: ImageData, m: SheetMeta, most: number) => textureArray(device, img, m, most);
  const [dt, dn] = array(dots, dm, DRAWN.layers),
    [st, sn] = array(stars, sm, DRAWN.stars),
    tooth = toothOf(paper.width, 3);
  for (let i = 0; i < tooth.length; i++) paper.data[4 * i + 3] = Math.round(255 * tooth[i]!);
  const pt = device.createTexture({
    label: 'drawn paper',
    size: [paper.width, paper.height],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture: pt }, paper.data, { bytesPerRow: 4 * paper.width }, [paper.width, paper.height]);
  return succeeded<Art>({
    dots: dt,
    stars: st,
    paper: pt,
    sheets: { strokes: lm, penlines: pens, cores, sketches, dots: firstDots(dm) },
    fill: dm.extent.slice(0, dn).map((e, i) => Math.min(1, e * 4 * dm.scale[i]! / dm.w)),
    hand,
    count: [dn, sn] });
}
