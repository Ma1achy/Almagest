import { usage } from '../../../src/ui/verbs.mjs';

// source: src/engine/render/picture/pack.ts composeUniformWords
export const AT = { width: 0, height: 1, tilePx: 2, firstTile: 3, tileBatch: 4, lampCount: 5, hasSurfaceHits: 6, flags: 7, far: 9, stride: 12, phase: 13, live: 14, round: 18, spaceRun: 20, spaceRuns: 21, customCount: 23, areaAt: 24, areaSize: 25 };
// source: src/engine/render/picture/radiance.wgsl SparsePixel, and compose.wgsl SpacePixel
export const RAY_WORDS = 12, SPACE_WORDS = 16, MOTION_AT = 8;

const LAYERS = {
  solids: words => { words[AT.hasSurfaceHits] = words[AT.flags] = 0; },
  volumes: words => { words[AT.customCount] = words[AT.spaceRuns] = 0; },
  lamps: words => { words[AT.lampCount] = 0; },
  far: words => { words.fill(0, AT.far, AT.far + 3); },
};

export function composeWords(uniform, tiles, { leave = '', round = 0 } = {}) {
  let slot = 0;
  while (64 * slot < uniform.length && !uniform[64 * slot]) slot++;
  const words = uniform.slice(64 * slot, 64 * slot + 28);
  if (!words[AT.width]) usage('The capture holds no frame of the light. Take it while rays are sent');
  words[AT.firstTile] = words[AT.phase] = words[AT.live] = words[AT.spaceRun] = 0;
  words[AT.stride] = 1;
  words[AT.round] = round;
  words[AT.tileBatch] = tiles.wide * tiles.high;
  words[AT.areaAt] = tiles.left | tiles.top << 16;
  words[AT.areaSize] = tiles.wide | tiles.high << 16;
  for (const name of leave.split(',').filter(Boolean)) (LAYERS[name] ?? usage(`Leave out one of ${Object.keys(LAYERS).join(', ')}`))(words);
  return words;
}

export function tilesOver([x, y, width, height], tilePx, [widthPx, heightPx]) {
  const left = Math.floor(x / tilePx), top = Math.floor(y / tilePx);
  return { left, top, wide: Math.ceil(Math.min(widthPx, x + width) / tilePx) - left, high: Math.ceil(Math.min(heightPx, y + height) / tilePx) - top };
}

function closes(code, open) {
  const pairs = { '(': ')', '[': ']', '{': '}' }, stack = [];
  for (let i = open; i < code.length; i++) {
    if (pairs[code[i]]) stack.push(pairs[code[i]]);
    else if (code[i] === stack.at(-1)) { stack.pop(); if (!stack.length) return i; }
  }
  return usage('A bracket in the shader of the capture is never closed');
}

export function readsCounted(code) {
  const mark = 'volume_store[', rays = 'radiance_buf[pixelIdx] = SparsePixel';
  let out = '', from = 0;
  for (let at; (at = code.indexOf(mark, from)) >= 0;) {
    const open = at + mark.length - 1, end = closes(code, open);
    out += code.slice(from, open + 1) + 'counted_read(' + readsCounted(code.slice(open + 1, end)) + ')';
    from = end;
  }
  out += code.slice(from);
  const at = out.indexOf(rays);
  if (at < 0) return out;
  const end = closes(out, out.indexOf('(', at)) + 2;
  return 'var<private> store_reads: u32;\nfn counted_read(at: u32) -> u32 { store_reads++; return at; }\n' + out.slice(0, end) + '\n  radiance_buf[pixelIdx].motionPx = store_reads;' + out.slice(end);
}

export function entryAlone(code, entry) {
  const head = /@compute\s+@workgroup_size\([^)]*\)\s*fn\s+(\w+)/g;
  let out = code;
  for (const [, name] of [...code.matchAll(head)]) if (name !== entry) {
    const at = out.search(new RegExp(`@compute\\s+@workgroup_size\\([^)]*\\)\\s*fn\\s+${name}\\b`)), end = closes(out, out.indexOf('{', out.indexOf(')', out.indexOf('fn ' + name, at) + name.length + 4)));
    out = out.slice(0, at) + out.slice(end + 1);
  }
  return out;
}
