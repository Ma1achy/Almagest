import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, cpus } from 'node:os';
import { basename, join } from 'node:path';
import { groundConeCode, groundTraceCode } from './shader';
import { packGroundUniform, type GroundCamera, type GroundDebugView, type GroundWorldRecord } from './records';
import type { PackedAtlas } from './bounds';
import { decodeRgbaBytes, summarizeGroundCounts, type GroundCounts } from './counts';
import { readPng, writePng } from '../../../../../tools/cli/png.mjs';

const naga = [process.env.NAGA, join(homedir(), '.cargo/bin/naga')].find(p => p && existsSync(p));
const clang = ['/usr/bin/clang++', '/usr/local/bin/clang++'].find(existsSync);
const HEAD = join(import.meta.dirname, '../../../helpers/native/metal.h');
const PACKED = join(import.meta.dirname, '../../../helpers/native/packed.h');

export const nativeGroundReady = !!naga && !!clang;

const decimal = /(?<![\w.])(\d+\.\d*(?:e[-+]?\d+)?|\d+e[-+]?\d+)(?![\w.])/g;

// source: 5x7 uppercase ASCII bitmap font for on-image OLD/REAL/NEW comparison labels
const GLYPHS: Readonly<Record<string, readonly number[]>> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x12, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  '0': [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  '1': [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  '2': [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  '3': [0x1e, 0x01, 0x01, 0x0e, 0x01, 0x01, 0x1e],
  '4': [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  '5': [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  '6': [0x0e, 0x10, 0x1e, 0x11, 0x11, 0x11, 0x0e],
  '7': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  '8': [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  '9': [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ':': [0x00, 0x04, 0x04, 0x00, 0x04, 0x04, 0x00],
  '-': [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  '_': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1f],
  '.': [0x00, 0x00, 0x00, 0x00, 0x00, 0x06, 0x06],
  '/': [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  ' ': [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
};

export function stampLabel(
  canvas: Uint8Array,
  canvasW: number,
  canvasH: number,
  ox: number,
  oy: number,
  text: string,
  scale = 2,
): void {
  const upper = text.toUpperCase();
  const pad = 4 * scale;
  const charW = 6 * scale;
  const charH = 7 * scale;
  const boxW = Math.min(canvasW - ox, upper.length * charW + pad * 2);
  const boxH = Math.min(canvasH - oy, charH + pad * 2);
  for (let y = oy; y < oy + boxH; y++) {
    for (let x = ox; x < ox + boxW; x++) {
      const o = (y * canvasW + x) * 4;
      canvas[o] = Math.round(canvas[o]! * 0.25);
      canvas[o + 1] = Math.round(canvas[o + 1]! * 0.25);
      canvas[o + 2] = Math.round(canvas[o + 2]! * 0.25);
      canvas[o + 3] = 255;
    }
  }
  for (let idx = 0; idx < upper.length; idx++) {
    const rows = GLYPHS[upper[idx]!] ?? GLYPHS[' ']!;
    const cx = ox + pad + idx * charW;
    const cy = oy + pad;
    for (let r = 0; r < 7; r++) {
      const bits = rows[r]!;
      for (let c = 0; c < 5; c++) {
        if ((bits & (1 << (4 - c))) === 0) continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const px = cx + c * scale + sx;
            const py = cy + r * scale + sy;
            if (px < 0 || py < 0 || px >= canvasW || py >= canvasH) continue;
            const o = (py * canvasW + px) * 4;
            canvas[o] = 248;
            canvas[o + 1] = 248;
            canvas[o + 2] = 248;
            canvas[o + 3] = 255;
          }
        }
      }
    }
  }
}

function readAnyImage(path: string, targetW: number, targetH: number): Uint8Array {
  if (path.toLowerCase().endsWith('.png')) {
    const img = readPng(path);
    return resizeRgba(img.data, img.w, img.h, img.ch, targetW, targetH);
  }
  if (existsSync('/usr/bin/sips')) {
    const tmp = join(tmpdir(), `almagest-img-${createHash('sha1').update(path).digest('hex').slice(0, 12)}.png`);
    if (!existsSync(tmp)) {
      execFileSync('/usr/bin/sips', ['-s', 'format', 'png', path, '--out', tmp], { stdio: 'ignore' });
    }
    const img = readPng(tmp);
    return resizeRgba(img.data, img.w, img.h, img.ch, targetW, targetH);
  }
  const py = `import sys; from PIL import Image; im = Image.open(sys.argv[1]).convert('RGBA').resize((int(sys.argv[2]), int(sys.argv[3])), Image.Resampling.LANCZOS); sys.stdout.buffer.write(im.tobytes())`;
  const buf = execFileSync('python3', ['-c', py, path, String(targetW), String(targetH)], { maxBuffer: targetW * targetH * 4 + 1024 });
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function compileCompute(code: string, label: string): string {
  const cacheDir = join(tmpdir(), 'almagest-ground-native');
  const key = createHash('sha256')
    .update(label)
    .update(code)
    .update(readFileSync(HEAD))
    .update(readFileSync(PACKED))
    .digest('hex')
    .slice(0, 16);
  const binPath = join(cacheDir, `${label}-${key}`);
  if (existsSync(binPath)) return binPath;
  mkdirSync(cacheDir, { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), 'ground-native-'));
  try {
    writeFileSync(join(dir, 'a.wgsl'), code);
    execFileSync(naga!, [join(dir, 'a.wgsl'), join(dir, 'a.metal')], { stdio: ['ignore', 'ignore', 'pipe'] });
    const metal = readFileSync(join(dir, 'a.metal'), 'utf8')
      .replace(/#include <[\w./]+>/g, '')
      .replace(/^using metal::.*$/gm, '')
      .replace(/\[\[[^\]]*\]\]/g, '')
      .replace(/(?<![\w:])uint2\(/g, 'metal::uint2(')
      .replace(/metal::((?:float|u?int|bool)[234])\(/g, 'metal::make<$1>(')
      .replace(/static_cast<metal::((?:float|u?int|bool)[234])>\(/g, 'metal::make<$1>(')
      .replace(decimal, text => text + 'f');
    const entry = /kernel void (\w+)\(([\s\S]*?)\)\s*\{/.exec(metal);
    if (!entry) throw new Error(`No kernel entry found in compiled Metal for ${label}`);
    const args = entry[2]!.split(/,(?![^<]*>)/).map(p => {
      const trimmed = p.trim();
      const type = trimmed.replace(/\s+\w+$/, '');
      const name = /(\w+)$/.exec(trimmed)![1]!.replace(/_\d*$/, '');
      if (/uint3$/.test(type)) return 'metal::make<metal::uint3>(i, 0u, 0u)';
      if (/_mslBufferSizes/.test(type)) return 'sizes';
      const k = new RegExp(`@binding\\((\\d+)\\)\\s+var<[^>]*>\\s+${name}\\b`).exec(code)?.[1];
      if (k === undefined) throw new Error(`Unmatched binding for ${name} in ${label}`);
      return `*(std::remove_reference_t<${type}>*)b[${k}].data()`;
    });
    const cpp = `#include <thread>
#include "${HEAD}"
namespace shader {
${metal}
}
#undef thread
int main(int n, char** v) {
  using namespace shader;
  std::vector<std::vector<uint32_t>> b;
  for (int k = 3; k < n; k++) b.push_back(words(v[k]));
  ${/_mslBufferSizes/.test(entry[2]!) ? '_mslBufferSizes sizes{};' : ''}
  uint32_t total = (uint32_t)atoi(v[1]);
  uint32_t threads = (uint32_t)atoi(v[2]);
  if (threads < 1) threads = 1;
  if (threads > total) threads = total > 0 ? total : 1;
  std::vector<std::thread> pool;
  for (uint32_t t = 0; t < threads; t++) {
    uint32_t start = (uint64_t)total * t / threads;
    uint32_t stop = (uint64_t)total * (t + 1) / threads;
    pool.emplace_back([&, start, stop]() {
      for (uint32_t i = start; i < stop; i++) shader::${entry[1]}(${args.join(', ')});
    });
  }
  for (auto& th : pool) th.join();
  FILE* f = fopen(v[n - 1], "wb");
  fwrite(b.back().data(), 4, b.back().size(), f);
  fclose(f);
  return 0;
}
`;
    writeFileSync(join(dir, 'a.cpp'), cpp);
    execFileSync(clang!, ['-std=c++17', '-fdeclspec', '-O3', '-ffp-contract=off', '-pthread', '-w', join(dir, 'a.cpp'), '-o', binPath], { stdio: ['ignore', 'ignore', 'pipe'] });
    return binPath;
  } catch (e) {
    const said = (e as { stderr?: Buffer }).stderr;
    throw said?.length ? new Error(String(said).slice(0, 9000)) : e;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runCompiled(bin: string, buffers: readonly (Uint32Array | Float32Array)[], count: number, threads: number): Uint32Array {
  const dir = mkdtempSync(join(tmpdir(), 'ground-run-'));
  try {
    const paths = buffers.map((buf, i) => {
      const p = join(dir, `${i}.bin`);
      writeFileSync(p, new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
      return p;
    });
    execFileSync(bin, [String(count), String(threads), ...paths]);
    const out = readFileSync(paths[paths.length - 1]!);
    const copy = new Uint8Array(out.byteLength);
    copy.set(out);
    return new Uint32Array(copy.buffer);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface GroundRenderResult {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
  readonly pixels: Uint32Array;
  readonly counts: GroundCounts;
  readonly tileStarts: Float32Array;
}

export function renderGroundCpu(
  world: GroundWorldRecord,
  atlas: PackedAtlas,
  camera: GroundCamera,
  options: { useConeStart?: boolean; useSubBlocks?: boolean; debugView?: GroundDebugView; sceneData?: Float32Array<ArrayBuffer> } = {},
): GroundRenderResult {
  const useConeStart = options.useConeStart ?? true;
  const useSubBlocks = options.useSubBlocks ?? true;
  const debugView = options.debugView ?? 'full';
  // source: shared host budget caps native shader renders at 3 worker threads
  const threads = Math.max(1, Math.min(3, cpus().length - 1));
  const uni = packGroundUniform(world, camera, {
    useConeStart,
    useSubBlocks,
    debugView,
    pageCount: atlas.pageCount,
    blockSide: 8,
  });
  const sceneData = options.sceneData ?? new Float32Array(36);

  const tilesX = Math.ceil(camera.widthPx / 8);
  const tilesY = Math.ceil(camera.heightPx / 8);
  const tileCount = tilesX * tilesY;
  const tileBuf = new Float32Array(tileCount * 2);

  let tileStarts: Float32Array = tileBuf;
  if (useConeStart) {
    const coneBin = compileCompute(groundConeCode(), 'ground-cone');
    const outWords = runCompiled(coneBin, [uni, atlas.table, atlas.heads, atlas.blocks, atlas.heights, atlas.attrs, sceneData, tileBuf], tileCount, threads);
    tileStarts = new Float32Array(outWords.buffer, outWords.byteOffset, outWords.byteLength / 4);
  }

  const pixelCount = camera.widthPx * camera.heightPx;
  const outBuf = new Uint32Array(pixelCount * 2);
  const traceBin = compileCompute(groundTraceCode(), 'ground-trace');
  const pixels = runCompiled(traceBin, [uni, atlas.table, atlas.heads, atlas.blocks, atlas.heights, atlas.attrs, sceneData, tileStarts, outBuf], pixelCount, threads);

  return {
    width: camera.widthPx,
    height: camera.heightPx,
    rgba: decodeRgbaBytes(pixels),
    pixels,
    counts: summarizeGroundCounts(pixels),
    tileStarts,
  };
}

export function resizeRgba(src: Uint8Array, sw: number, sh: number, ch: number, dw: number, dh: number): Uint8Array {
  const out = new Uint8Array(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const sy = (y + 0.5) * sh / dh - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(sy)));
    const y1 = Math.min(sh - 1, y0 + 1);
    const fy = Math.max(0, Math.min(1, sy - y0));
    for (let x = 0; x < dw; x++) {
      const sx = (x + 0.5) * sw / dw - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(sx)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const fx = Math.max(0, Math.min(1, sx - x0));
      const o = (y * dw + x) * 4;
      for (let c = 0; c < 3; c++) {
        const a = src[(y0 * sw + x0) * ch + c]!;
        const b = src[(y0 * sw + x1) * ch + c]!;
        const d = src[(y1 * sw + x0) * ch + c]!;
        const e = src[(y1 * sw + x1) * ch + c]!;
        out[o + c] = Math.round(((a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy));
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

export function writeSideBySidePng(
  outPath: string,
  oldPngPath: string,
  newRgba: Uint8Array,
  newWidth: number,
  newHeight: number,
  options: { leftLabel?: string; rightLabel?: string } = {},
): { mae: number; oldMeanLuma: number; newMeanLuma: number } {
  const left = readAnyImage(oldPngPath, newWidth, newHeight);
  const gap = 4;
  const totalW = newWidth * 2 + gap;
  const canvas = new Uint8Array(totalW * newHeight * 4);
  let absSum = 0;
  let oldLuma = 0;
  let newLuma = 0;
  for (let y = 0; y < newHeight; y++) {
    for (let x = 0; x < newWidth; x++) {
      const si = (y * newWidth + x) * 4;
      const diL = (y * totalW + x) * 4;
      const diR = (y * totalW + newWidth + gap + x) * 4;
      const lr = left[si]!, lg = left[si + 1]!, lb = left[si + 2]!;
      const nr = newRgba[si]!, ng = newRgba[si + 1]!, nb = newRgba[si + 2]!;
      absSum += (Math.abs(lr - nr) + Math.abs(lg - ng) + Math.abs(lb - nb)) / (3 * 255);
      oldLuma += (0.2126 * lr + 0.7152 * lg + 0.0722 * lb) / 255;
      newLuma += (0.2126 * nr + 0.7152 * ng + 0.0722 * nb) / 255;
      canvas[diL] = lr; canvas[diL + 1] = lg; canvas[diL + 2] = lb; canvas[diL + 3] = 255;
      canvas[diR] = nr; canvas[diR + 1] = ng; canvas[diR + 2] = nb; canvas[diR + 3] = 255;
    }
    for (let gx = 0; gx < gap; gx++) {
      const di = (y * totalW + newWidth + gx) * 4;
      canvas[di] = 24; canvas[di + 1] = 24; canvas[di + 2] = 24; canvas[di + 3] = 255;
    }
  }
  stampLabel(canvas, totalW, newHeight, 10, 10, options.leftLabel ?? 'OLD', 2);
  stampLabel(canvas, totalW, newHeight, newWidth + gap + 10, 10, options.rightLabel ?? 'CHECK', 2);
  writePng(outPath, totalW, newHeight, canvas, { channels: 4 });
  const n = Math.max(newWidth * newHeight, 1);
  return { mae: absSum / n, oldMeanLuma: oldLuma / n, newMeanLuma: newLuma / n };
}

export function writeOldRealNewPng(
  outPath: string,
  oldPngPath: string,
  realPhotoPath: string,
  newRgba: Uint8Array,
  newWidth: number,
  newHeight: number,
  rightLabel = 'CHECK',
): void {
  const oldImg = readAnyImage(oldPngPath, newWidth, newHeight);
  const realImg = readAnyImage(realPhotoPath, newWidth, newHeight);
  const gap = 4;
  const totalW = newWidth * 3 + gap * 2;
  const canvas = new Uint8Array(totalW * newHeight * 4);
  canvas.fill(24);
  for (let i = 0; i < totalW * newHeight; i++) canvas[i * 4 + 3] = 255;
  const panels = [oldImg, realImg, newRgba];
  for (let p = 0; p < 3; p++) {
    const ox = p * (newWidth + gap);
    const src = panels[p]!;
    for (let y = 0; y < newHeight; y++) {
      for (let x = 0; x < newWidth; x++) {
        const si = (y * newWidth + x) * 4;
        const di = (y * totalW + ox + x) * 4;
        canvas[di] = src[si]!;
        canvas[di + 1] = src[si + 1]!;
        canvas[di + 2] = src[si + 2]!;
        canvas[di + 3] = 255;
      }
    }
  }
  const realName = basename(realPhotoPath).replace(/\.[^.]+$/, '').slice(0, 26);
  stampLabel(canvas, totalW, newHeight, 10, 10, 'OLD', 2);
  stampLabel(canvas, totalW, newHeight, newWidth + gap + 10, 10, `REAL ${realName}`, 2);
  stampLabel(canvas, totalW, newHeight, (newWidth + gap) * 2 + 10, 10, rightLabel, 2);
  writePng(outPath, totalW, newHeight, canvas, { channels: 4 });
}

export function writeGridPng(
  outPath: string,
  panels: readonly { rgba: Uint8Array; width: number; height: number; label?: string }[],
  cols: number,
): void {
  const rows = Math.ceil(panels.length / cols);
  const pw = panels[0]!.width;
  const ph = panels[0]!.height;
  const gap = 4;
  const totalW = cols * pw + (cols - 1) * gap;
  const totalH = rows * ph + (rows - 1) * gap;
  const canvas = new Uint8Array(totalW * totalH * 4);
  canvas.fill(24);
  for (let i = 0; i < totalW * totalH; i++) canvas[i * 4 + 3] = 255;
  panels.forEach((panel, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = col * (pw + gap);
    const oy = row * (ph + gap);
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        const si = (y * pw + x) * 4;
        const di = ((oy + y) * totalW + (ox + x)) * 4;
        canvas[di] = panel.rgba[si]!;
        canvas[di + 1] = panel.rgba[si + 1]!;
        canvas[di + 2] = panel.rgba[si + 2]!;
        canvas[di + 3] = 255;
      }
    }
    if (panel.label) stampLabel(canvas, totalW, totalH, ox + 8, oy + 8, panel.label, 2);
  });
  writePng(outPath, totalW, totalH, canvas, { channels: 4 });
}
